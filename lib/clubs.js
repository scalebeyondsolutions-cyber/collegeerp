import { getStudentForUser } from "./portal.js";
import { json, positiveId, readBody, requirePage } from "./api.js";

const PAGE_SIZE = 25;
const MAX_EXPORT_ROWS = 10000;
const FILE_LIMIT = 4_300_000;
const CLUB_PAGES = {
  admin: {
    clubs: "clubs",
    options: "clubs",
    activities: "club-activity",
    attendance: "club-attendance",
    achievements: "club-achievements",
  },
  staff: {
    clubs: "staff-my-clubs",
    activities: "staff-my-club-activities",
    attendance: "staff-club-attendance",
    achievements: "staff-club-achievements",
  },
  student: {
    clubs: "student-my-clubs",
    activities: "student-my-club-activities",
    attendance: "student-my-clubs",
    achievements: "student-my-club-achievements",
  },
};

function invalid(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function text(value, label, max = 180, required = true) {
  if (typeof value !== "string") {
    if (!required && (value === null || value === undefined)) return "";
    throw invalid(`${label} is required.`);
  }
  const cleaned = value.trim();
  if ((!cleaned && required) || cleaned.length > max) {
    throw invalid(`${label} is required and must be no more than ${max} characters.`);
  }
  return cleaned;
}

function dateValue(value, label, required = true) {
  if (!value && !required) return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)
    || Number.isNaN(Date.parse(`${value}T00:00:00Z`))
    || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) {
    throw invalid(`${label} must be a valid date.`);
  }
  return value;
}

function parsePage(url) {
  const page = Number.parseInt(url.searchParams.get("page") || "1", 10);
  return Number.isInteger(page) ? Math.min(1_000_000, Math.max(1, page)) : 1;
}

function paginationSql(page, exportAll) {
  const limit = exportAll ? MAX_EXPORT_ROWS : PAGE_SIZE;
  return `LIMIT ${limit}${exportAll ? "" : ` OFFSET ${(page - 1) * PAGE_SIZE}`}`;
}

function parseFilters(url) {
  const start = dateValue(url.searchParams.get("start_date") || "", "Start date", false);
  const end = dateValue(url.searchParams.get("end_date") || "", "End date", false);
  if (start && end && start > end) throw invalid("Start date must be on or before end date.");
  return { start, end, page: parsePage(url) };
}

function idList(value, label) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw invalid(`${label} must be a list.`);
  const ids = value.map(positiveId);
  if (ids.some((id) => !id) || new Set(ids).size !== ids.length) {
    throw invalid(`${label} contains an invalid or duplicate ID.`);
  }
  return ids;
}

function imageData(value) {
  if (!value) return null;
  if (typeof value !== "string" || value.length > 2_800_000
    || !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(value)) {
    throw invalid("Club logo must be a PNG, JPEG, or WebP image smaller than 2 MB.");
  }
  return value;
}

function attachmentsValue(value) {
  if (!Array.isArray(value)) throw invalid("Attachments must be a list.");
  if (value.length > 5) throw invalid("A maximum of 5 attachments is allowed.");
  let totalLength = 0;
  return value.map((file) => {
    const name = text(file?.name, "Attachment name", 255);
    const dataUrl = file?.data_url;
    if (typeof dataUrl !== "string" || dataUrl.length > FILE_LIMIT
      || !/^data:[\w.+-]+\/[\w.+-]+;base64,[A-Za-z0-9+/]*={0,2}$/.test(dataUrl)) {
      throw invalid("Each attachment must be a valid file smaller than 3 MB.");
    }
    totalLength += dataUrl.length;
    if (totalLength > FILE_LIMIT) throw invalid("Attachments must total less than 3 MB.");
    return { name, dataUrl };
  });
}

async function transaction(db, work) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function getStaff(db, user) {
  const [[staff]] = await db.execute(
    "SELECT id FROM staff WHERE college_id = ? AND user_id = ? AND is_active = TRUE LIMIT 1",
    [user.college_id, user.id],
  );
  if (!staff) throw invalid("Your staff profile is not linked to this account.", 404);
  return staff;
}

async function getContext(db, req, res, audience, resource, pageOverride) {
  const page = pageOverride || CLUB_PAGES[audience]?.[resource];
  if (!page) throw invalid("Choose a valid club operation.");
  const user = await requirePage(req, res, db, Array.isArray(page) ? page : [page]);
  if (!user) return null;
  if (!user.college_id) throw invalid("Club management is available only to college accounts.", 403);
  if (audience === "staff") return { user, staff: await getStaff(db, user) };
  if (audience === "student") return { user, student: await getStudentForUser(db, req, user) };
  return { user };
}

async function verifyClub(db, context, audience, clubId) {
  const clauses = ["c.id = ?", "c.college_id = ?"];
  const params = [clubId, context.user.college_id];
  if (audience === "staff") {
    clauses.push(`EXISTS (
      SELECT 1 FROM club_staff_coordinators csc
      WHERE csc.club_id = c.id AND csc.college_id = c.college_id AND csc.staff_id = ?
    )`);
    params.push(context.staff.id);
  }
  const [[club]] = await db.execute(
    `SELECT c.id, c.name, c.status FROM clubs c WHERE ${clauses.join(" AND ")}`,
    params,
  );
  if (!club) throw invalid("Club not found or you are not assigned to manage it.", 404);
  return club;
}

async function listClubs(db, context, audience, url) {
  const page = parsePage(url);
  const clauses = ["c.college_id = ?"];
  const params = [context.user.college_id];
  if (audience === "staff") {
    clauses.push(`EXISTS (
      SELECT 1 FROM club_staff_coordinators csc
      WHERE csc.club_id = c.id AND csc.college_id = c.college_id AND csc.staff_id = ?
    )`);
    params.push(context.staff.id);
  } else if (audience === "student") {
    clauses.push("c.status = 'Active'");
  }
  const search = text(url.searchParams.get("search") || "", "Search", 100, false);
  if (search) {
    clauses.push("(c.name LIKE ? OR c.code LIKE ? OR c.category LIKE ?)");
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  const status = url.searchParams.get("status");
  if (audience === "admin" && ["Active", "Inactive"].includes(status)) {
    clauses.push("c.status = ?");
    params.push(status);
  }
  const membershipJoin = audience === "student"
    ? " LEFT JOIN club_memberships cm ON cm.club_id = c.id AND cm.college_id = c.college_id AND cm.student_id = ?"
    : "";
  const countParams = audience === "student" ? [context.student.id, ...params] : params;
  const [[count]] = await db.execute(
    `SELECT COUNT(*) AS total FROM clubs c${membershipJoin} WHERE ${clauses.join(" AND ")}`,
    countParams,
  );
  const exportAll = url.searchParams.get("export") === "csv";
  if (exportAll && Number(count.total) > MAX_EXPORT_ROWS) throw invalid("Export is limited to 10,000 rows. Narrow the filters and try again.", 413);
  const listParams = audience === "student" ? [context.student.id, ...params] : [...params];
  const [rows] = await db.execute(
    `SELECT c.id, c.name, c.code, c.description, c.category, c.logo_data_url,
            c.established_on, c.status, c.created_at,
            ${audience === "student" ? "COALESCE(cm.status, 'Not Joined') AS membership_status, cm.is_student_coordinator," : "NULL AS membership_status, FALSE AS is_student_coordinator,"}
            (SELECT GROUP_CONCAT(CONCAT_WS(' ', s.first_name, s.last_name) ORDER BY s.first_name SEPARATOR ', ')
             FROM club_staff_coordinators csc JOIN staff s ON s.id = csc.staff_id AND s.college_id = csc.college_id
             WHERE csc.club_id = c.id AND csc.college_id = c.college_id) AS staff_coordinators
     FROM clubs c${membershipJoin}
     WHERE ${clauses.join(" AND ")}
     ORDER BY c.name, c.id ${paginationSql(page, exportAll)}`,
    listParams,
  );
  return { clubs: rows, total: Number(count.total), page, page_size: exportAll ? rows.length : PAGE_SIZE };
}

async function validStaffIds(db, collegeId, ids) {
  if (!ids.length) return;
  const [rows] = await db.execute(
    `SELECT id FROM staff WHERE college_id = ? AND is_active = TRUE AND id IN (${ids.map(() => "?").join(",")})`,
    [collegeId, ...ids],
  );
  if (rows.length !== ids.length) throw invalid("Choose only active staff from your college.");
}

async function saveClub(db, context, id, body) {
  const name = text(body.name, "Club name", 160);
  const code = text(body.code, "Club code", 40).toUpperCase();
  const category = text(body.category || "", "Category", 100, false);
  const description = text(body.description || "", "Description", 5000, false);
  const established = dateValue(body.established_on || "", "Establishment date", false);
  const status = body.status || "Active";
  if (!["Active", "Inactive"].includes(status)) throw invalid("Choose Active or Inactive.");
  const logo = body.logo_data_url === undefined ? undefined : imageData(body.logo_data_url);
  const staffIds = idList(body.staff_ids, "Staff coordinators");
  if (!staffIds.length) throw invalid("Assign at least one faculty coordinator to the club.");
  await validStaffIds(db, context.user.college_id, staffIds);
  return transaction(db, async (conn) => {
    let clubId = id;
    if (clubId) {
      const [[current]] = await conn.execute(
        "SELECT id FROM clubs WHERE id = ? AND college_id = ?",
        [clubId, context.user.college_id],
      );
      if (!current) throw invalid("Club not found.", 404);
      const logoSql = logo === undefined ? "" : ", logo_data_url = ?";
      const params = [name, code, description, category, established, status];
      if (logo !== undefined) params.push(logo);
      params.push(clubId, context.user.college_id);
      await conn.execute(
        `UPDATE clubs SET name = ?, code = ?, description = ?, category = ?, established_on = ?, status = ?${logoSql}
         WHERE id = ? AND college_id = ?`,
        params,
      );
    } else {
      const [result] = await conn.execute(
        `INSERT INTO clubs
          (college_id, name, code, description, category, logo_data_url, established_on, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [context.user.college_id, name, code, description, category, logo ?? null, established, status, context.user.id],
      );
      clubId = Number(result.insertId);
    }
    await conn.execute("DELETE FROM club_staff_coordinators WHERE college_id = ? AND club_id = ?", [context.user.college_id, clubId]);
    for (const [index, staffId] of staffIds.entries()) {
      await conn.execute(
        "INSERT INTO club_staff_coordinators (college_id, club_id, staff_id, is_primary) VALUES (?, ?, ?, ?)",
        [context.user.college_id, clubId, staffId, index === 0],
      );
    }
    return clubId;
  });
}

async function listMembers(db, context, audience, clubId, url) {
  await verifyClub(db, context, audience, clubId);
  const status = url.searchParams.get("status");
  const clauses = ["cm.college_id = ?", "cm.club_id = ?"];
  const params = [context.user.college_id, clubId];
  if (["Requested", "Approved", "Rejected", "Inactive"].includes(status)) {
    clauses.push("cm.status = ?");
    params.push(status);
  }
  const [rows] = await db.execute(
    `SELECT cm.id, cm.student_id, cm.status, cm.is_student_coordinator, cm.requested_at,
            s.student_no, s.registration_no, s.name, s.first_name, s.last_name
     FROM club_memberships cm JOIN students s ON s.id = cm.student_id AND s.college_id = cm.college_id
     WHERE ${clauses.join(" AND ")}
     ORDER BY cm.is_student_coordinator DESC, s.first_name, s.last_name, s.name`,
    params,
  );
  return { members: rows };
}

async function reviewMember(db, context, audience, clubId, studentId, body) {
  await verifyClub(db, context, audience, clubId);
  const status = body.status;
  if (!["Approved", "Rejected", "Inactive"].includes(status)) throw invalid("Choose Approved, Rejected, or Inactive.");
  if (body.is_student_coordinator !== undefined && typeof body.is_student_coordinator !== "boolean") {
    throw invalid("Student coordinator must be selected as true or false.");
  }
  const coordinator = body.is_student_coordinator === true;
  await transaction(db, async (conn) => {
    if (coordinator && status === "Approved") {
      await conn.execute(
        `UPDATE club_memberships SET is_student_coordinator = FALSE
         WHERE college_id = ? AND club_id = ? AND student_id <> ?`,
        [context.user.college_id, clubId, studentId],
      );
    }
    const [result] = await conn.execute(
      `UPDATE club_memberships SET status = ?, is_student_coordinator = ?,
         reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP
       WHERE college_id = ? AND club_id = ? AND student_id = ?`,
      [status, coordinator && status === "Approved", context.user.id, context.user.college_id, clubId, studentId],
    );
    if (!result.affectedRows) throw invalid("Club membership request not found.", 404);
  });
  return { ok: true };
}

function activitySelect(includeRegistration = false) {
  return `SELECT a.id, a.club_id, c.name AS club_name, a.name, a.activity_type, a.description,
                 a.venue, a.activity_date, a.start_time, a.end_time, a.participation_limit,
                 a.staff_coordinator_id, a.student_coordinator_id, a.status, a.created_at,
                 CONCAT_WS(' ', st.first_name, st.last_name) AS staff_coordinator,
                 CONCAT_WS(' ', ss.first_name, ss.last_name) AS student_coordinator,
                 u.name AS assigned_by,
                 ${includeRegistration ? "car.status" : "NULL"} AS registration_status,
                 (SELECT COUNT(*) FROM club_activity_attachments f
                  WHERE f.college_id = a.college_id AND f.activity_id = a.id) AS attachment_count
          FROM club_activities a
          JOIN clubs c ON c.id = a.club_id AND c.college_id = a.college_id
          LEFT JOIN staff st ON st.id = a.staff_coordinator_id AND st.college_id = a.college_id
          LEFT JOIN students ss ON ss.id = a.student_coordinator_id AND ss.college_id = a.college_id
          LEFT JOIN users u ON u.id = a.created_by`;
}

async function listActivities(db, context, audience, url) {
  const filters = parseFilters(url);
  const clauses = ["a.college_id = ?"];
  const params = [context.user.college_id];
  if (audience === "staff") {
    clauses.push(`EXISTS (SELECT 1 FROM club_staff_coordinators csc
      WHERE csc.club_id = a.club_id AND csc.college_id = a.college_id AND csc.staff_id = ?)`);
    params.push(context.staff.id);
  }
  if (audience === "student") {
    clauses.push("c.status = 'Active'", "a.status IN ('Published', 'Ongoing')");
    clauses.push(`EXISTS (SELECT 1 FROM club_memberships cm
      WHERE cm.club_id = a.club_id AND cm.college_id = a.college_id
        AND cm.student_id = ? AND cm.status = 'Approved')`);
    params.push(context.student.id);
  }
  const clubId = url.searchParams.get("club_id");
  if (clubId) {
    const id = positiveId(clubId);
    if (!id) throw invalid("Choose a valid club.");
    clauses.push("a.club_id = ?");
    params.push(id);
  }
  if (filters.start) { clauses.push("a.activity_date >= ?"); params.push(filters.start); }
  if (filters.end) { clauses.push("a.activity_date <= ?"); params.push(filters.end); }
  const status = url.searchParams.get("status");
  if (audience !== "student" && ["Draft", "Published", "Ongoing", "Completed", "Cancelled"].includes(status)) {
    clauses.push("a.status = ?");
    params.push(status);
  }
  const search = text(url.searchParams.get("search") || "", "Search", 100, false);
  if (search) {
    clauses.push("(a.name LIKE ? OR a.activity_type LIKE ? OR c.name LIKE ?)");
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  const [[count]] = await db.execute(
    `SELECT COUNT(*) AS total FROM club_activities a
     JOIN clubs c ON c.id = a.club_id AND c.college_id = a.college_id WHERE ${clauses.join(" AND ")}`,
    params,
  );
  const exportAll = url.searchParams.get("export") === "csv";
  if (exportAll && Number(count.total) > MAX_EXPORT_ROWS) throw invalid("Export is limited to 10,000 rows. Narrow the filters and try again.", 413);
  const listParams = [...params];
  const registrationJoin = audience === "student"
    ? " LEFT JOIN club_activity_registrations car ON car.activity_id = a.id AND car.student_id = ? AND car.college_id = a.college_id"
    : "";
  if (audience === "student") listParams.unshift(context.student.id);
  const [rows] = await db.execute(
    `${activitySelect(audience === "student")}${registrationJoin}
     WHERE ${clauses.join(" AND ")}
     ORDER BY a.activity_date DESC, a.id DESC ${paginationSql(filters.page, exportAll)}`,
    listParams,
  );
  return { activities: rows, total: Number(count.total), page: filters.page, page_size: exportAll ? rows.length : PAGE_SIZE };
}

async function validActivityCoordinators(db, context, audience, body, clubId) {
  const staffId = body.staff_coordinator_id
    ? positiveId(body.staff_coordinator_id)
    : audience === "staff" ? Number(context.staff.id) : null;
  const studentId = body.student_coordinator_id ? positiveId(body.student_coordinator_id) : null;
  if (body.staff_coordinator_id && !staffId) throw invalid("Choose a valid staff coordinator.");
  if (body.student_coordinator_id && !studentId) throw invalid("Choose a valid student coordinator.");
  if (audience === "staff" && staffId && staffId !== Number(context.staff.id)) {
    throw invalid("You can only assign yourself as the staff coordinator.", 403);
  }
  if (staffId) {
    const [[staff]] = await db.execute(
      `SELECT 1 FROM club_staff_coordinators csc
       JOIN staff s ON s.id = csc.staff_id AND s.college_id = csc.college_id
       WHERE csc.college_id = ? AND csc.club_id = ? AND csc.staff_id = ? AND s.is_active = TRUE`,
      [context.user.college_id, clubId, staffId],
    );
    if (!staff) throw invalid("Staff coordinator must be an active coordinator of this club.");
  }
  if (studentId) {
    const [[student]] = await db.execute(
      `SELECT 1 FROM club_memberships WHERE college_id = ? AND club_id = ? AND student_id = ? AND status = 'Approved'`,
      [context.user.college_id, clubId, studentId],
    );
    if (!student) throw invalid("Student coordinator must be an approved member of this club.");
  }
  return { staffId, studentId };
}

async function saveActivity(db, context, audience, id, body) {
  const clubId = positiveId(body.club_id);
  if (!clubId) throw invalid("Choose a club.");
  const club = await verifyClub(db, context, audience, clubId);
  const name = text(body.name, "Activity name", 180);
  const activityType = text(body.activity_type || "", "Activity type", 80, false);
  const description = text(body.description || "", "Description", 5000, false);
  const venue = text(body.venue || "", "Venue", 180, false);
  const activityDate = dateValue(body.activity_date, "Activity date");
  const startTime = body.start_time || null;
  const endTime = body.end_time || null;
  if (startTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)) throw invalid("Start time must be valid.");
  if (endTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime)) throw invalid("End time must be valid.");
  if (startTime && endTime && startTime >= endTime) throw invalid("End time must be after start time.");
  const limit = body.participation_limit === "" || body.participation_limit == null ? null : Number(body.participation_limit);
  if (limit !== null && (!Number.isInteger(limit) || limit < 1 || limit > 10000)) {
    throw invalid("Participation limit must be a positive whole number.");
  }
  const status = body.status || "Draft";
  if (!["Draft", "Published", "Ongoing", "Completed", "Cancelled"].includes(status)) throw invalid("Choose a valid activity status.");
  if (audience === "staff" && status === "Cancelled") throw invalid("Only administrators can cancel a club activity.", 403);
  if (club.status !== "Active" && status !== "Draft") throw invalid("Only draft activities can be managed for an inactive club.", 409);
  const { staffId, studentId } = await validActivityCoordinators(db, context, audience, body, clubId);
  if (!staffId) throw invalid("Assign an active faculty coordinator to the activity.");
  const files = Object.prototype.hasOwnProperty.call(body, "attachments") ? attachmentsValue(body.attachments) : null;
  return transaction(db, async (conn) => {
    let activityId = id;
    if (id) {
      const [[existing]] = await conn.execute(
        "SELECT id, status FROM club_activities WHERE id = ? AND club_id = ? AND college_id = ?",
        [id, clubId, context.user.college_id],
      );
      if (!existing) throw invalid("Club activity not found.", 404);
      if (audience === "staff" && ["Published", "Ongoing", "Completed"].includes(existing.status)) {
        throw invalid("Published or completed activities can only be edited by an administrator.", 403);
      }
      await conn.execute(
        `UPDATE club_activities SET name = ?, activity_type = ?, description = ?, venue = ?, activity_date = ?,
          start_time = ?, end_time = ?, participation_limit = ?, staff_coordinator_id = ?,
          student_coordinator_id = ?, status = ? WHERE id = ? AND college_id = ?`,
        [name, activityType, description, venue, activityDate, startTime, endTime, limit, staffId, studentId, status, id, context.user.college_id],
      );
    } else {
      const [result] = await conn.execute(
        `INSERT INTO club_activities
          (college_id, club_id, name, activity_type, description, venue, activity_date, start_time, end_time,
           participation_limit, staff_coordinator_id, student_coordinator_id, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [context.user.college_id, clubId, name, activityType, description, venue, activityDate, startTime, endTime,
          limit, staffId, studentId, status, context.user.id],
      );
      activityId = Number(result.insertId);
    }
    if (files) {
      await conn.execute("DELETE FROM club_activity_attachments WHERE college_id = ? AND activity_id = ?", [context.user.college_id, activityId]);
      for (const file of files) {
        await conn.execute(
          "INSERT INTO club_activity_attachments (college_id, activity_id, file_name, data_url) VALUES (?, ?, ?, ?)",
          [context.user.college_id, activityId, file.name, file.dataUrl],
        );
      }
    }
    return activityId;
  });
}

async function listRegistrations(db, context, audience, activityId) {
  const [[activity]] = await db.execute(
    `SELECT a.club_id FROM club_activities a
     ${audience === "staff" ? "JOIN club_staff_coordinators csc ON csc.club_id = a.club_id AND csc.college_id = a.college_id AND csc.staff_id = ?" : ""}
     WHERE a.id = ? AND a.college_id = ?`,
    audience === "staff" ? [context.staff.id, activityId, context.user.college_id] : [activityId, context.user.college_id],
  );
  if (!activity) throw invalid("Club activity not found or you are not assigned to manage it.", 404);
  const [rows] = await db.execute(
    `SELECT car.student_id, car.status, car.registered_at, s.student_no, s.name, s.first_name, s.last_name
     FROM club_activity_registrations car JOIN students s ON s.id = car.student_id AND s.college_id = car.college_id
     WHERE car.college_id = ? AND car.activity_id = ?
     ORDER BY car.status, s.first_name, s.last_name, s.name`,
    [context.user.college_id, activityId],
  );
  return { registrations: rows };
}

async function reviewRegistration(db, context, audience, activityId, studentId, body) {
  const status = body.status;
  if (!["Approved", "Rejected"].includes(status)) throw invalid("Choose Approved or Rejected.");
  const [result] = await db.execute(
    `UPDATE club_activity_registrations car
     JOIN club_activities a ON a.id = car.activity_id AND a.college_id = car.college_id
     ${audience === "staff" ? "JOIN club_staff_coordinators csc ON csc.club_id = a.club_id AND csc.college_id = a.college_id AND csc.staff_id = ?" : ""}
     SET car.status = ?, car.reviewed_by = ?, car.reviewed_at = CURRENT_TIMESTAMP
     WHERE car.college_id = ? AND car.activity_id = ? AND car.student_id = ?`,
    audience === "staff"
      ? [context.staff.id, status, context.user.id, context.user.college_id, activityId, studentId]
      : [status, context.user.id, context.user.college_id, activityId, studentId],
  );
  if (!result.affectedRows) throw invalid("Activity registration not found.", 404);
  return { ok: true };
}

async function listSessions(db, context, audience, url) {
  const clubId = positiveId(url.searchParams.get("club_id"));
  if (!clubId) throw invalid("Choose a club.");
  await verifyClub(db, context, audience, clubId);
  const [rows] = await db.execute(
    `SELECT cs.id, cs.club_id, cs.activity_id, cs.name, cs.session_date, cs.start_time, cs.end_time,
            a.name AS activity_name,
            (SELECT COUNT(*) FROM club_attendance ca WHERE ca.session_id = cs.id) AS marked_count
     FROM club_sessions cs LEFT JOIN club_activities a ON a.id = cs.activity_id AND a.college_id = cs.college_id
     WHERE cs.college_id = ? AND cs.club_id = ?
     ORDER BY cs.session_date DESC, cs.id DESC`,
    [context.user.college_id, clubId],
  );
  return { sessions: rows };
}

async function createSession(db, context, audience, body) {
  const clubId = positiveId(body.club_id);
  if (!clubId) throw invalid("Choose a club.");
  await verifyClub(db, context, audience, clubId);
  const activityId = body.activity_id ? positiveId(body.activity_id) : null;
  if (body.activity_id && !activityId) throw invalid("Choose a valid activity.");
  const sessionDate = dateValue(body.session_date, "Session date");
  let name = text(body.name || "", "Meeting name", 180, false);
  let startTime = body.start_time || null;
  let endTime = body.end_time || null;
  if (activityId) {
    const [[activity]] = await db.execute(
      `SELECT name, activity_date, start_time, end_time FROM club_activities
       WHERE id = ? AND college_id = ? AND club_id = ? AND status <> 'Cancelled'`,
      [activityId, context.user.college_id, clubId],
    );
    if (!activity) throw invalid("Choose an activity belonging to the selected club.");
    if (!name) name = activity.name;
    startTime = startTime || activity.start_time;
    endTime = endTime || activity.end_time;
  }
  if (!name) throw invalid("Meeting name is required.");
  if (startTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)) throw invalid("Start time must be valid.");
  if (endTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime)) throw invalid("End time must be valid.");
  if (startTime && endTime && startTime >= endTime) throw invalid("End time must be after start time.");
  const [result] = await db.execute(
    `INSERT INTO club_sessions
      (college_id, club_id, activity_id, name, session_date, start_time, end_time, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [context.user.college_id, clubId, activityId, name, sessionDate, startTime, endTime, context.user.id],
  );
  return { id: Number(result.insertId) };
}

async function sessionRoster(db, context, audience, sessionId) {
  const clauses = ["cs.id = ?", "cs.college_id = ?"];
  const params = [sessionId, context.user.college_id];
  if (audience === "staff") {
    clauses.push(`EXISTS (SELECT 1 FROM club_staff_coordinators csc
      WHERE csc.club_id = cs.club_id AND csc.college_id = cs.college_id AND csc.staff_id = ?)`);
    params.push(context.staff.id);
  }
  const [[session]] = await db.execute(
    `SELECT cs.id, cs.club_id, cs.name, cs.session_date FROM club_sessions cs WHERE ${clauses.join(" AND ")}`,
    params,
  );
  if (!session) throw invalid("Club session not found or you are not assigned to manage it.", 404);
  const [students] = await db.execute(
    `SELECT s.id, s.student_no, s.registration_no, s.name, s.first_name, s.last_name, ca.status
     FROM club_memberships cm JOIN students s ON s.id = cm.student_id AND s.college_id = cm.college_id
     LEFT JOIN club_attendance ca ON ca.session_id = ? AND ca.student_id = s.id AND ca.college_id = s.college_id
     WHERE cm.college_id = ? AND cm.club_id = ? AND cm.status = 'Approved'
     ORDER BY s.first_name, s.last_name, s.name`,
    [sessionId, context.user.college_id, session.club_id],
  );
  return { session, students };
}

async function saveAttendance(db, context, audience, sessionId, body) {
  const { session, students } = await sessionRoster(db, context, audience, sessionId);
  if (!Array.isArray(body.records) || body.records.length !== students.length) {
    throw invalid("Attendance records must match registered club members.");
  }
  const validStudents = new Set(students.map((row) => Number(row.id)));
  const seen = new Set();
  for (const record of body.records) {
    const studentId = positiveId(record?.student_id);
    if (!studentId || !validStudents.has(studentId) || seen.has(studentId)) {
      throw invalid("Attendance contains an invalid or duplicate student.");
    }
    if (!["Present", "Absent", "On Duty", "Permission"].includes(record.status)) {
      throw invalid("Choose Present, Absent, On Duty, or Permission for each student.");
    }
    seen.add(studentId);
  }
  await transaction(db, async (conn) => {
    for (const record of body.records) {
      await conn.execute(
        `INSERT INTO club_attendance (college_id, session_id, student_id, status, marked_by)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE status = VALUES(status), marked_by = VALUES(marked_by), marked_at = CURRENT_TIMESTAMP`,
        [context.user.college_id, sessionId, Number(record.student_id), record.status, context.user.id],
      );
    }
  });
  return { ok: true, session_id: session.id, saved: seen.size };
}

async function attendanceReport(db, context, audience, url) {
  const filters = parseFilters(url);
  const clauses = ["ca.college_id = ?"];
  const params = [context.user.college_id];
  if (audience === "staff") {
    clauses.push(`EXISTS (SELECT 1 FROM club_staff_coordinators csc
      WHERE csc.club_id = cs.club_id AND csc.college_id = cs.college_id AND csc.staff_id = ?)`);
    params.push(context.staff.id);
  } else if (audience === "student") {
    clauses.push("ca.student_id = ?");
    params.push(context.student.id);
  }
  const clubId = url.searchParams.get("club_id");
  if (clubId) {
    const id = positiveId(clubId);
    if (!id) throw invalid("Choose a valid club.");
    clauses.push("cs.club_id = ?");
    params.push(id);
  }
  if (filters.start) { clauses.push("cs.session_date >= ?"); params.push(filters.start); }
  if (filters.end) { clauses.push("cs.session_date <= ?"); params.push(filters.end); }
  const studentId = url.searchParams.get("student_id");
  if (studentId) {
    const id = positiveId(studentId);
    if (!id) throw invalid("Choose a valid student.");
    clauses.push("ca.student_id = ?");
    params.push(id);
  }
  const where = clauses.join(" AND ");
  const [[count]] = await db.execute(
    `SELECT COUNT(*) AS total FROM club_attendance ca
     JOIN club_sessions cs ON cs.id = ca.session_id AND cs.college_id = ca.college_id
     WHERE ${where}`,
    params,
  );
  const exportAll = url.searchParams.get("export") === "csv";
  if (exportAll && Number(count.total) > MAX_EXPORT_ROWS) throw invalid("Export is limited to 10,000 rows. Narrow the filters and try again.", 413);
  const listParams = [...params];
  const [rows] = await db.execute(
    `SELECT ca.id, ca.student_id, ca.status, cs.id AS session_id, cs.name AS session_name,
            cs.session_date, c.id AS club_id, c.name AS club_name, s.student_no, s.name AS student_name,
            s.first_name, s.last_name,
            ROUND(100 * SUM(ca.status IN ('Present', 'On Duty')) OVER (PARTITION BY ca.student_id, cs.club_id)
              / NULLIF(SUM(ca.status <> 'Permission') OVER (PARTITION BY ca.student_id, cs.club_id), 0), 1) AS attendance_percentage
     FROM club_attendance ca JOIN club_sessions cs ON cs.id = ca.session_id AND cs.college_id = ca.college_id
     JOIN clubs c ON c.id = cs.club_id AND c.college_id = ca.college_id
     JOIN students s ON s.id = ca.student_id AND s.college_id = ca.college_id
     WHERE ${where}
     ORDER BY cs.session_date DESC, c.name, s.first_name, s.last_name
     ${paginationSql(filters.page, exportAll)}`,
    listParams,
  );
  return { records: rows, total: Number(count.total), page: filters.page, page_size: exportAll ? rows.length : PAGE_SIZE };
}

async function joinClub(db, context, clubId) {
  const [[club]] = await db.execute(
    "SELECT id FROM clubs WHERE id = ? AND college_id = ? AND status = 'Active'",
    [clubId, context.user.college_id],
  );
  if (!club) throw invalid("Active club not found.", 404);
  const [[existing]] = await db.execute(
    "SELECT status FROM club_memberships WHERE college_id = ? AND club_id = ? AND student_id = ?",
    [context.user.college_id, clubId, context.student.id],
  );
  if (!existing) {
    await db.execute(
      "INSERT INTO club_memberships (college_id, club_id, student_id, status) VALUES (?, ?, ?, 'Requested')",
      [context.user.college_id, clubId, context.student.id],
    );
    return { status: "Requested" };
  }
  if (!["Rejected", "Inactive"].includes(existing.status)) {
    throw invalid("You already have an active membership request for this club.", 409);
  }
  await db.execute(
    `UPDATE club_memberships SET status = 'Requested', requested_at = CURRENT_TIMESTAMP,
       reviewed_by = NULL, reviewed_at = NULL, is_student_coordinator = FALSE
     WHERE college_id = ? AND club_id = ? AND student_id = ?`,
    [context.user.college_id, clubId, context.student.id],
  );
  return { status: "Requested" };
}

async function registerActivity(db, context, activityId) {
  return transaction(db, async (conn) => {
    const [[activity]] = await conn.execute(
      `SELECT a.id, a.club_id, a.name, a.participation_limit
       FROM club_activities a JOIN clubs c ON c.id = a.club_id AND c.college_id = a.college_id
       JOIN club_memberships cm ON cm.club_id = a.club_id AND cm.college_id = a.college_id
         AND cm.student_id = ? AND cm.status = 'Approved'
       WHERE a.id = ? AND a.college_id = ? AND c.status = 'Active'
         AND a.status = 'Published' AND a.activity_date >= CURRENT_DATE
       FOR UPDATE`,
      [context.student.id, activityId, context.user.college_id],
    );
    if (!activity) throw invalid("This activity is not open for registration or you are not an approved club member.", 404);
    const [[registration]] = await conn.execute(
      "SELECT status FROM club_activity_registrations WHERE college_id = ? AND activity_id = ? AND student_id = ?",
      [context.user.college_id, activityId, context.student.id],
    );
    if (registration && registration.status !== "Rejected") {
      throw invalid("You already have an active registration for this activity.", 409);
    }
    if (activity.participation_limit) {
      const [[count]] = await conn.execute(
        `SELECT COUNT(*) AS total FROM club_activity_registrations
         WHERE college_id = ? AND activity_id = ? AND status IN ('Requested', 'Approved')`,
        [context.user.college_id, activityId],
      );
      if (Number(count.total) >= Number(activity.participation_limit)) throw invalid("This activity has reached its participation limit.", 409);
    }
    if (registration) {
      await conn.execute(
        `UPDATE club_activity_registrations SET status = 'Requested', registered_at = CURRENT_TIMESTAMP,
           reviewed_by = NULL, reviewed_at = NULL
         WHERE college_id = ? AND activity_id = ? AND student_id = ? AND status = 'Rejected'`,
        [context.user.college_id, activityId, context.student.id],
      );
    } else {
      await conn.execute(
        "INSERT INTO club_activity_registrations (college_id, activity_id, student_id, status) VALUES (?, ?, ?, 'Requested')",
        [context.user.college_id, activityId, context.student.id],
      );
    }
    await conn.execute(
      `INSERT INTO notifications (college_id, recipient_user_id, notification_type, title, message)
       SELECT csc.college_id, u.id, 'club_activity_registration', 'New club activity registration', ?
       FROM club_staff_coordinators csc
       JOIN staff st ON st.id = csc.staff_id AND st.college_id = csc.college_id AND st.is_active = TRUE
       JOIN users u ON u.id = st.user_id AND u.college_id = st.college_id AND u.is_active = TRUE
       WHERE csc.college_id = ? AND csc.club_id = ?`,
      [`${context.student.name || context.student.student_no} registered for ${activity.name}.`,
        context.user.college_id, activity.club_id],
    );
    return { status: "Requested" };
  });
}

async function attachment(db, context, audience, type, recordId, attachmentId) {
  let table;
  let relation;
  if (type === "activity") {
    table = "club_activity_attachments";
    relation = "club_activities";
  } else {
    table = "club_achievement_attachments";
    relation = "club_achievements";
  }
  const clauses = ["f.id = ?", "f.college_id = ?", `x.id = f.${type === "activity" ? "activity_id" : "achievement_id"}`];
  const params = [attachmentId, context.user.college_id];
  if (recordId) {
    clauses.push("x.id = ?");
    params.push(recordId);
  }
  clauses.push("x.college_id = f.college_id");
  if (audience === "staff") {
    clauses.push(`EXISTS (SELECT 1 FROM club_staff_coordinators csc
      WHERE csc.club_id = x.club_id AND csc.college_id = x.college_id AND csc.staff_id = ?)`);
    params.push(context.staff.id);
  } else if (audience === "student") {
    clauses.push(type === "activity" ? "x.status IN ('Published', 'Ongoing')" : "x.status = 'Published'");
    clauses.push(`EXISTS (SELECT 1 FROM club_memberships cm
      WHERE cm.club_id = x.club_id AND cm.college_id = x.college_id
        AND cm.student_id = ? AND cm.status = 'Approved')`);
    params.push(context.student.id);
  }
  const [[file]] = await db.execute(
    `SELECT f.file_name, f.data_url FROM ${table} f
     JOIN ${relation} x ON x.id = f.${type === "activity" ? "activity_id" : "achievement_id"}
     WHERE ${clauses.join(" AND ")}`,
    params,
  );
  if (!file) throw invalid("Attachment not found.", 404);
  return json(context.res, 200, { name: file.file_name, data_url: file.data_url });
}

async function listAttachments(db, context, audience, type, recordId) {
  const table = type === "activity" ? "club_activity_attachments" : "club_achievement_attachments";
  const relation = type === "activity" ? "club_activities" : "club_achievements";
  const foreignKey = type === "activity" ? "activity_id" : "achievement_id";
  const clauses = ["x.id = ?", "x.college_id = ?"];
  const params = [recordId, context.user.college_id];
  if (audience === "staff") {
    clauses.push(`EXISTS (SELECT 1 FROM club_staff_coordinators csc
      WHERE csc.club_id = x.club_id AND csc.college_id = x.college_id AND csc.staff_id = ?)`);
    params.push(context.staff.id);
  } else if (audience === "student") {
    clauses.push(type === "activity" ? "x.status IN ('Published', 'Ongoing')" : "x.status = 'Published'");
    clauses.push(`EXISTS (SELECT 1 FROM club_memberships cm
      WHERE cm.club_id = x.club_id AND cm.college_id = x.college_id
        AND cm.student_id = ? AND cm.status = 'Approved')`);
    params.push(context.student.id);
  }
  const [[record]] = await db.execute(
    `SELECT x.id FROM ${relation} x WHERE ${clauses.join(" AND ")}`,
    params,
  );
  if (!record) throw invalid("Record not found or you do not have access to it.", 404);
  const [files] = await db.execute(
    `SELECT id, file_name FROM ${table} WHERE college_id = ? AND ${foreignKey} = ? ORDER BY id`,
    [context.user.college_id, recordId],
  );
  return { attachments: files };
}

async function achievementDetails(db, context, audience, achievementId) {
  const clauses = ["a.id = ?", "a.college_id = ?"];
  const params = [achievementId, context.user.college_id];
  if (audience === "staff") {
    clauses.push(`EXISTS (SELECT 1 FROM club_staff_coordinators csc
      WHERE csc.club_id = a.club_id AND csc.college_id = a.college_id AND csc.staff_id = ?)`);
    params.push(context.staff.id);
  }
  const [[achievement]] = await db.execute(
    `${achievementSelect()} WHERE ${clauses.join(" AND ")}`,
    params,
  );
  if (!achievement) throw invalid("Achievement not found or you are not assigned to manage it.", 404);
  const [students] = await db.execute(
    "SELECT student_id FROM club_achievement_students WHERE college_id = ? AND achievement_id = ?",
    [context.user.college_id, achievementId],
  );
  return { achievement: { ...achievement, student_ids: students.map((row) => Number(row.student_id)) } };
}

async function adminRoutes(db, req, res, method, parts) {
  const resource = parts[0];
  let pageOverride;
  if (resource === "clubs" && method === "GET" && parts.length === 1) {
    pageOverride = ["clubs", "club-activity", "club-attendance", "club-achievements"];
  } else if (resource === "clubs" && method === "GET" && parts[2] === "coordinators") {
    pageOverride = ["clubs", "club-activity", "club-achievements"];
  } else if (resource === "clubs" && method === "GET" && parts[2] === "members") {
    pageOverride = ["clubs", "club-attendance"];
  } else if (resource === "activities" && method === "GET" && parts.length === 1) {
    pageOverride = ["club-activity", "club-attendance", "club-achievements"];
  }
  const context = await getContext(db, req, res, "admin", resource, pageOverride);
  if (!context) return true;
  const url = new URL(req.url, "http://localhost");
  if (resource === "options" && method === "GET") {
    const [staff] = await db.execute(
      `SELECT id, employee_no, first_name, last_name FROM staff
       WHERE college_id = ? AND is_active = TRUE ORDER BY first_name, last_name`,
      [context.user.college_id],
    );
    return json(res, 200, { staff });
  }
  if (resource === "clubs") {
    const clubId = parts[1] ? positiveId(parts[1]) : null;
    if (parts[1] && !clubId) throw invalid("Invalid club ID.");
    if (!clubId && method === "GET") return json(res, 200, await listClubs(db, context, "admin", url));
    if (!clubId && method === "POST") {
      const body = await readBody(req);
      return json(res, 201, { id: await saveClub(db, context, null, body) });
    }
    if (clubId && parts.length === 2 && method === "PUT") {
      const body = await readBody(req);
      return json(res, 200, { id: await saveClub(db, context, clubId, body) });
    }
    if (clubId && parts.length === 2 && method === "DELETE") {
      const [result] = await db.execute("DELETE FROM clubs WHERE id = ? AND college_id = ?", [clubId, context.user.college_id]);
      if (!result.affectedRows) throw invalid("Club not found.", 404);
      return json(res, 200, { ok: true });
    }
    if (clubId && parts[2] === "members" && method === "GET") {
      return json(res, 200, await listMembers(db, context, "admin", clubId, url));
    }
    if (clubId && parts[2] === "members" && parts[3] && method === "PUT") {
      const studentId = positiveId(parts[3]);
      if (!studentId) throw invalid("Invalid student ID.");
      return json(res, 200, await reviewMember(db, context, "admin", clubId, studentId, await readBody(req)));
    }
    if (clubId && parts[2] === "coordinators" && method === "GET") {
      await verifyClub(db, context, "admin", clubId);
      const [staff] = await db.execute(
        `SELECT s.id, s.employee_no, s.first_name, s.last_name
         FROM club_staff_coordinators csc JOIN staff s ON s.id = csc.staff_id AND s.college_id = csc.college_id
         WHERE csc.college_id = ? AND csc.club_id = ? AND s.is_active = TRUE
         ORDER BY csc.is_primary DESC, s.first_name, s.last_name`,
        [context.user.college_id, clubId],
      );
      const [students] = await db.execute(
        `SELECT cm.student_id AS id, s.student_no, s.first_name, s.last_name, s.name
         FROM club_memberships cm JOIN students s ON s.id = cm.student_id AND s.college_id = cm.college_id
         WHERE cm.college_id = ? AND cm.club_id = ? AND cm.status = 'Approved'
         ORDER BY s.first_name, s.last_name, s.name`,
        [context.user.college_id, clubId],
      );
      return json(res, 200, { staff, students });
    }
  }
  if (resource === "activities") {
    const activityId = parts[1] ? positiveId(parts[1]) : null;
    if (parts[1] && !activityId) throw invalid("Invalid activity ID.");
    if (!activityId && method === "GET") return json(res, 200, await listActivities(db, context, "admin", url));
    if (!activityId && method === "POST") return json(res, 201, { id: await saveActivity(db, context, "admin", null, await readBody(req)) });
    if (activityId && parts.length === 2 && method === "PUT") return json(res, 200, { id: await saveActivity(db, context, "admin", activityId, await readBody(req)) });
    if (activityId && parts[2] === "registrations" && method === "GET") return json(res, 200, await listRegistrations(db, context, "admin", activityId));
    if (activityId && parts[2] === "registrations" && parts[3] && method === "PUT") {
      const studentId = positiveId(parts[3]);
      if (!studentId) throw invalid("Invalid student ID.");
      return json(res, 200, await reviewRegistration(db, context, "admin", activityId, studentId, await readBody(req)));
    }
    if (activityId && parts[2] === "attachments" && parts[3] && method === "GET") {
      const result = await attachment(db, { ...context, res }, "admin", "activity", activityId, positiveId(parts[3]));
      return result || true;
    }
    if (activityId && parts[2] === "attachments" && !parts[3] && method === "GET") {
      return json(res, 200, await listAttachments(db, context, "admin", "activity", activityId));
    }
  }
  if (resource === "attendance") {
    if (parts[1] === "sessions" && parts.length === 2 && method === "GET") return json(res, 200, await listSessions(db, context, "admin", url));
    if (parts[1] === "sessions" && parts.length === 2 && method === "POST") return json(res, 201, await createSession(db, context, "admin", await readBody(req)));
    if (parts[1] === "sessions" && parts[2] && parts[3] === "roster" && method === "GET") {
      const sessionId = positiveId(parts[2]);
      if (!sessionId) throw invalid("Invalid club session ID.");
      return json(res, 200, await sessionRoster(db, context, "admin", sessionId));
    }
    if (parts[1] === "sessions" && parts[2] && parts[3] === "records" && method === "PUT") {
      const sessionId = positiveId(parts[2]);
      if (!sessionId) throw invalid("Invalid club session ID.");
      return json(res, 200, await saveAttendance(db, context, "admin", sessionId, await readBody(req)));
    }
    if (parts[1] === "reports" && method === "GET") return json(res, 200, await attendanceReport(db, context, "admin", url));
  }
  if (resource === "achievements") {
    const achievementId = parts[1] ? positiveId(parts[1]) : null;
    if (parts[1] && !achievementId) throw invalid("Invalid achievement ID.");
    if (!achievementId && method === "GET") return json(res, 200, await listAchievements(db, context, "admin", url));
    if (!achievementId && method === "POST") return json(res, 201, { id: await saveAchievement(db, context, "admin", null, await readBody(req)) });
    if (achievementId && parts.length === 2 && method === "PUT") return json(res, 200, { id: await saveAchievement(db, context, "admin", achievementId, await readBody(req)) });
    if (achievementId && parts.length === 2 && method === "GET") return json(res, 200, await achievementDetails(db, context, "admin", achievementId));
    if (achievementId && parts[2] === "attachments" && parts[3] && method === "GET") {
      const result = await attachment(db, { ...context, res }, "admin", "achievement", achievementId, positiveId(parts[3]));
      return result || true;
    }
    if (achievementId && parts[2] === "attachments" && !parts[3] && method === "GET") {
      return json(res, 200, await listAttachments(db, context, "admin", "achievement", achievementId));
    }
  }
  return json(res, 405, { error: "Unsupported club management operation." });
}

async function staffRoutes(db, req, res, method, parts) {
  const resource = parts[0];
  let pageOverride;
  if (resource === "clubs" && method === "GET" && parts.length === 1) {
    pageOverride = ["staff-my-clubs", "staff-my-club-activities", "staff-club-attendance", "staff-club-achievements"];
  } else if (resource === "clubs" && method === "GET" && parts[2] === "coordinators") {
    pageOverride = ["staff-my-clubs", "staff-my-club-activities", "staff-club-achievements"];
  } else if (resource === "clubs" && method === "GET" && parts[2] === "members") {
    pageOverride = ["staff-my-clubs", "staff-club-attendance"];
  } else if (resource === "activities" && method === "GET" && parts.length === 1) {
    pageOverride = ["staff-my-club-activities", "staff-club-attendance", "staff-club-achievements"];
  }
  const context = await getContext(db, req, res, "staff", resource, pageOverride);
  if (!context) return true;
  const url = new URL(req.url, "http://localhost");
  if (resource === "clubs") {
    const clubId = parts[1] ? positiveId(parts[1]) : null;
    if (parts[1] && !clubId) throw invalid("Invalid club ID.");
    if (!clubId && method === "GET") return json(res, 200, await listClubs(db, context, "staff", url));
    if (clubId && parts[2] === "members" && method === "GET") return json(res, 200, await listMembers(db, context, "staff", clubId, url));
    if (clubId && parts[2] === "members" && parts[3] && method === "PUT") {
      const studentId = positiveId(parts[3]);
      if (!studentId) throw invalid("Invalid student ID.");
      return json(res, 200, await reviewMember(db, context, "staff", clubId, studentId, await readBody(req)));
    }
    if (clubId && parts[2] === "coordinators" && method === "GET") {
      await verifyClub(db, context, "staff", clubId);
      const [staff] = await db.execute(
        `SELECT s.id, s.employee_no, s.first_name, s.last_name
         FROM club_staff_coordinators csc JOIN staff s ON s.id = csc.staff_id AND s.college_id = csc.college_id
         WHERE csc.college_id = ? AND csc.club_id = ? AND s.is_active = TRUE
         ORDER BY csc.is_primary DESC, s.first_name, s.last_name`,
        [context.user.college_id, clubId],
      );
      const [students] = await db.execute(
        `SELECT cm.student_id AS id, s.student_no, s.first_name, s.last_name, s.name
         FROM club_memberships cm JOIN students s ON s.id = cm.student_id AND s.college_id = cm.college_id
         WHERE cm.college_id = ? AND cm.club_id = ? AND cm.status = 'Approved'
         ORDER BY s.first_name, s.last_name, s.name`,
        [context.user.college_id, clubId],
      );
      return json(res, 200, { staff, students });
    }
  }
  if (resource === "activities") {
    const activityId = parts[1] ? positiveId(parts[1]) : null;
    if (parts[1] && !activityId) throw invalid("Invalid activity ID.");
    if (!activityId && method === "GET") return json(res, 200, await listActivities(db, context, "staff", url));
    if (!activityId && method === "POST") return json(res, 201, { id: await saveActivity(db, context, "staff", null, await readBody(req)) });
    if (activityId && parts.length === 2 && method === "PUT") return json(res, 200, { id: await saveActivity(db, context, "staff", activityId, await readBody(req)) });
    if (activityId && parts[2] === "registrations" && method === "GET") return json(res, 200, await listRegistrations(db, context, "staff", activityId));
    if (activityId && parts[2] === "registrations" && parts[3] && method === "PUT") {
      const studentId = positiveId(parts[3]);
      if (!studentId) throw invalid("Invalid student ID.");
      return json(res, 200, await reviewRegistration(db, context, "staff", activityId, studentId, await readBody(req)));
    }
    if (activityId && parts[2] === "attachments" && parts[3] && method === "GET") {
      return attachment(db, { ...context, res }, "staff", "activity", activityId, positiveId(parts[3]));
    }
    if (activityId && parts[2] === "attachments" && !parts[3] && method === "GET") return json(res, 200, await listAttachments(db, context, "staff", "activity", activityId));
  }
  if (resource === "attendance") {
    if (parts[1] === "sessions" && parts.length === 2 && method === "GET") return json(res, 200, await listSessions(db, context, "staff", url));
    if (parts[1] === "sessions" && parts.length === 2 && method === "POST") return json(res, 201, await createSession(db, context, "staff", await readBody(req)));
    if (parts[1] === "sessions" && parts[2] && parts[3] === "roster" && method === "GET") {
      const sessionId = positiveId(parts[2]);
      if (!sessionId) throw invalid("Invalid club session ID.");
      return json(res, 200, await sessionRoster(db, context, "staff", sessionId));
    }
    if (parts[1] === "sessions" && parts[2] && parts[3] === "records" && method === "PUT") {
      const sessionId = positiveId(parts[2]);
      if (!sessionId) throw invalid("Invalid club session ID.");
      return json(res, 200, await saveAttendance(db, context, "staff", sessionId, await readBody(req)));
    }
    if (parts[1] === "reports" && method === "GET") return json(res, 200, await attendanceReport(db, context, "staff", url));
  }
  if (resource === "achievements") {
    const achievementId = parts[1] ? positiveId(parts[1]) : null;
    if (parts[1] && !achievementId) throw invalid("Invalid achievement ID.");
    if (!achievementId && method === "GET") return json(res, 200, await listAchievements(db, context, "staff", url));
    if (!achievementId && method === "POST") return json(res, 201, { id: await saveAchievement(db, context, "staff", null, await readBody(req)) });
    if (achievementId && parts.length === 2 && method === "PUT") return json(res, 200, { id: await saveAchievement(db, context, "staff", achievementId, await readBody(req)) });
    if (achievementId && parts.length === 2 && method === "GET") return json(res, 200, await achievementDetails(db, context, "staff", achievementId));
    if (achievementId && parts[2] === "attachments" && parts[3] && method === "GET") {
      return attachment(db, { ...context, res }, "staff", "achievement", achievementId, positiveId(parts[3]));
    }
    if (achievementId && parts[2] === "attachments" && !parts[3] && method === "GET") return json(res, 200, await listAttachments(db, context, "staff", "achievement", achievementId));
  }
  return json(res, 405, { error: "Unsupported staff club operation." });
}

async function studentRoutes(db, req, res, method, parts) {
  const resource = parts[0];
  let pageOverride;
  if (resource === "clubs" && method === "GET" && parts.length === 1) {
    pageOverride = ["student-my-clubs", "student-my-club-activities"];
  } else if (resource === "achievements" && method === "GET" && parts.length === 1) {
    pageOverride = ["student-my-clubs", "student-my-club-achievements"];
  }
  const context = await getContext(db, req, res, "student", resource, pageOverride);
  if (!context) return true;
  const url = new URL(req.url, "http://localhost");
  if (resource === "clubs") {
    const clubId = parts[1] ? positiveId(parts[1]) : null;
    if (parts[1] && !clubId) throw invalid("Invalid club ID.");
    if (!clubId && method === "GET") return json(res, 200, await listClubs(db, context, "student", url));
    if (clubId && parts[2] === "membership" && method === "POST") {
      return json(res, 200, await joinClub(db, context, clubId));
    }
  }
  if (resource === "activities") {
    const activityId = parts[1] ? positiveId(parts[1]) : null;
    if (parts[1] && !activityId) throw invalid("Invalid activity ID.");
    if (!activityId && method === "GET") return json(res, 200, await listActivities(db, context, "student", url));
    if (activityId && parts[2] === "register" && method === "POST") {
      return json(res, 200, await registerActivity(db, context, activityId));
    }
    if (activityId && parts[2] === "attachments" && parts[3] && method === "GET") {
      return attachment(db, { ...context, res }, "student", "activity", activityId, positiveId(parts[3]));
    }
    if (activityId && parts[2] === "attachments" && !parts[3] && method === "GET") return json(res, 200, await listAttachments(db, context, "student", "activity", activityId));
  }
  if (resource === "attendance" && method === "GET") return json(res, 200, await attendanceReport(db, context, "student", url));
  if (resource === "achievements") {
    if (parts[1] && parts[2] === "attachments" && parts[3] && method === "GET") {
      const achievementId = positiveId(parts[1]);
      const attachmentId = positiveId(parts[3]);
      if (!achievementId || !attachmentId) throw invalid("Invalid achievement attachment ID.");
      return attachment(db, { ...context, res }, "student", "achievement", achievementId, attachmentId);
    }
    if (parts[1] && parts[2] === "attachments" && !parts[3] && method === "GET") {
      const achievementId = positiveId(parts[1]);
      if (!achievementId) throw invalid("Invalid achievement ID.");
      return json(res, 200, await listAttachments(db, context, "student", "achievement", achievementId));
    }
    if (!parts[1] && method === "GET") return json(res, 200, await listAchievements(db, context, "student", url));
  }
  return json(res, 405, { error: "Unsupported student club operation." });
}

export async function handleClubRoutes(db, req, res, parts, method) {
  const audience = parts[0];
  if (!["admin", "staff", "student"].includes(audience)) return false;
  const rest = parts.slice(1);
  if (audience === "admin") return adminRoutes(db, req, res, method, rest);
  if (audience === "staff") return staffRoutes(db, req, res, method, rest);
  return studentRoutes(db, req, res, method, rest);
}

function achievementSelect() {
  return `SELECT a.id, a.club_id, c.name AS club_name, a.activity_id, ca.name AS activity_name,
                 a.title, a.description, a.category, a.competition_name, a.achievement_date,
                 a.awarding_organization, a.achievement_level, a.status, a.created_at,
                 u.name AS assigned_by,
                 (SELECT GROUP_CONCAT(CONCAT_WS(' ', s.first_name, s.last_name) ORDER BY s.first_name SEPARATOR ', ')
                  FROM club_achievement_students cas JOIN students s ON s.id = cas.student_id AND s.college_id = cas.college_id
                  WHERE cas.college_id = a.college_id AND cas.achievement_id = a.id) AS students,
                 (SELECT COUNT(*) FROM club_achievement_attachments f
                  WHERE f.college_id = a.college_id AND f.achievement_id = a.id) AS attachment_count
          FROM club_achievements a JOIN clubs c ON c.id = a.club_id AND c.college_id = a.college_id
          LEFT JOIN club_activities ca ON ca.id = a.activity_id AND ca.college_id = a.college_id
          LEFT JOIN users u ON u.id = a.created_by`;
}

async function listAchievements(db, context, audience, url) {
  const filters = parseFilters(url);
  const clauses = ["a.college_id = ?"];
  const params = [context.user.college_id];
  if (audience === "staff") {
    clauses.push(`EXISTS (SELECT 1 FROM club_staff_coordinators csc
      WHERE csc.club_id = a.club_id AND csc.college_id = a.college_id AND csc.staff_id = ?)`);
    params.push(context.staff.id);
  } else if (audience === "student") {
    clauses.push("a.status = 'Published'", "c.status = 'Active'");
    clauses.push(`EXISTS (SELECT 1 FROM club_memberships cm
      WHERE cm.club_id = a.club_id AND cm.college_id = a.college_id
        AND cm.student_id = ? AND cm.status = 'Approved')`);
    params.push(context.student.id);
  }
  const clubId = url.searchParams.get("club_id");
  if (clubId) {
    const id = positiveId(clubId);
    if (!id) throw invalid("Choose a valid club.");
    clauses.push("a.club_id = ?");
    params.push(id);
  }
  if (filters.start) { clauses.push("a.achievement_date >= ?"); params.push(filters.start); }
  if (filters.end) { clauses.push("a.achievement_date <= ?"); params.push(filters.end); }
  const status = url.searchParams.get("status");
  if (audience !== "student" && ["Draft", "Pending", "Published", "Rejected"].includes(status)) {
    clauses.push("a.status = ?");
    params.push(status);
  }
  const where = clauses.join(" AND ");
  const [[count]] = await db.execute(
    `SELECT COUNT(*) AS total FROM club_achievements a
     JOIN clubs c ON c.id = a.club_id AND c.college_id = a.college_id WHERE ${where}`,
    params,
  );
  const exportAll = url.searchParams.get("export") === "csv";
  if (exportAll && Number(count.total) > MAX_EXPORT_ROWS) throw invalid("Export is limited to 10,000 rows. Narrow the filters and try again.", 413);
  const listParams = [...params];
  const [rows] = await db.execute(
    `${achievementSelect()} WHERE ${where}
     ORDER BY a.achievement_date DESC, a.id DESC
     ${paginationSql(filters.page, exportAll)}`,
    listParams,
  );
  return { achievements: rows, total: Number(count.total), page: filters.page, page_size: exportAll ? rows.length : PAGE_SIZE };
}

async function saveAchievement(db, context, audience, id, body) {
  const clubId = positiveId(body.club_id);
  if (!clubId) throw invalid("Choose a club.");
  await verifyClub(db, context, audience, clubId);
  const activityId = body.activity_id ? positiveId(body.activity_id) : null;
  if (body.activity_id && !activityId) throw invalid("Choose a valid activity.");
  if (activityId) {
    const [[activity]] = await db.execute(
      "SELECT id FROM club_activities WHERE id = ? AND college_id = ? AND club_id = ?",
      [activityId, context.user.college_id, clubId],
    );
    if (!activity) throw invalid("Related activity must belong to this club.");
  }
  const title = text(body.title, "Achievement title", 180);
  const description = text(body.description || "", "Description", 5000, false);
  const category = body.category;
  if (!["First Prize", "Second Prize", "Third Prize", "Participation", "Special Recognition", "Other"].includes(category)) {
    throw invalid("Choose a valid achievement category.");
  }
  const competition = text(body.competition_name || "", "Competition name", 180, false);
  const achievementDate = dateValue(body.achievement_date, "Achievement date");
  const organization = text(body.awarding_organization || "", "Awarding organization", 180, false);
  const level = body.achievement_level || "Team";
  if (!["Individual", "Team"].includes(level)) throw invalid("Choose Individual or Team.");
  const studentIdsProvided = Object.prototype.hasOwnProperty.call(body, "student_ids");
  const studentIds = studentIdsProvided ? idList(body.student_ids, "Achievement students") : [];
  if (studentIdsProvided && level === "Individual" && studentIds.length !== 1) throw invalid("Select exactly one student for an individual achievement.");
  if (studentIds.length) {
    const [members] = await db.execute(
      `SELECT student_id FROM club_memberships
       WHERE college_id = ? AND club_id = ? AND status = 'Approved'
         AND student_id IN (${studentIds.map(() => "?").join(",")})`,
      [context.user.college_id, clubId, ...studentIds],
    );
    if (members.length !== studentIds.length) throw invalid("Achievement students must be approved members of this club.");
  }
  let status = body.status || "Pending";
  if (!["Draft", "Pending", "Published", "Rejected"].includes(status)) throw invalid("Choose a valid achievement status.");
  if (audience === "staff" && !["Draft", "Pending"].includes(status)) throw invalid("Only administrators can publish or reject achievements.", 403);
  const files = Object.prototype.hasOwnProperty.call(body, "attachments") ? attachmentsValue(body.attachments) : null;
  return transaction(db, async (conn) => {
    let achievementId = id;
    if (id) {
      const [[existing]] = await conn.execute(
        "SELECT id, status FROM club_achievements WHERE id = ? AND college_id = ? AND club_id = ?",
        [id, context.user.college_id, clubId],
      );
      if (!existing) throw invalid("Achievement not found.", 404);
      if (audience === "staff" && existing.status === "Published") throw invalid("Published achievements can only be edited by an administrator.", 403);
      if (audience === "staff") status = existing.status === "Rejected" ? "Pending" : status;
      await conn.execute(
        `UPDATE club_achievements SET activity_id = ?, title = ?, description = ?, category = ?,
          competition_name = ?, achievement_date = ?, awarding_organization = ?, achievement_level = ?,
          status = ?, verified_by = ?, verified_at = ? WHERE id = ? AND college_id = ?`,
        [activityId, title, description, category, competition, achievementDate, organization, level,
          status, status === "Published" || status === "Rejected" ? context.user.id : null,
          status === "Published" || status === "Rejected" ? new Date() : null, id, context.user.college_id],
      );
    } else {
      const [result] = await conn.execute(
        `INSERT INTO club_achievements
          (college_id, club_id, activity_id, title, description, category, competition_name,
           achievement_date, awarding_organization, achievement_level, status, created_by, verified_by, verified_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [context.user.college_id, clubId, activityId, title, description, category, competition,
          achievementDate, organization, level, status, context.user.id,
          status === "Published" || status === "Rejected" ? context.user.id : null,
          status === "Published" || status === "Rejected" ? new Date() : null],
      );
      achievementId = Number(result.insertId);
    }
    if (studentIdsProvided) {
      await conn.execute("DELETE FROM club_achievement_students WHERE college_id = ? AND achievement_id = ?", [context.user.college_id, achievementId]);
      for (const studentId of studentIds) {
        await conn.execute(
          "INSERT INTO club_achievement_students (college_id, achievement_id, student_id) VALUES (?, ?, ?)",
          [context.user.college_id, achievementId, studentId],
        );
      }
    }
    if (files) {
      await conn.execute("DELETE FROM club_achievement_attachments WHERE college_id = ? AND achievement_id = ?", [context.user.college_id, achievementId]);
      for (const file of files) {
        await conn.execute(
          "INSERT INTO club_achievement_attachments (college_id, achievement_id, file_name, data_url) VALUES (?, ?, ?, ?)",
          [context.user.college_id, achievementId, file.name, file.dataUrl],
        );
      }
    }
    return achievementId;
  });
}
