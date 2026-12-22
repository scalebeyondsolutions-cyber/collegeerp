import { cleanText, json, positiveId, readBody, requirePage } from "./api.js";
import { getStudentForUser } from "./portal.js";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MANAGEMENT_PAGE = "time-table-entry";

function failure(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function numberId(value, label) {
  const id = positiveId(value);
  if (!id) throw failure(`Choose a valid ${label}.`);
  return id;
}

async function ensureActiveAcademicYear(db, college, academicYearId) {
  const [[year]] = await db.execute(
    "SELECT id FROM academic_years WHERE id = ? AND college_id = ? AND is_active = TRUE LIMIT 1",
    [academicYearId, college],
  );
  if (!year) throw failure("Choose an active academic year from this college.");
}

function integerParam(value, fallback, min, max) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}

export function normalizeWorkingDays(value) {
  const values = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  const days = [...new Set(values.map((day) => cleanText(day, "Working day", 12)).filter((day) => DAYS.includes(day)))];
  if (!days.length || days.length !== values.length) throw failure("Choose one or more valid working days from Monday to Saturday.");
  return DAYS.filter((day) => days.includes(day));
}

function targetFromBody(body) {
  return {
    academic_year_id: numberId(body.academic_year_id, "academic year"),
    course_id: numberId(body.course_id, "course"),
    degree_id: numberId(body.degree_id, "degree"),
    year_id: numberId(body.year_id, "year"),
    semester_id: numberId(body.semester_id, "semester"),
    class_name: cleanText(body.class_name, "Class", 80),
    section: cleanText(body.section, "Section", 80),
    working_days: normalizeWorkingDays(body.working_days),
  };
}

async function getPeriodSet(db, college, academicYearId, includeReferenced = false) {
  const [[custom]] = await db.execute(
    "SELECT id FROM period_timings WHERE college_id = ? AND academic_year_id = ? LIMIT 1",
    [college, academicYearId],
  );
  const scopeSql = custom ? "p.academic_year_id = ?" : "p.academic_year_id IS NULL";
  const params = custom ? [college, academicYearId] : [college];
  const referencedSql = includeReferenced
    ? ` OR EXISTS (
          SELECT 1 FROM timetable_slots ts
          JOIN timetable_schedules tt ON tt.id = ts.timetable_id
          WHERE ts.period_id = p.id AND tt.college_id = ? AND tt.academic_year_id = ?
        )`
    : "";
  if (includeReferenced) params.push(college, academicYearId);
  const [rows] = await db.execute(
    `SELECT p.id, p.name, p.period_number, p.sort_order,
            TIME_FORMAT(p.from_time, '%H:%i') AS from_time,
            TIME_FORMAT(p.to_time, '%H:%i') AS to_time,
            p.is_break, p.is_active, p.academic_year_id
     FROM period_timings p
     WHERE p.college_id = ? AND ${scopeSql}
       AND (p.is_active = TRUE${referencedSql})
     ORDER BY p.period_number, p.sort_order, p.from_time, p.id`,
    params,
  );
  return rows.map((row) => ({
    ...row,
    id: Number(row.id),
    period_number: Number(row.period_number),
    sort_order: Number(row.sort_order),
    academic_year_id: row.academic_year_id === null ? null : Number(row.academic_year_id),
    is_break: Boolean(row.is_break),
    is_active: Boolean(row.is_active),
  }));
}

async function timetableOptions(db, college, academicYearId) {
  const [academicYears] = await db.execute(
    `SELECT id, name, is_current FROM academic_years
     WHERE college_id = ? AND is_active = TRUE ORDER BY is_current DESC, start_date DESC`,
    [college],
  );
  const [groups] = await db.execute(
    `SELECT s.academic_year_id, ay.name AS academic_year_name,
            s.course_id, c.name AS course_name, s.degree_id, d.name AS degree_name,
            s.course_year_id AS year_id, y.name AS year_name, s.semester_id, sm.name AS semester_name,
            s.class_name, s.section
     FROM students s
     JOIN academic_years ay ON ay.id = s.academic_year_id AND ay.college_id = s.college_id
     JOIN courses c ON c.id = s.course_id AND c.college_id = s.college_id
     JOIN degrees d ON d.id = s.degree_id AND d.course_id = c.id AND d.college_id = s.college_id
     JOIN course_years y ON y.id = s.course_year_id AND y.course_id = c.id AND y.degree_id = d.id AND y.college_id = s.college_id
     JOIN semesters sm ON sm.id = s.semester_id AND sm.course_id = c.id AND sm.degree_id = d.id AND sm.year_id = y.id AND sm.college_id = s.college_id
     WHERE s.college_id = ? AND s.status = 'Active' AND ay.is_active = TRUE
       AND c.is_active = TRUE AND d.is_active = TRUE AND y.is_active = TRUE AND sm.is_active = TRUE
       AND s.academic_year_id IS NOT NULL AND s.course_id IS NOT NULL AND s.degree_id IS NOT NULL
       AND s.course_year_id IS NOT NULL AND s.semester_id IS NOT NULL
       AND s.class_name <> '' AND s.section <> ''
     GROUP BY s.academic_year_id, ay.name, s.course_id, c.name, s.degree_id, d.name,
              s.course_year_id, y.name, s.semester_id, sm.name, s.class_name, s.section
     ORDER BY ay.start_date DESC, c.name, d.name, y.name, sm.name, s.class_name, s.section`,
    [college],
  );
  const [subjects] = await db.execute(
    `SELECT ss.academic_year_id, ss.semester_id, sub.id, sub.code, sub.name
     FROM semester_subjects ss
     JOIN subjects sub ON sub.id = ss.subject_id AND sub.college_id = ss.college_id AND sub.is_active = TRUE
     JOIN semesters sm ON sm.id = ss.semester_id AND sm.college_id = ss.college_id AND sm.is_active = TRUE
     WHERE ss.college_id = ?
     ORDER BY sub.name, sub.code`,
    [college],
  );
  const [staff] = await db.execute(
    `SELECT id, employee_no, first_name, last_name
     FROM staff WHERE college_id = ? AND is_active = TRUE
     ORDER BY first_name, last_name, employee_no`,
    [college],
  );
  const periods = academicYearId ? await getPeriodSet(db, college, academicYearId) : [];
  return {
    academic_years: academicYears.map((row) => ({ ...row, id: Number(row.id), is_current: Boolean(row.is_current) })),
    groups: groups.map((row) => ({
      ...row,
      academic_year_id: Number(row.academic_year_id),
      course_id: Number(row.course_id),
      degree_id: Number(row.degree_id),
      year_id: Number(row.year_id),
      semester_id: Number(row.semester_id),
    })),
    subjects: subjects.map((row) => ({
      ...row,
      academic_year_id: Number(row.academic_year_id),
      semester_id: Number(row.semester_id),
      id: Number(row.id),
    })),
    staff: staff.map((row) => ({
      id: Number(row.id),
      employee_no: row.employee_no,
      name: `${row.first_name} ${row.last_name}`.trim(),
    })),
    periods,
  };
}

async function validateTarget(db, college, target) {
  const [[group]] = await db.execute(
    `SELECT ay.name AS academic_year_name, c.name AS course_name, dep.name AS course_department_name, d.name AS degree_name,
            y.name AS year_name, sm.name AS semester_name
     FROM academic_years ay
     JOIN courses c ON c.id = ? AND c.college_id = ay.college_id AND c.is_active = TRUE
     LEFT JOIN departments dep ON dep.id = c.department_id
     JOIN degrees d ON d.id = ? AND d.course_id = c.id AND d.college_id = ay.college_id AND d.is_active = TRUE
     JOIN course_years y ON y.id = ? AND y.course_id = c.id AND y.degree_id = d.id AND y.college_id = ay.college_id AND y.is_active = TRUE
     JOIN semesters sm ON sm.id = ? AND sm.course_id = c.id AND sm.degree_id = d.id AND sm.year_id = y.id AND sm.college_id = ay.college_id AND sm.is_active = TRUE
     WHERE ay.id = ? AND ay.college_id = ? AND ay.is_active = TRUE`,
    [target.course_id, target.degree_id, target.year_id, target.semester_id, target.academic_year_id, college],
  );
  if (!group) throw failure("The selected academic hierarchy is invalid or inactive.");
  const [[section]] = await db.execute(
    `SELECT id FROM students
     WHERE college_id = ? AND academic_year_id = ? AND course_id = ? AND degree_id = ?
       AND course_year_id = ? AND semester_id = ? AND class_name = ? AND section = ? AND status = 'Active'
     LIMIT 1`,
    [college, target.academic_year_id, target.course_id, target.degree_id, target.year_id,
      target.semester_id, target.class_name, target.section],
  );
  if (!section) throw failure("The selected class and section has no active students.");
  return group;
}

async function validateSlots(db, college, target, slots, scheduleId = null) {
  if (!Array.isArray(slots)) throw failure("Timetable slots must be provided as a list.");
  const periods = await getPeriodSet(db, college, target.academic_year_id);
  const periodById = new Map(periods.map((period) => [period.id, period]));
  const subjectCache = new Set();
  const staffCache = new Set();
  const slotKeys = new Set();
  const staffSlots = new Set();
  const roomSlots = new Set();
  const normalized = [];

  for (const raw of slots) {
    const day = cleanText(raw.day, "Day", 12);
    if (!DAYS.includes(day) || !target.working_days.includes(day)) {
      throw failure("Timetable slots must use a selected working day from Monday to Saturday.");
    }
    const periodId = numberId(raw.period_id, "period");
    const period = periodById.get(periodId);
    if (!period) throw failure("Choose an active period from the selected academic session.");
    if (period.is_break) throw failure("Break periods cannot be assigned a subject or free period.");
    const key = `${day}:${periodId}`;
    if (slotKeys.has(key)) throw failure(`Only one entry is allowed for ${day}, ${period.name}.`);
    slotKeys.add(key);

    const entryType = raw.entry_type || "class";
    if (!["class", "free"].includes(entryType)) throw failure("Choose a valid timetable slot type.");
    if (entryType === "free") {
      normalized.push({ day, period_id: periodId, entry_type: "free", subject_id: null, staff_id: null, room_name: null });
      continue;
    }
    const subjectId = numberId(raw.subject_id, "subject");
    const staffId = numberId(raw.staff_id, "staff member");
    const roomName = cleanText(raw.room_name, "Classroom", 80, false) || null;
    if (!subjectCache.has(subjectId)) {
      const [[subject]] = await db.execute(
        `SELECT sub.id FROM semester_subjects ss
         JOIN subjects sub ON sub.id = ss.subject_id
         WHERE ss.college_id = ? AND ss.academic_year_id = ? AND ss.semester_id = ?
           AND ss.subject_id = ? AND sub.college_id = ? AND sub.is_active = TRUE
         LIMIT 1`,
        [college, target.academic_year_id, target.semester_id, subjectId, college],
      );
      if (!subject) throw failure("The selected subject is not assigned to this semester and academic year.");
      subjectCache.add(subjectId);
    }
    if (!staffCache.has(staffId)) {
      const [[staff]] = await db.execute(
        "SELECT id FROM staff WHERE id = ? AND college_id = ? AND is_active = TRUE LIMIT 1",
        [staffId, college],
      );
      if (!staff) throw failure("Choose an active staff member from this college.");
      staffCache.add(staffId);
    }

    const staffKey = `${day}:${periodId}:${staffId}`;
    if (staffSlots.has(staffKey)) throw failure(`A staff member cannot be assigned to two classes on ${day} during ${period.name}.`);
    staffSlots.add(staffKey);
    const roomKey = roomName ? `${day}:${periodId}:${roomName.toLocaleLowerCase()}` : null;
    if (roomKey && roomSlots.has(roomKey)) throw failure(`The classroom ${roomName} is already assigned on ${day} during ${period.name}.`);
    if (roomKey) roomSlots.add(roomKey);

    const [conflicts] = await db.execute(
      `SELECT tt.id
       FROM timetable_slots ts
       JOIN timetable_schedules tt ON tt.id = ts.timetable_id
       WHERE tt.college_id = ? AND tt.academic_year_id = ? AND tt.status IN ('Draft', 'Published')
         AND ts.day = ? AND ts.period_id = ? AND tt.id <> ?
         AND (ts.staff_id = ? OR (? IS NOT NULL AND LOWER(TRIM(ts.room_name)) = LOWER(TRIM(?))))
       LIMIT 1`,
      [college, target.academic_year_id, day, periodId, scheduleId || 0, staffId, roomName, roomName],
    );
    if (conflicts.length) throw failure(`Staff or classroom conflict on ${day} during ${period.name}.`, 409);

    normalized.push({
      day,
      period_id: periodId,
      entry_type: "class",
      subject_id: subjectId,
      staff_id: staffId,
      room_name: roomName,
    });
  }
  return normalized;
}

async function loadSchedule(db, college, id) {
  const [[timetable]] = await db.execute(
    `SELECT ts.*, ay.name AS academic_year_name, c.name AS course_name, d.name AS degree_name,
            y.name AS year_name, sm.name AS semester_name
     FROM timetable_schedules ts
     JOIN academic_years ay ON ay.id = ts.academic_year_id
     JOIN courses c ON c.id = ts.course_id
     JOIN degrees d ON d.id = ts.degree_id
     JOIN course_years y ON y.id = ts.year_id
     JOIN semesters sm ON sm.id = ts.semester_id
     WHERE ts.id = ? AND ts.college_id = ? LIMIT 1`,
    [id, college],
  );
  if (!timetable) return null;
  const [slots] = await db.execute(
    `SELECT ts.id, ts.day, ts.period_id, ts.entry_type, ts.subject_id, ts.staff_id, ts.room_name,
            p.name AS period_name, p.period_number, p.sort_order AS period_order,
            TIME_FORMAT(p.from_time, '%H:%i') AS from_time,
            TIME_FORMAT(p.to_time, '%H:%i') AS to_time, p.is_break,
            sub.name AS subject_name, sub.code AS subject_code,
            CONCAT_WS(' ', st.first_name, st.last_name) AS staff_name
     FROM timetable_slots ts
     JOIN period_timings p ON p.id = ts.period_id
     LEFT JOIN subjects sub ON sub.id = ts.subject_id
     LEFT JOIN staff st ON st.id = ts.staff_id
     WHERE ts.timetable_id = ?
     ORDER BY FIELD(ts.day, 'Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'), p.period_number, p.sort_order`,
    [id],
  );
  const periods = await getPeriodSet(db, college, Number(timetable.academic_year_id), true);
  return {
    timetable: {
      ...timetable,
      id: Number(timetable.id),
      academic_year_id: Number(timetable.academic_year_id),
      course_id: Number(timetable.course_id),
      degree_id: Number(timetable.degree_id),
      year_id: Number(timetable.year_id),
      semester_id: Number(timetable.semester_id),
      working_days: String(timetable.working_days).split(","),
    },
    slots: slots.map((slot) => ({
      ...slot,
      id: Number(slot.id),
      period_id: Number(slot.period_id),
      period_number: Number(slot.period_number),
      period_order: Number(slot.period_order),
      subject_id: slot.subject_id === null ? null : Number(slot.subject_id),
      staff_id: slot.staff_id === null ? null : Number(slot.staff_id),
      is_break: Boolean(slot.is_break),
    })),
    periods,
  };
}

async function listSchedules(db, college, url) {
  const page = integerParam(url.searchParams.get("page"), 1, 1, 100000);
  const search = cleanText(url.searchParams.get("search") || "", "Search", 120, false);
  const status = cleanText(url.searchParams.get("status") || "", "Status", 12, false);
  if (status && !["Draft", "Published"].includes(status)) throw failure("Choose Draft or Published as the status filter.");
  const clauses = ["ts.college_id = ?"];
  const args = [college];
  if (status) {
    clauses.push("ts.status = ?");
    args.push(status);
  }
  if (search) {
    clauses.push("(ay.name LIKE ? OR c.name LIKE ? OR d.name LIKE ? OR y.name LIKE ? OR sm.name LIKE ? OR ts.class_name LIKE ? OR ts.section LIKE ?)");
    args.push(...Array(7).fill(`%${search}%`));
  }
  const where = clauses.join(" AND ");
  const [[count]] = await db.execute(
    `SELECT COUNT(*) AS total FROM timetable_schedules ts
     JOIN academic_years ay ON ay.id = ts.academic_year_id
     JOIN courses c ON c.id = ts.course_id
     JOIN degrees d ON d.id = ts.degree_id
     JOIN course_years y ON y.id = ts.year_id
     JOIN semesters sm ON sm.id = ts.semester_id
     WHERE ${where}`,
    args,
  );
  const [rows] = await db.execute(
    `SELECT ts.id, ts.academic_year_id, ay.name AS academic_year_name,
            c.name AS course_name, d.name AS degree_name, y.name AS year_name,
            sm.name AS semester_name, ts.class_name, ts.section, ts.status,
            ts.working_days, ts.updated_at, COUNT(sl.id) AS slot_count
     FROM timetable_schedules ts
     JOIN academic_years ay ON ay.id = ts.academic_year_id
     JOIN courses c ON c.id = ts.course_id
     JOIN degrees d ON d.id = ts.degree_id
     JOIN course_years y ON y.id = ts.year_id
     JOIN semesters sm ON sm.id = ts.semester_id
     LEFT JOIN timetable_slots sl ON sl.timetable_id = ts.id
     WHERE ${where}
     GROUP BY ts.id, ts.academic_year_id, ay.name, c.name, d.name, y.name, sm.name,
              ts.class_name, ts.section, ts.status, ts.working_days, ts.updated_at
     ORDER BY ts.updated_at DESC, ts.id DESC LIMIT 25 OFFSET ?`,
    [...args, (page - 1) * 25],
  );
  return {
    schedules: rows.map((row) => ({
      ...row,
      id: Number(row.id),
      academic_year_id: Number(row.academic_year_id),
      slot_count: Number(row.slot_count),
    })),
    page,
    page_size: 25,
    total: Number(count.total),
  };
}

async function verifyNoTargetDuplicate(db, college, target, id = null) {
  const [rows] = await db.execute(
    `SELECT id FROM timetable_schedules
     WHERE college_id = ? AND academic_year_id = ? AND course_id = ? AND degree_id = ?
       AND year_id = ? AND semester_id = ? AND class_name = ? AND section = ? AND id <> ?
     LIMIT 1`,
    [college, target.academic_year_id, target.course_id, target.degree_id, target.year_id,
      target.semester_id, target.class_name, target.section, id || 0],
  );
  if (rows.length) throw failure("A timetable already exists for this class and section.", 409);
}

async function insertSlotRows(connection, timetableId, college, academicYearId, slots) {
  for (const slot of slots) {
    await connection.execute(
      `INSERT INTO timetable_slots
       (timetable_id, college_id, academic_year_id, day, period_id, entry_type, subject_id, staff_id, room_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [timetableId, college, academicYearId, slot.day, slot.period_id, slot.entry_type,
        slot.subject_id, slot.staff_id, slot.room_name],
    );
  }
}

function duplicateConflict(error) {
  if (error?.code === "ER_DUP_ENTRY" || error?.errno === 1062) {
    return failure("This timetable slot conflicts with another class, staff member, or classroom.", 409);
  }
  return error;
}

async function saveSchedule(db, req, res, college, createdBy, id, method) {
  const body = await readBody(req);
  const target = targetFromBody(body);
  const slots = await (async () => {
    if (!Array.isArray(body.slots)) throw failure("Timetable slots must be provided as a list.");
    return body.slots;
  })();
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    await validateTarget(connection, college, target);
    let scheduleId = id;
    if (method === "POST") {
      await verifyNoTargetDuplicate(connection, college, target);
      const [result] = await connection.execute(
        `INSERT INTO timetable_schedules
         (college_id, academic_year_id, course_id, degree_id, year_id, semester_id, class_name, section, working_days, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [college, target.academic_year_id, target.course_id, target.degree_id, target.year_id,
          target.semester_id, target.class_name, target.section, target.working_days.join(","), createdBy],
      );
      scheduleId = Number(result.insertId);
    } else {
      const [[existing]] = await connection.execute(
        "SELECT status FROM timetable_schedules WHERE id = ? AND college_id = ? FOR UPDATE",
        [id, college],
      );
      if (!existing) {
        await connection.rollback();
        return json(res, 404, { error: "Timetable not found." });
      }
      if (existing.status !== "Draft") throw failure("Published timetables cannot be edited.");
      await verifyNoTargetDuplicate(connection, college, target, id);
    }
    const normalized = await validateSlots(connection, college, target, slots, scheduleId);
    if (method === "PUT") {
      await connection.execute(
        `UPDATE timetable_schedules
         SET academic_year_id=?, course_id=?, degree_id=?, year_id=?, semester_id=?,
             class_name=?, section=?, working_days=? WHERE id=? AND college_id=?`,
        [target.academic_year_id, target.course_id, target.degree_id, target.year_id, target.semester_id,
          target.class_name, target.section, target.working_days.join(","), scheduleId, college],
      );
      await connection.execute("DELETE FROM timetable_slots WHERE timetable_id = ?", [scheduleId]);
    }
    await insertSlotRows(connection, scheduleId, college, target.academic_year_id, normalized);
    await connection.commit();
    return json(res, method === "POST" ? 201 : 200, { id: scheduleId, status: "Draft" });
  } catch (error) {
    await connection.rollback();
    throw duplicateConflict(error);
  } finally {
    connection.release();
  }
}

async function publishSchedule(db, res, college, id) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[timetable]] = await connection.execute(
      "SELECT * FROM timetable_schedules WHERE id = ? AND college_id = ? FOR UPDATE",
      [id, college],
    );
    if (!timetable) {
      await connection.rollback();
      return json(res, 404, { error: "Timetable not found." });
    }
    if (timetable.status === "Published") throw failure("This timetable is already published.", 409);
    const target = {
      academic_year_id: Number(timetable.academic_year_id),
      course_id: Number(timetable.course_id),
      degree_id: Number(timetable.degree_id),
      year_id: Number(timetable.year_id),
      semester_id: Number(timetable.semester_id),
      class_name: timetable.class_name,
      section: timetable.section,
      working_days: normalizeWorkingDays(timetable.working_days),
    };
    await validateTarget(connection, college, target);
    const [rows] = await connection.execute(
      "SELECT day, period_id, entry_type, subject_id, staff_id, room_name FROM timetable_slots WHERE timetable_id = ?",
      [id],
    );
    if (!rows.some((row) => row.entry_type === "class")) throw failure("Add at least one class before publishing the timetable.");
    const slots = await validateSlots(connection, college, target, rows, id);
    await connection.execute("DELETE FROM timetable_slots WHERE timetable_id = ?", [id]);
    await insertSlotRows(connection, id, college, target.academic_year_id, slots);
    await connection.execute(
      "UPDATE timetable_schedules SET status = 'Published', published_at = CURRENT_TIMESTAMP WHERE id = ? AND college_id = ?",
      [id, college],
    );
    await connection.commit();
    return json(res, 200, { ok: true, status: "Published" });
  } catch (error) {
    await connection.rollback();
    throw duplicateConflict(error);
  } finally {
    connection.release();
  }
}

async function copySchedule(db, req, res, college, createdBy, sourceId) {
  const body = await readBody(req);
  const target = targetFromBody(body);
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[source]] = await connection.execute(
      `SELECT * FROM timetable_schedules WHERE id = ? AND college_id = ?`,
      [sourceId, college],
    );
    if (!source) {
      await connection.rollback();
      return json(res, 404, { error: "Source timetable not found." });
    }
    await validateTarget(connection, college, target);
    await verifyNoTargetDuplicate(connection, college, target);
    const [sourceSlots] = await connection.execute(
      `SELECT ts.day, ts.period_id, ts.entry_type, ts.subject_id, ts.staff_id, ts.room_name,
              p.period_number
       FROM timetable_slots ts JOIN period_timings p ON p.id = ts.period_id
       WHERE ts.timetable_id = ?`,
      [sourceId],
    );
    const targetPeriods = await getPeriodSet(connection, college, target.academic_year_id);
    const periodsByNumber = new Map(targetPeriods.map((period) => [period.period_number, period]));
    const mappedSlots = sourceSlots.map((slot) => {
      const targetPeriod = periodsByNumber.get(Number(slot.period_number));
      if (!targetPeriod) throw failure(`The target academic session has no active period ${slot.period_number}.`);
      return { ...slot, period_id: targetPeriod.id };
    });
    const normalized = await validateSlots(connection, college, target, mappedSlots, null);
    const [result] = await connection.execute(
      `INSERT INTO timetable_schedules
       (college_id, academic_year_id, course_id, degree_id, year_id, semester_id, class_name, section, working_days, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [college, target.academic_year_id, target.course_id, target.degree_id, target.year_id,
        target.semester_id, target.class_name, target.section, target.working_days.join(","), createdBy],
    );
    const newId = Number(result.insertId);
    await insertSlotRows(connection, newId, college, target.academic_year_id, normalized);
    await connection.commit();
    return json(res, 201, { id: newId, status: "Draft" });
  } catch (error) {
    await connection.rollback();
    throw duplicateConflict(error);
  } finally {
    connection.release();
  }
}

async function timetableManagementRoute(db, req, res, parts, method, user) {
  const college = user.college_id;
  const id = parts[2] ? positiveId(parts[2]) : null;
  if (parts[2] && !id) return json(res, 400, { error: "Invalid timetable ID." });
  if (parts.length === 2 && method === "GET") {
    const url = new URL(req.url, "http://localhost");
    return json(res, 200, await listSchedules(db, college, url));
  }
  if (parts.length === 2 && method === "POST") return saveSchedule(db, req, res, college, user.id, null, "POST");
  if (id && parts[3] === "publish" && method === "POST") return publishSchedule(db, res, college, id);
  if (id && parts[3] === "copy" && method === "POST") return copySchedule(db, req, res, college, user.id, id);
  if (id && parts.length === 3 && method === "GET") {
    const result = await loadSchedule(db, college, id);
    return result ? json(res, 200, result) : json(res, 404, { error: "Timetable not found." });
  }
  if (id && parts.length === 3 && method === "PUT") return saveSchedule(db, req, res, college, user.id, id, "PUT");
  if (id && parts.length === 3 && method === "DELETE") {
    const [result] = await db.execute(
      "DELETE FROM timetable_schedules WHERE id = ? AND college_id = ?",
      [id, college],
    );
    return result.affectedRows
      ? json(res, 200, { ok: true })
      : json(res, 404, { error: "Timetable not found." });
  }
  return json(res, 405, { error: "Unsupported timetable operation." });
}

async function publishedSchedule(db, college, target) {
  const [[timetable]] = await db.execute(
    `SELECT * FROM timetable_schedules
     WHERE college_id = ? AND academic_year_id = ? AND course_id = ? AND degree_id = ?
       AND year_id = ? AND semester_id = ? AND class_name = ? AND section = ? AND status = 'Published'
     LIMIT 1`,
    [college, target.academic_year_id, target.course_id, target.degree_id, target.year_id,
      target.semester_id, target.class_name, target.section],
  );
  if (!timetable) return null;
  const loaded = await loadSchedule(db, college, Number(timetable.id));
  return loaded;
}

async function publicViewRoute(db, req, res, parts, method, user, urlOverride = null) {
  if (method !== "GET") return json(res, 405, { error: "Unsupported operation." });
  const url = new URL(urlOverride || req.url, "http://localhost");
  const college = user.college_id;
  if (parts[1] === "published") {
    const target = {
      academic_year_id: numberId(url.searchParams.get("academic_year_id"), "academic year"),
      course_id: numberId(url.searchParams.get("course_id"), "course"),
      degree_id: numberId(url.searchParams.get("degree_id"), "degree"),
      year_id: numberId(url.searchParams.get("year_id"), "year"),
      semester_id: numberId(url.searchParams.get("semester_id"), "semester"),
      class_name: cleanText(url.searchParams.get("class_name") || "", "Class", 80),
      section: cleanText(url.searchParams.get("section") || "", "Section", 80),
    };
    await ensureActiveAcademicYear(db, college, target.academic_year_id);
    const result = await publishedSchedule(db, college, target);
    return json(res, 200, result || {
      timetable: null,
      slots: [],
      periods: await getPeriodSet(db, college, target.academic_year_id),
    });
  }
  if (parts[1] === "staff-view") {
    const staffId = numberId(url.searchParams.get("staff_id"), "staff member");
    const academicYearId = numberId(url.searchParams.get("academic_year_id"), "academic year");
    await ensureActiveAcademicYear(db, college, academicYearId);
    const [[staff]] = await db.execute(
      "SELECT id FROM staff WHERE id = ? AND college_id = ? AND is_active = TRUE LIMIT 1",
      [staffId, college],
    );
    if (!staff) throw failure("Choose an active staff member from this college.");
    const [slots] = await db.execute(
      `SELECT ts.id, ts.day, ts.period_id, ts.entry_type, ts.subject_id, ts.staff_id, ts.room_name,
              p.name AS period_name, p.period_number, p.sort_order AS period_order,
              TIME_FORMAT(p.from_time, '%H:%i') AS from_time, TIME_FORMAT(p.to_time, '%H:%i') AS to_time,
              p.is_break, sub.name AS subject_name, sub.code AS subject_code,
              c.name AS course_name, d.name AS degree_name, y.name AS year_name,
              sm.name AS semester_name, tt.class_name, tt.section,
              CONCAT_WS(' ', st.first_name, st.last_name) AS staff_name
       FROM timetable_slots ts
       JOIN timetable_schedules tt ON tt.id = ts.timetable_id AND tt.status = 'Published'
       JOIN period_timings p ON p.id = ts.period_id
       JOIN courses c ON c.id = tt.course_id
       JOIN degrees d ON d.id = tt.degree_id
       JOIN course_years y ON y.id = tt.year_id
       JOIN semesters sm ON sm.id = tt.semester_id
       LEFT JOIN subjects sub ON sub.id = ts.subject_id
       LEFT JOIN staff st ON st.id = ts.staff_id
       WHERE tt.college_id = ? AND tt.academic_year_id = ? AND ts.staff_id = ?
       ORDER BY FIELD(ts.day, 'Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'), p.period_number, p.sort_order`,
      [college, academicYearId, staffId],
    );
    return json(res, 200, {
      slots: slots.map((slot) => ({ ...slot, id: Number(slot.id), period_id: Number(slot.period_id), is_break: Boolean(slot.is_break) })),
      periods: await getPeriodSet(db, college, academicYearId, true),
    });
  }
  return json(res, 404, { error: "Timetable view not found." });
}

async function ownTimetable(db, req, res, kind, user) {
  const college = user.college_id;
  if (kind === "student") {
    const student = await getStudentForUser(db, req, user);
    if (!student?.academic_year_id || !student.course_id || !student.degree_id ||
        !student.course_year_id || !student.semester_id || !student.class_name || !student.section) {
      return json(res, 404, { error: "Your student profile is not linked to a complete class, section, and academic session." });
    }
    const loaded = await publishedSchedule(db, college, {
      academic_year_id: Number(student.academic_year_id),
      course_id: Number(student.course_id),
      degree_id: Number(student.degree_id),
      year_id: Number(student.course_year_id),
      semester_id: Number(student.semester_id),
      class_name: student.class_name,
      section: student.section,
    });
    return json(res, 200, {
      timetable: loaded?.timetable || null,
      slots: loaded?.slots || [],
      periods: loaded?.periods || await getPeriodSet(db, college, Number(student.academic_year_id), true),
      student,
    });
  }
  const [[staff]] = await db.execute(
    "SELECT id, first_name, last_name FROM staff WHERE college_id = ? AND user_id = ? AND is_active = TRUE LIMIT 1",
    [college, user.id],
  );
  if (!staff) return json(res, 404, { error: "Your active staff profile is not linked to this account." });
  const [[year]] = await db.execute(
    `SELECT id FROM academic_years WHERE college_id = ? AND is_active = TRUE
     ORDER BY is_current DESC, start_date DESC LIMIT 1`,
    [college],
  );
  if (!year) return json(res, 200, { slots: [], periods: [], staff: { id: Number(staff.id) } });
  const url = new URL(req.url, "http://localhost");
  url.searchParams.set("staff_id", staff.id);
  url.searchParams.set("academic_year_id", year.id);
  return publicViewRoute(db, req, res, ["timetable", "staff-view"], "GET", user, url.toString());
}

export async function handleTimetableWorkflowRoutes(db, req, res, parts, method) {
  if (parts[0] !== "timetable") return false;
  const route = parts[1];
  if (route === "my-student" || route === "my-staff") {
    const page = route === "my-student" ? "student-my-time-table" : "staff-my-time-table";
    const user = await requirePage(req, res, db, [page]);
    if (!user) return true;
    if (!user.college_id) return json(res, 403, { error: "Timetables are available only to college accounts." }), true;
    await ownTimetable(db, req, res, route === "my-student" ? "student" : "staff", user);
    return true;
  }
  if (route === "options") {
    const user = await requirePage(req, res, db, [MANAGEMENT_PAGE, "view-time-table", "staff-time-table"]);
    if (!user) return true;
    if (!user.college_id) return json(res, 403, { error: "Timetables are available only to college accounts." }), true;
    const url = new URL(req.url, "http://localhost");
    const rawAcademicYearId = url.searchParams.get("academic_year_id");
    const academicYearId = rawAcademicYearId ? positiveId(rawAcademicYearId) : null;
    if (rawAcademicYearId && !academicYearId) return json(res, 400, { error: "Choose a valid academic year." }), true;
    if (academicYearId) await ensureActiveAcademicYear(db, user.college_id, academicYearId);
    const timetableId = positiveId(url.searchParams.get("timetable_id"));
    if (timetableId && academicYearId) {
      const [[schedule]] = await db.execute(
        "SELECT id FROM timetable_schedules WHERE id = ? AND college_id = ? AND academic_year_id = ? AND status = 'Draft' LIMIT 1",
        [timetableId, user.college_id, academicYearId],
      );
      if (!schedule) return json(res, 404, { error: "Draft timetable not found for this academic year." }), true;
    }
    const options = await timetableOptions(db, user.college_id, academicYearId);
    if (timetableId && academicYearId) options.periods = await getPeriodSet(db, user.college_id, academicYearId, true);
    return json(res, 200, options), true;
  }
  if (route === "period-options") {
    const user = await requirePage(req, res, db, ["period-timings"]);
    if (!user) return true;
    if (!user.college_id) return json(res, 403, { error: "Timetables are available only to college accounts." }), true;
    const [academicYears] = await db.execute(
      `SELECT id, name FROM academic_years
       WHERE college_id = ? AND is_active = TRUE ORDER BY is_current DESC, start_date DESC`,
      [user.college_id],
    );
    return json(res, 200, {
      academic_years: academicYears.map((year) => ({ ...year, id: Number(year.id) })),
    }), true;
  }
  if (route === "published" || route === "staff-view") {
    const page = route === "staff-view" ? ["staff-time-table"] : ["view-time-table"];
    const user = await requirePage(req, res, db, page);
    if (!user) return true;
    if (!user.college_id) return json(res, 403, { error: "Timetables are available only to college accounts." }), true;
    await publicViewRoute(db, req, res, parts, method, user);
    return true;
  }
  if (route === "plans") {
    const user = await requirePage(req, res, db, [MANAGEMENT_PAGE]);
    if (!user) return true;
    if (!user.college_id) return json(res, 403, { error: "Timetables are available only to college accounts." }), true;
    await timetableManagementRoute(db, req, res, parts, method, user);
    return true;
  }
  return false;
}
