import { getStudentForUser } from "./portal.js";
import { cleanText, json, positiveId, readBody, requirePage } from "./api.js";

const TYPES = {
  assignment: { label: "Assignment", staffPage: "assign-assignments", studentPage: "student-my-assignments", managementPage: "assignment" },
  activity: { label: "Activity", staffPage: "assign-activities", studentPage: "student-my-activities", managementPage: "activity" },
  note: { label: "Notes", staffPage: "assign-notes", studentPage: "student-my-notes", managementPage: "notes" },
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ATTACHMENT_LENGTH = 4_300_000;

function invalid(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function validDate(value, label, required = true) {
  if (!value && !required) return null;
  if (typeof value !== "string" || !DATE_PATTERN.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw invalid(`${label} must be a valid date.`);
  }
  if (new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) {
    throw invalid(`${label} must be a valid date.`);
  }
  return value;
}

function subjectKey(semesterId, subjectId) {
  return `${Number(semesterId)}:${Number(subjectId)}`;
}

function scopeKey(scope) {
  return [scope.academic_year_id, scope.semester_id, scope.subject_id, scope.class_name || "", scope.section || ""]
    .map((value) => encodeURIComponent(String(value)))
    .join("|");
}

function subjectLabel(row) {
  return [row.subject_name, row.course_name, row.degree_name, row.year_name, row.semester_name].join(" - ");
}

function filtersFromUrl(url) {
  const start = validDate(url.searchParams.get("start_date") || "", "Start date", false);
  const end = validDate(url.searchParams.get("end_date") || "", "End date", false);
  if (start && end && start > end) throw invalid("Start date must be on or before end date.");
  const page = Math.max(1, Math.min(1_000_000, Number.parseInt(url.searchParams.get("page") || "1", 10) || 1));
  const subject = url.searchParams.get("subject") || "";
  let subjectIds = null;
  if (subject) {
    const [semesterId, subjectId] = subject.split(":").map(positiveId);
    if (!semesterId || !subjectId || subject.split(":").length !== 2) throw invalid("Choose a valid subject filter.");
    subjectIds = { semesterId, subjectId };
  }
  return { start, end, page, subjectIds };
}

function attachmentFromBody(body) {
  const name = body.attachment_name ? cleanText(body.attachment_name, "Attachment name", 255) : null;
  const data = body.attachment_data_url || null;
  if ((name && !data) || (!name && data)) throw invalid("Choose a valid attachment.");
  if (data !== null && (typeof data !== "string" || data.length > MAX_ATTACHMENT_LENGTH
    || !/^data:[\w.+-]+\/[\w.+-]+;base64,[A-Za-z0-9+/]*={0,2}$/.test(data))) {
    throw invalid("Attachment must be a valid file smaller than 3 MB.");
  }
  return { name, data };
}

async function staffProfile(db, user) {
  const [[staff]] = await db.execute(
    "SELECT id FROM staff WHERE college_id = ? AND user_id = ? AND is_active = TRUE LIMIT 1",
    [user.college_id, user.id],
  );
  if (!staff) throw invalid("Your staff profile is not linked to this account.", 404);
  return staff;
}

async function subjectScopes(db, collegeId, staffId) {
  const [modern] = await db.execute(
    `SELECT ss.academic_year_id, ss.semester_id, ss.subject_id,
            COALESCE(sa.class_name, '') AS class_name, COALESCE(sa.section, '') AS section,
            s.name AS subject_name, c.name AS course_name, d.name AS degree_name,
            y.name AS year_name, sm.name AS semester_name
     FROM staff_semester_subject_allocations ss
     JOIN academic_years ay ON ay.id = ss.academic_year_id AND ay.college_id = ss.college_id AND ay.is_active = TRUE
     JOIN semesters sm ON sm.id = ss.semester_id AND sm.college_id = ss.college_id AND sm.is_active = TRUE
     JOIN courses c ON c.id = sm.course_id AND c.college_id = ss.college_id
     JOIN degrees d ON d.id = sm.degree_id AND d.college_id = ss.college_id
     JOIN course_years y ON y.id = sm.year_id AND y.college_id = ss.college_id
     JOIN subjects s ON s.id = ss.subject_id AND s.college_id = ss.college_id AND s.is_active = TRUE
     LEFT JOIN staff_semester_allocations sa
       ON sa.college_id = ss.college_id AND sa.staff_id = ss.staff_id
      AND sa.academic_year_id = ss.academic_year_id AND sa.semester_id = ss.semester_id AND sa.is_active = TRUE
     WHERE ss.college_id = ? AND ss.staff_id = ? AND ss.is_active = TRUE
       AND (sa.id IS NOT NULL OR NOT EXISTS (
         SELECT 1 FROM staff_semester_allocations sx
         WHERE sx.college_id = ss.college_id AND sx.staff_id = ss.staff_id
           AND sx.academic_year_id = ss.academic_year_id AND sx.semester_id = ss.semester_id AND sx.is_active = TRUE
       ))
     ORDER BY c.name, d.name, y.name, sm.name, s.name, sa.class_name, sa.section`,
    [collegeId, staffId],
  );
  const [legacy] = await db.execute(
    `SELECT a.academic_year_id, a.semester_id, a.subject_id, a.class_name, a.section,
            s.name AS subject_name, c.name AS course_name, d.name AS degree_name,
            y.name AS year_name, sm.name AS semester_name
     FROM staff_subject_allocations a
     JOIN academic_years ay ON ay.id = a.academic_year_id AND ay.college_id = a.college_id AND ay.is_active = TRUE
     JOIN semesters sm ON sm.id = a.semester_id AND sm.college_id = a.college_id AND sm.is_active = TRUE
     JOIN courses c ON c.id = sm.course_id AND c.college_id = a.college_id
     JOIN degrees d ON d.id = sm.degree_id AND d.college_id = a.college_id
     JOIN course_years y ON y.id = sm.year_id AND y.college_id = a.college_id
     JOIN subjects s ON s.id = a.subject_id AND s.college_id = a.college_id AND s.is_active = TRUE
     WHERE a.college_id = ? AND a.staff_id = ? AND a.is_active = TRUE
     ORDER BY c.name, d.name, y.name, sm.name, s.name, a.class_name, a.section`,
    [collegeId, staffId],
  );
  const scopes = new Map();
  for (const row of [...modern, ...legacy]) {
    const key = scopeKey(row);
    const label = subjectLabel(row);
    if (!scopes.has(key)) scopes.set(key, {
      ...row,
      academic_year_id: Number(row.academic_year_id),
      semester_id: Number(row.semester_id),
      subject_id: Number(row.subject_id),
      subject_key: subjectKey(row.semester_id, row.subject_id),
      scope_key: key,
      subject_label: label,
      label: `${label}${row.class_name ? ` · Class ${row.class_name} · Section ${row.section}` : ""}`,
    });
  }
  return [...scopes.values()];
}

async function requestContext(db, req, res, type, audience) {
  const config = TYPES[type];
  if (!config) throw invalid("Choose a valid classroom item type.");
  const page = audience === "staff" ? config.staffPage
    : audience === "student" ? config.studentPage : config.managementPage;
  const user = await requirePage(req, res, db, [page]);
  if (!user) return null;
  if (!user.college_id) throw invalid("Classroom items are available only to college accounts.", 403);
  if (audience === "staff") return { user, staff: await staffProfile(db, user) };
  if (audience === "student") return { user, student: await getStudentForUser(db, req, user) };
  return { user };
}

function itemSelect(includeSubmission = false) {
  return `SELECT w.id, ${includeSubmission ? "sub.status AS submission_status" : "NULL AS submission_status"}, w.type, w.title, w.description, w.start_date, w.due_date,
                 w.attachment_name, w.is_published,
                 w.academic_year_id, w.semester_id, w.subject_id, w.class_name, w.section,
                 w.created_at, w.updated_at,
                 s.name AS subject_name, s.code AS subject_code,
                 c.name AS course_name, d.name AS degree_name, y.name AS year_name,
                 sm.name AS semester_name, CONCAT_WS(' ', st.first_name, st.last_name) AS assigned_by
          FROM classroom_work_items w
          JOIN subjects s ON s.id = w.subject_id
          JOIN semesters sm ON sm.id = w.semester_id
          JOIN courses c ON c.id = sm.course_id
          JOIN degrees d ON d.id = sm.degree_id
          JOIN course_years y ON y.id = sm.year_id
          LEFT JOIN staff st ON st.id = w.staff_id`;
}

function applySubjectFilter(filters, clauses, params, alias = "w") {
  if (!filters.subjectIds) return;
  clauses.push(`${alias}.semester_id = ? AND ${alias}.subject_id = ?`);
  params.push(filters.subjectIds.semesterId, filters.subjectIds.subjectId);
}

function applyDateFilters(filters, clauses, params, alias = "w") {
  if (filters.start) { clauses.push(`${alias}.start_date >= ?`); params.push(filters.start); }
  if (filters.end) { clauses.push(`${alias}.due_date <= ?`); params.push(filters.end); }
}

async function listItems(db, { collegeId, type, filters, audience, staffId, student }) {
  const clauses = ["w.college_id = ?", "w.type = ?"];
  const params = [collegeId, type];
  if (audience === "staff") { clauses.push("w.staff_id = ?"); params.push(staffId); }
  if (audience === "student") {
    clauses.push("w.is_published = TRUE", "w.academic_year_id = ?", "w.semester_id = ?");
    params.push(student.academic_year_id, student.semester_id);
    clauses.push("(w.class_name = '' OR w.class_name = ?)", "(w.section = '' OR w.section = ?)");
    params.push(student.class_name || "", student.section || "");
    if (type !== "note") {
      clauses.push("(sub.status IS NULL OR sub.status <> 'Completed')");
      if (filters.status === "Completed") clauses[clauses.length - 1] = "sub.status = 'Completed'";
      else if (filters.status === "Pending") clauses[clauses.length - 1] = "(sub.status IS NULL OR sub.status <> 'Completed')";
    }
  }
  applyDateFilters(filters, clauses, params);
  applySubjectFilter(filters, clauses, params);
  const where = clauses.join(" AND ");
  const submissionJoin = audience === "student"
    ? " LEFT JOIN classroom_work_submissions sub ON sub.work_item_id = w.id AND sub.student_id = ? AND sub.college_id = w.college_id"
    : "";
  const countParams = audience === "student" ? [student.id, ...params] : params;
  const [[count]] = await db.execute(
    `SELECT COUNT(*) AS total FROM classroom_work_items w${submissionJoin} WHERE ${where}`,
    countParams,
  );
  const offset = (filters.page - 1) * 25;
  const listParams = audience === "student" ? [student.id, ...params] : [...params];
  const [rows] = await db.execute(
    `${itemSelect(audience === "student")}${submissionJoin}
     WHERE ${where}
     ORDER BY COALESCE(w.start_date, DATE(w.created_at)) DESC, w.id DESC LIMIT 25 OFFSET ${offset}`,
    listParams,
  );
  const normalized = rows.map((row) => ({
    ...row,
    subject_key: subjectKey(row.semester_id, row.subject_id),
    subject_label: subjectLabel(row),
    status: audience === "student" && type !== "note" ? row.submission_status || "Not Submitted" : undefined,
  }));
  return { items: normalized, total: Number(count.total), page: filters.page, page_size: 25 };
}

async function getSubjectOptions(db, context, type, audience) {
  if (audience === "staff") {
    const scopes = await subjectScopes(db, context.user.college_id, context.staff.id);
    return scopes;
  }
  const clauses = ["w.college_id = ?", "w.type = ?"];
  const params = [context.user.college_id, type];
  if (audience === "student") {
    const student = context.student;
    clauses.push("w.is_published = TRUE", "w.academic_year_id = ?", "w.semester_id = ?");
    params.push(student.academic_year_id, student.semester_id);
    clauses.push("(w.class_name = '' OR w.class_name = ?)", "(w.section = '' OR w.section = ?)");
    params.push(student.class_name || "", student.section || "");
  }
  const [rows] = await db.execute(
    `SELECT DISTINCT w.academic_year_id, w.semester_id, w.subject_id,
            s.name AS subject_name, c.name AS course_name, d.name AS degree_name,
            y.name AS year_name, sm.name AS semester_name
     FROM classroom_work_items w
     JOIN subjects s ON s.id = w.subject_id
     JOIN semesters sm ON sm.id = w.semester_id
     JOIN courses c ON c.id = sm.course_id
     JOIN degrees d ON d.id = sm.degree_id
     JOIN course_years y ON y.id = sm.year_id
     WHERE ${clauses.join(" AND ")}
     ORDER BY s.name, c.name, d.name, y.name, sm.name`,
    params,
  );
  return rows.map((row) => ({
    ...row,
    subject_key: subjectKey(row.semester_id, row.subject_id),
    label: subjectLabel(row),
  }));
}

async function staffItems(db, req, res, type, method, parts) {
  const context = await requestContext(db, req, res, type, "staff");
  if (!context) return true;
  const { user, staff } = context;
  const url = new URL(req.url, "http://localhost");
  if (method === "GET" && parts.length === 1 && parts[0] === "subjects") {
    return json(res, 200, { subjects: await subjectScopes(db, user.college_id, staff.id) }), true;
  }
  if (method === "GET" && parts.length === 0) {
    const filters = filtersFromUrl(url);
    const result = await listItems(db, { collegeId: user.college_id, type, filters, audience: "staff", staffId: staff.id });
    return json(res, 200, result), true;
  }
  if (method === "POST" && parts.length === 0) {
    const body = await readBody(req);
    const scopeKeyValue = typeof body.scope_key === "string" ? body.scope_key : "";
    const scope = (await subjectScopes(db, user.college_id, staff.id)).find((item) => item.scope_key === scopeKeyValue);
    if (!scope) throw invalid("Choose a subject and class assigned to you.", 403);
    const title = cleanText(body.title, `${TYPES[type].label} title`, 180);
    const description = cleanText(body.description, type === "note" ? "Notes" : "Description", 12000, type === "note");
    const startDate = type === "note" ? null : validDate(body.start_date, "Start date");
    const dueDate = type === "note" ? null : validDate(body.due_date, "Due date");
    if (startDate && dueDate < startDate) throw invalid("Due date must be on or after the start date.");
    const { name, data } = attachmentFromBody(body);
    const [result] = await db.execute(
      `INSERT INTO classroom_work_items
         (college_id, staff_id, academic_year_id, semester_id, subject_id, class_name, section,
          type, title, description, start_date, due_date, attachment_name, attachment_data_url, is_published)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [user.college_id, staff.id, scope.academic_year_id, scope.semester_id, scope.subject_id,
        scope.class_name || "", scope.section || "", type, title, description, startDate, dueDate,
        name, data, type !== "note"],
    );
    return json(res, 201, { id: Number(result.insertId) }), true;
  }
  const itemId = parts.length >= 1 ? positiveId(parts[0]) : null;
  if (parts.length >= 1 && !itemId) throw invalid("Invalid classroom item ID.");
  if (method === "GET" && parts.length === 2 && parts[1] === "attachment") {
    const [[file]] = await db.execute(
      "SELECT attachment_name, attachment_data_url FROM classroom_work_items WHERE id = ? AND college_id = ? AND staff_id = ? AND type = ?",
      [itemId, user.college_id, staff.id, type],
    );
    if (!file?.attachment_data_url) throw invalid("Attachment not found.", 404);
    return json(res, 200, { name: file.attachment_name, data_url: file.attachment_data_url }), true;
  }
  if (method === "GET" && parts.length === 2 && parts[1] === "students") {
    const [[item]] = await db.execute(
      "SELECT id, academic_year_id, semester_id, class_name, section FROM classroom_work_items WHERE id = ? AND college_id = ? AND staff_id = ? AND type = ?",
      [itemId, user.college_id, staff.id, type],
    );
    if (!item) throw invalid("Classroom item not found.", 404);
    const [students] = await db.execute(
      `SELECT s.id, s.student_no, s.name, s.first_name, s.last_name,
              COALESCE(sub.status, 'Not Submitted') AS status
       FROM students s
       LEFT JOIN classroom_work_submissions sub
         ON sub.college_id = s.college_id AND sub.student_id = s.id AND sub.work_item_id = ?
       WHERE s.college_id = ? AND s.status = 'Active' AND s.academic_year_id = ? AND s.semester_id = ?
         AND (? = '' OR s.class_name = ?) AND (? = '' OR s.section = ?)
       ORDER BY s.first_name, s.last_name, s.name`,
      [itemId, user.college_id, item.academic_year_id, item.semester_id,
        item.class_name || "", item.class_name || "", item.section || "", item.section || ""],
    );
    return json(res, 200, { students }), true;
  }
  if (method === "PUT" && parts.length === 3 && parts[1] === "students") {
    const studentId = positiveId(parts[2]);
    if (!studentId) throw invalid("Invalid student ID.");
    const body = await readBody(req);
    if (!["Completed", "Rejected"].includes(body.status)) throw invalid("Choose Completed or Rejected.");
    const [result] = await db.execute(
      `UPDATE classroom_work_submissions sub
       JOIN classroom_work_items w ON w.id = sub.work_item_id AND w.college_id = sub.college_id
       JOIN students s ON s.id = sub.student_id AND s.college_id = sub.college_id
       SET sub.status = ?, sub.reviewed_by = ?, sub.reviewed_at = CURRENT_TIMESTAMP
       WHERE w.id = ? AND w.college_id = ? AND w.staff_id = ? AND w.type = ?
         AND s.id = ? AND sub.status = 'Submitted' AND s.academic_year_id = w.academic_year_id
         AND s.semester_id = w.semester_id
         AND (w.class_name = '' OR s.class_name = w.class_name)
         AND (w.section = '' OR s.section = w.section)`,
      [body.status, user.id, itemId, user.college_id, staff.id, type, studentId],
    );
    if (!result.affectedRows) throw invalid("This student has no submission awaiting review.", 409);
    return json(res, 200, { ok: true }), true;
  }
  if (method === "PUT" && parts.length === 1) {
    const body = await readBody(req);
    const [[existing]] = await db.execute(
      "SELECT id, type FROM classroom_work_items WHERE id = ? AND college_id = ? AND staff_id = ? AND type = ?",
      [itemId, user.college_id, staff.id, type],
    );
    if (!existing) throw invalid("Classroom item not found.", 404);
    if (type === "note" && Object.prototype.hasOwnProperty.call(body, "is_published")) {
      if (typeof body.is_published !== "boolean") throw invalid("Choose whether the notes are published.");
      await db.execute(
        "UPDATE classroom_work_items SET is_published = ? WHERE id = ? AND college_id = ? AND staff_id = ? AND type = 'note'",
        [body.is_published, itemId, user.college_id, staff.id],
      );
      return json(res, 200, { ok: true }), true;
    }
    const scope = (await subjectScopes(db, user.college_id, staff.id))
      .find((item) => item.scope_key === body.scope_key);
    if (!scope) throw invalid("Choose a subject and class assigned to you.", 403);
    const title = cleanText(body.title, `${TYPES[type].label} title`, 180);
    const description = cleanText(body.description, type === "note" ? "Notes" : "Description", 12000, type === "note");
    const startDate = type === "note" ? null : validDate(body.start_date, "Start date");
    const dueDate = type === "note" ? null : validDate(body.due_date, "Due date");
    if (startDate && dueDate < startDate) throw invalid("Due date must be on or after the start date.");
    const preserveAttachment = body.preserve_attachment === true;
    const { name, data } = preserveAttachment ? { name: null, data: null } : attachmentFromBody(body);
    if (preserveAttachment && (body.attachment_name || body.attachment_data_url)) {
      throw invalid("Choose either a replacement attachment or keep the current file.");
    }
    const attachmentSql = preserveAttachment ? "" : ", attachment_name = ?, attachment_data_url = ?";
    const attachmentParams = preserveAttachment ? [] : [name, data];
    await db.execute(
      `UPDATE classroom_work_items SET academic_year_id = ?, semester_id = ?, subject_id = ?,
        class_name = ?, section = ?, title = ?, description = ?, start_date = ?, due_date = ?${attachmentSql}
       WHERE id = ? AND college_id = ? AND staff_id = ? AND type = ?`,
      [scope.academic_year_id, scope.semester_id, scope.subject_id, scope.class_name || "", scope.section || "",
        title, description, startDate, dueDate, ...attachmentParams, itemId, user.college_id, staff.id, type],
    );
    return json(res, 200, { ok: true }), true;
  }
  return json(res, 405, { error: "Unsupported classroom item operation." }), true;
}

async function studentItems(db, req, res, type, method, parts) {
  const context = await requestContext(db, req, res, type, "student");
  if (!context) return true;
  const { user, student } = context;
  const url = new URL(req.url, "http://localhost");
  if (method === "GET" && parts.length === 1 && parts[0] === "subjects") {
    return json(res, 200, { subjects: await getSubjectOptions(db, context, type, "student") }), true;
  }
  if (method === "GET" && parts.length === 0) {
    const filters = filtersFromUrl(url);
    filters.status = url.searchParams.get("status") || "Pending";
    if (!["Pending", "Completed"].includes(filters.status)) throw invalid("Choose Pending or Completed.");
    const result = await listItems(db, { collegeId: user.college_id, type, filters, audience: "student", student });
    return json(res, 200, result), true;
  }
  const itemId = parts.length >= 1 ? positiveId(parts[0]) : null;
  if (method === "GET" && parts.length === 2 && parts[1] === "attachment") {
    const [[file]] = await db.execute(
      `SELECT w.attachment_name, w.attachment_data_url FROM classroom_work_items w
       WHERE w.id = ? AND w.college_id = ? AND w.type = ? AND w.is_published = TRUE
         AND w.academic_year_id = ? AND w.semester_id = ?
         AND (w.class_name = '' OR w.class_name = ?) AND (w.section = '' OR w.section = ?)`,
      [itemId, user.college_id, type, student.academic_year_id, student.semester_id,
        student.class_name || "", student.section || ""],
    );
    if (!file?.attachment_data_url) throw invalid("Attachment not found.", 404);
    return json(res, 200, { name: file.attachment_name, data_url: file.attachment_data_url }), true;
  }
  if (method === "POST" && parts.length === 2 && parts[1] === "submit" && itemId && type !== "note") {
    const [[item]] = await db.execute(
      `SELECT id FROM classroom_work_items
       WHERE id = ? AND college_id = ? AND type = ? AND is_published = TRUE
         AND academic_year_id = ? AND semester_id = ?
         AND (class_name = '' OR class_name = ?) AND (section = '' OR section = ?)`,
      [itemId, user.college_id, type, student.academic_year_id, student.semester_id,
        student.class_name || "", student.section || ""],
    );
    if (!item) throw invalid("Classroom item not found for your class.", 404);
    const [[existing]] = await db.execute(
      "SELECT status FROM classroom_work_submissions WHERE college_id = ? AND work_item_id = ? AND student_id = ?",
      [user.college_id, itemId, student.id],
    );
    if (existing && existing.status !== "Rejected") {
      throw invalid(existing.status === "Completed" ? "This work is already completed." : "Your submission is awaiting review.", 409);
    }
    if (existing) {
      const [result] = await db.execute(
        `UPDATE classroom_work_submissions SET status = 'Submitted', submitted_at = CURRENT_TIMESTAMP,
           reviewed_by = NULL, reviewed_at = NULL
         WHERE college_id = ? AND work_item_id = ? AND student_id = ? AND status = 'Rejected'`,
        [user.college_id, itemId, student.id],
      );
      if (!result.affectedRows) throw invalid("Your submission changed while it was being updated. Refresh and try again.", 409);
    } else {
      await db.execute(
        `INSERT INTO classroom_work_submissions (college_id, work_item_id, student_id, status)
         VALUES (?, ?, ?, 'Submitted')`,
        [user.college_id, itemId, student.id],
      );
    }
    await db.execute(
      `INSERT INTO notifications (college_id, recipient_user_id, notification_type, title, message)
       SELECT w.college_id, st.user_id, 'student_submission', ?,
              CONCAT(?, w.title, ' · ', COALESCE(NULLIF(s.name, ''), s.student_no), '.')
       FROM classroom_work_items w
       JOIN staff st ON st.id = w.staff_id AND st.college_id = w.college_id
       JOIN students s ON s.id = ? AND s.college_id = w.college_id
       WHERE w.id = ? AND w.college_id = ? AND st.user_id IS NOT NULL`,
      [type === "assignment" ? "Assignment submitted" : "Activity submitted",
        type === "assignment" ? "Assignment " : "Activity ",
        student.id,
        itemId, user.college_id],
    );
    return json(res, 200, { ok: true, status: "Submitted" }), true;
  }
  return json(res, 405, { error: "Unsupported student classroom operation." }), true;
}

async function managementItems(db, req, res, type, method, parts) {
  const context = await requestContext(db, req, res, type, "management");
  if (!context) return true;
  const { user } = context;
  const url = new URL(req.url, "http://localhost");
  if (method === "GET" && parts.length === 1 && parts[0] === "subjects") {
    return json(res, 200, { subjects: await getSubjectOptions(db, context, type, "management") }), true;
  }
  if (method === "GET" && parts.length === 0) {
    const filters = filtersFromUrl(url);
    const result = await listItems(db, { collegeId: user.college_id, type, filters, audience: "management" });
    return json(res, 200, result), true;
  }
  const itemId = parts.length >= 1 ? positiveId(parts[0]) : null;
  if (parts.length >= 1 && !itemId) throw invalid("Invalid classroom item ID.");
  if (method === "GET" && parts.length === 2 && parts[1] === "attachment") {
    const [[file]] = await db.execute(
      "SELECT attachment_name, attachment_data_url FROM classroom_work_items WHERE id = ? AND college_id = ? AND type = ?",
      [itemId, user.college_id, type],
    );
    if (!file?.attachment_data_url) throw invalid("Attachment not found.", 404);
    return json(res, 200, { name: file.attachment_name, data_url: file.attachment_data_url }), true;
  }
  if (method === "GET" && parts.length === 2 && parts[1] === "students") {
    const [[item]] = await db.execute(
      "SELECT id, academic_year_id, semester_id, class_name, section FROM classroom_work_items WHERE id = ? AND college_id = ? AND type = ?",
      [itemId, user.college_id, type],
    );
    if (!item) throw invalid("Classroom item not found.", 404);
    const [students] = await db.execute(
      `SELECT s.id, s.student_no, s.name, s.first_name, s.last_name,
              COALESCE(sub.status, 'Not Submitted') AS status
       FROM students s LEFT JOIN classroom_work_submissions sub
         ON sub.college_id = s.college_id AND sub.student_id = s.id AND sub.work_item_id = ?
       WHERE s.college_id = ? AND s.status = 'Active' AND s.academic_year_id = ? AND s.semester_id = ?
         AND (? = '' OR s.class_name = ?) AND (? = '' OR s.section = ?)
       ORDER BY s.first_name, s.last_name, s.name`,
      [itemId, user.college_id, item.academic_year_id, item.semester_id,
        item.class_name || "", item.class_name || "", item.section || "", item.section || ""],
    );
    return json(res, 200, { students }), true;
  }
  if (method === "PUT" && parts.length === 3 && parts[1] === "students") {
    const studentId = positiveId(parts[2]);
    if (!studentId) throw invalid("Invalid student ID.");
    const body = await readBody(req);
    if (!["Completed", "Rejected"].includes(body.status)) throw invalid("Choose Completed or Rejected.");
    const [result] = await db.execute(
      `UPDATE classroom_work_submissions sub
       JOIN classroom_work_items w ON w.id = sub.work_item_id AND w.college_id = sub.college_id
       JOIN students s ON s.id = sub.student_id AND s.college_id = sub.college_id
       SET sub.status = ?, sub.reviewed_by = ?, sub.reviewed_at = CURRENT_TIMESTAMP
       WHERE w.id = ? AND w.college_id = ? AND w.type = ? AND s.id = ? AND sub.status = 'Submitted'
         AND s.academic_year_id = w.academic_year_id AND s.semester_id = w.semester_id
         AND (w.class_name = '' OR s.class_name = w.class_name)
         AND (w.section = '' OR s.section = w.section)`,
      [body.status, user.id, itemId, user.college_id, type, studentId],
    );
    if (!result.affectedRows) throw invalid("This student has no submission awaiting review.", 409);
    return json(res, 200, { ok: true }), true;
  }
  if (method === "GET" && type === "note" && parts.length === 1) {
    const [[note]] = await db.execute(
      `${itemSelect()} WHERE w.id = ? AND w.college_id = ? AND w.type = 'note'`,
      [itemId, user.college_id],
    );
    if (!note) throw invalid("Notes not found.", 404);
    return json(res, 200, { item: { ...note, subject_label: subjectLabel(note) } }), true;
  }
  return json(res, 405, { error: "Unsupported classroom item operation." }), true;
}

export async function handleClassroomRoutes(db, req, res, parts, method) {
  if (parts[0] !== "classroom") return false;
  const audience = parts[1];
  const type = parts[2];
  const routeParts = parts.slice(3);
  if (audience === "staff") await staffItems(db, req, res, type, method, routeParts);
  else if (audience === "student") await studentItems(db, req, res, type, method, routeParts);
  else if (audience === "management") await managementItems(db, req, res, type, method, routeParts);
  else return json(res, 404, { error: "Classroom endpoint not found." }), true;
  return true;
}
