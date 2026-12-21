import { cleanText, json, positiveId, readBody, requirePage } from "./api.js";
import { getTeacherScope, teacherGroupCondition } from "./allocations.js";
import { getStudentForUser } from "./portal.js";

const STUDENT_PAGES = {
  entry: "student-attendance-entry",
  view: "student-attendance-view",
  report: "student-attendance-report",
  personal: "student-my-attendance",
};
const STAFF_PAGES = {
  entry: "staff-attendance-entry",
  view: "staff-attendance-view",
  report: "staff-attendance-report",
  personal: "staff-my-attendance",
};
const STAFF_STUDENT_PAGE = "staff-student-attendance";
const STATUS = new Set(["Present", "Absent", "OD"]);

function collegeFor(user, res) {
  if (!user.college_id) {
    json(res, 403, { error: "Attendance is available only to college accounts." });
    return null;
  }
  return Number(user.college_id);
}

function validDate(value, label = "Date") {
  const parsed = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00Z`)
    : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw Object.assign(new Error(`${label} must be a valid date.`), { status: 400 });
  }
  return value;
}

function validMonth(value) {
  const month = value || new Date().toISOString().slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw Object.assign(new Error("Choose a valid month."), { status: 400 });
  }
  return month;
}

function monthBounds(month) {
  const [year, value] = month.split("-").map(Number);
  const end = new Date(Date.UTC(year, value, 0)).getUTCDate();
  return [`${month}-01`, `${month}-${String(end).padStart(2, "0")}`];
}

function dateList(month) {
  const [start, end] = monthBounds(month);
  const total = Number(end.slice(-2));
  return Array.from({ length: total }, (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`);
}

function groupInput(url) {
  const academicYearId = positiveId(url.searchParams.get("academic_year_id"));
  const semesterId = positiveId(url.searchParams.get("semester_id"));
  const rawClass = url.searchParams.get("class_name");
  const rawSection = url.searchParams.get("section");
  const className = rawClass ? cleanText(rawClass, "Class", 80) : null;
  const section = rawSection ? cleanText(rawSection, "Section", 80) : null;
  if (!academicYearId || !semesterId || Boolean(className) !== Boolean(section)) {
    throw Object.assign(new Error("Choose an academic year and semester, and provide both class and section or neither."), { status: 400 });
  }
  return { academicYearId, semesterId, className, section };
}

function groupWhere(group, alias = "s") {
  return {
    sql: `${alias}.academic_year_id = ? AND ${alias}.semester_id = ?${group.className ? ` AND ${alias}.class_name = ? AND ${alias}.section = ?` : ""}`,
    params: group.className ? [group.academicYearId, group.semesterId, group.className, group.section] : [group.academicYearId, group.semesterId],
  };
}

function teacherGroup(scope, alias = "s", allowSubjects = true) {
  return teacherGroupCondition(scope, {
    college: `${alias}.college_id`,
    academicYear: `${alias}.academic_year_id`,
    semester: `${alias}.semester_id`,
    className: `${alias}.class_name`,
    section: `${alias}.section`,
  }, { subjects: allowSubjects });
}

function subjectTeacherGroup(scope, alias = "s") {
  if (!scope?.staff_id || !scope.has_subject) return { sql: " AND 1 = 0", params: [] };
  return {
    sql: ` AND (EXISTS (
      SELECT 1 FROM staff_subject_allocations ss
      WHERE ss.college_id = ${alias}.college_id AND ss.staff_id = ?
        AND ss.academic_year_id = ${alias}.academic_year_id AND ss.semester_id = ${alias}.semester_id
        AND ss.class_name = ${alias}.class_name AND ss.section = ${alias}.section AND ss.is_active = TRUE
    ) OR EXISTS (
      SELECT 1 FROM staff_semester_subject_allocations ssa
      WHERE ssa.college_id = ${alias}.college_id AND ssa.staff_id = ?
        AND ssa.academic_year_id = ${alias}.academic_year_id AND ssa.semester_id = ${alias}.semester_id
        AND ssa.is_active = TRUE
    ))`,
    params: [scope.staff_id, scope.staff_id],
  };
}

async function studentGroups(db, collegeId, user, academicYearId = null, subjectOnly = false) {
  const scope = await getTeacherScope(db, user);
  const teacher = subjectOnly ? subjectTeacherGroup(scope, "s") : teacherGroup(scope, "s");
  const [rows] = await db.execute(
    `SELECT s.academic_year_id, ay.name AS academic_year, ay.start_date, ay.end_date, ay.is_current,
            s.course_id, c.name AS course_name, s.degree_id, d.name AS degree_name,
            s.course_year_id AS year_id, y.name AS year_name, s.semester_id, sm.name AS semester_name,
            s.class_name, s.section,
            COUNT(*) AS student_count
     FROM students s
     JOIN academic_years ay ON ay.id = s.academic_year_id
     JOIN courses c ON c.id = s.course_id
     JOIN degrees d ON d.id = s.degree_id
     JOIN course_years y ON y.id = s.course_year_id
     JOIN semesters sm ON sm.id = s.semester_id
     WHERE s.college_id = ? AND s.status = 'Active' AND s.academic_year_id IS NOT NULL
       AND s.semester_id IS NOT NULL
       ${academicYearId ? "AND s.academic_year_id = ?" : ""}
       ${teacher.sql}
     GROUP BY s.academic_year_id, ay.name, ay.start_date, ay.end_date, s.course_id, c.name,
              ay.is_current, s.degree_id, d.name, s.course_year_id, y.name, s.semester_id,
              sm.name, s.class_name, s.section
     ORDER BY ay.start_date DESC, c.name, d.name, y.name, sm.name`,
    [collegeId, ...(academicYearId ? [academicYearId] : []), ...teacher.params],
  );
  return rows.map((row) => ({
    ...row,
    student_count: Number(row.student_count),
    label: [row.course_name, row.degree_name, row.year_name, row.semester_name].join(" - "),
  }));
}

async function checkedGroup(db, collegeId, user, group, subjectOnly = false) {
  const scope = await getTeacherScope(db, user);
  const teacher = subjectOnly ? subjectTeacherGroup(scope, "s") : teacherGroup(scope, "s");
  const where = groupWhere(group);
  const [[row]] = await db.execute(
    `SELECT s.id FROM students s WHERE s.college_id = ? AND s.status = 'Active'
      AND ${where.sql}${teacher.sql} LIMIT 1`,
    [collegeId, ...where.params, ...teacher.params],
  );
  if (!row) throw Object.assign(new Error("No active students are assigned to that semester, or your role has no allocation for it."), { status: 404 });
  return { scope, teacher };
}

async function academicYearRange(db, collegeId, academicYearId) {
  const [[year]] = await db.execute(
    "SELECT id, start_date, end_date FROM academic_years WHERE id = ? AND college_id = ?",
    [academicYearId, collegeId],
  );
  if (!year) throw Object.assign(new Error("Choose an academic year in this college."), { status: 400 });
  return year;
}

async function studentEntry(db, req, res, collegeId, user, method, subjectOnly = false) {
  const url = new URL(req.url, "http://localhost");
  if (method === "GET" && !url.searchParams.has("date")) {
    const academicYearId = positiveId(url.searchParams.get("academic_year_id"));
    return json(res, 200, { groups: await studentGroups(db, collegeId, user, academicYearId, subjectOnly) });
  }
  const group = groupInput(url);
  const date = validDate(url.searchParams.get("date") || "");
  const year = await academicYearRange(db, collegeId, group.academicYearId);
  if (date < String(year.start_date).slice(0, 10) || date > String(year.end_date).slice(0, 10)) {
    throw Object.assign(new Error("Attendance date must fall within the selected academic year."), { status: 400 });
  }
  const { teacher } = await checkedGroup(db, collegeId, user, group, subjectOnly);
  if (method === "GET") {
    const where = groupWhere(group);
    const [rows] = await db.execute(
      `SELECT s.id, s.student_no, s.name, s.first_name, s.last_name, s.image_data_url,
              COALESCE(a.status, 'Present') AS attendance_status
       FROM students s LEFT JOIN student_attendance a ON a.student_id = s.id
         AND a.college_id = s.college_id AND a.attendance_date = ?
       WHERE s.college_id = ? AND s.status = 'Active' AND ${where.sql}${teacher.sql}
       ORDER BY s.first_name, s.last_name, s.name`,
      [date, collegeId, ...where.params, ...teacher.params],
    );
    return json(res, 200, { students: rows.map((row) => ({ ...row, id: Number(row.id) })) });
  }
  if (method !== "POST") return json(res, 405, { error: "Unsupported attendance operation." });
  const body = await readBody(req);
  if (!Array.isArray(body.attendance) || !body.attendance.length) {
    throw Object.assign(new Error("Select at least one student to save attendance."), { status: 400 });
  }
  const seen = new Set();
  for (const record of body.attendance) {
    const studentId = positiveId(record.student_id);
    if (!studentId || seen.has(studentId) || !STATUS.has(record.status)) {
      throw Object.assign(new Error("Attendance contains an invalid or duplicate student/status."), { status: 400 });
    }
    seen.add(studentId);
  }
  const placeholders = [...seen].map(() => "?").join(", ");
  const [validRows] = await db.execute(
    `SELECT s.id, s.class_name, s.section, s.student_user_id, s.parent_user_id, s.student_no, s.name
     FROM students s WHERE s.college_id = ? AND s.status = 'Active'
      AND ${groupWhere(group).sql}${teacher.sql} AND s.id IN (${placeholders})`,
    [collegeId, ...groupWhere(group).params, ...teacher.params, ...seen],
  );
  if (validRows.length !== seen.size) throw Object.assign(new Error("One or more students are outside the selected semester or your allocation."), { status: 403 });
  const studentById = new Map(validRows.map((row) => [Number(row.id), row]));
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [existing] = await connection.execute(
      `SELECT student_id, status FROM student_attendance
       WHERE college_id = ? AND attendance_date = ? AND student_id IN (${placeholders}) FOR UPDATE`,
      [collegeId, date, ...seen],
    );
    const existingStatus = new Map(existing.map((row) => [Number(row.student_id), row.status]));
    for (const record of body.attendance) {
      const studentId = positiveId(record.student_id);
      const student = studentById.get(studentId);
      await connection.execute(
        `INSERT INTO student_attendance
          (college_id, student_id, academic_year_id, semester_id, class_name, section, attendance_date, status, marked_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE status = VALUES(status), marked_by = VALUES(marked_by),
           academic_year_id = VALUES(academic_year_id), semester_id = VALUES(semester_id),
           class_name = VALUES(class_name), section = VALUES(section)`,
        [collegeId, studentId, group.academicYearId, group.semesterId,
          group.className || student.class_name, group.section || student.section, date, record.status, user.id],
      );
      if (record.status === "Absent" && existingStatus.get(studentId) !== "Absent"
        && (student.parent_user_id || student.student_user_id)) {
        await connection.execute(
          `INSERT IGNORE INTO notifications
             (college_id, recipient_user_id, notification_type, title, message, event_key)
           SELECT ?, u.id, 'student_absent', 'Student absence', ?, CONCAT('absence:', ?, ':', ?)
           FROM users u
           WHERE u.id IN (?, ?) AND u.college_id = ? AND u.is_active = TRUE`,
          [collegeId, `${student.name || student.student_no} was marked absent on ${date}.`,
            studentId, date, student.student_user_id || 0, student.parent_user_id || 0, collegeId],
        );
      }
      if (record.status === "Absent" && existingStatus.get(studentId) !== "Absent") {
        await connection.execute(
          `INSERT IGNORE INTO notifications
             (college_id, recipient_user_id, notification_type, title, message, event_key)
           SELECT ?, u.id, 'student_absent', 'Student marked absent', ?, CONCAT('absence:', ?, ':', ?)
           FROM staff st JOIN users u ON u.id = st.user_id AND u.college_id = st.college_id AND u.is_active = TRUE
           WHERE st.college_id = ? AND st.is_active = TRUE AND (
             EXISTS (
               SELECT 1 FROM staff_semester_allocations sa
               WHERE sa.college_id = st.college_id AND sa.staff_id = st.id
                 AND sa.academic_year_id = ? AND sa.semester_id = ?
                 AND sa.class_name = ? AND sa.section = ? AND sa.is_active = TRUE
             ) OR EXISTS (
               SELECT 1 FROM staff_subject_allocations ss
               WHERE ss.college_id = st.college_id AND ss.staff_id = st.id
                 AND ss.academic_year_id = ? AND ss.semester_id = ?
                 AND ss.class_name = ? AND ss.section = ? AND ss.is_active = TRUE
             ) OR EXISTS (
               SELECT 1 FROM staff_semester_subject_allocations ssa
               WHERE ssa.college_id = st.college_id AND ssa.staff_id = st.id
                 AND ssa.academic_year_id = ? AND ssa.semester_id = ? AND ssa.is_active = TRUE
             )
           )`,
          [collegeId, `${student.name || student.student_no} was marked absent on ${date}.`,
            studentId, date, collegeId,
            group.academicYearId, group.semesterId, student.class_name, student.section,
            group.academicYearId, group.semesterId, student.class_name, student.section,
            group.academicYearId, group.semesterId],
        );
      }
    }
    await connection.commit();
    return json(res, 200, { ok: true, saved: seen.size });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function studentRecords(db, req, res, collegeId, user, report = false) {
  const url = new URL(req.url, "http://localhost");
  const group = groupInput(url);
  const { teacher } = await checkedGroup(db, collegeId, user, group);
  const where = groupWhere(group);
  if (!report) {
    const month = validMonth(url.searchParams.get("month"));
    const [start, end] = monthBounds(month);
    const year = await academicYearRange(db, collegeId, group.academicYearId);
    if (end < String(year.start_date).slice(0, 10) || start > String(year.end_date).slice(0, 10)) {
      throw Object.assign(new Error("Choose a month within the selected academic year."), { status: 400 });
    }
    const reportStart = start < String(year.start_date).slice(0, 10) ? String(year.start_date).slice(0, 10) : start;
    const reportEnd = end > String(year.end_date).slice(0, 10) ? String(year.end_date).slice(0, 10) : end;
    const [rows] = await db.execute(
      `SELECT s.id AS student_id, s.student_no, s.name, s.first_name, s.last_name, a.attendance_date, a.status
       FROM students s
       LEFT JOIN student_attendance a ON a.student_id = s.id AND a.college_id = s.college_id
         AND a.academic_year_id = s.academic_year_id AND a.semester_id = s.semester_id
         AND a.attendance_date BETWEEN ? AND ?
       WHERE s.college_id = ? AND s.status = 'Active' AND ${where.sql}${teacher.sql}
       ORDER BY s.first_name, s.last_name, a.attendance_date`,
      [reportStart, reportEnd, collegeId, ...where.params, ...teacher.params],
    );
    return json(res, 200, { month, records: rows });
  }
  const year = await academicYearRange(db, collegeId, group.academicYearId);
  const [rows] = await db.execute(
    `SELECT s.id AS student_id, s.student_no, s.name, s.first_name, s.last_name,
            DATE_FORMAT(a.attendance_date, '%Y-%m') AS month,
            COUNT(a.id) AS total_days,
            COALESCE(SUM(a.status = 'Present'), 0) AS present,
            COALESCE(SUM(a.status = 'Absent'), 0) AS absent,
            COALESCE(SUM(a.status = 'OD'), 0) AS od
     FROM students s
     LEFT JOIN student_attendance a ON a.student_id = s.id AND a.college_id = s.college_id
       AND a.academic_year_id = ? AND a.semester_id = ? AND a.attendance_date BETWEEN ? AND ?
     WHERE s.college_id = ? AND s.status = 'Active' AND ${where.sql}${teacher.sql}
     GROUP BY s.id, s.student_no, s.name, s.first_name, s.last_name, DATE_FORMAT(a.attendance_date, '%Y-%m')
     ORDER BY s.first_name, s.last_name, month`,
    [group.academicYearId, group.semesterId, String(year.start_date).slice(0, 10), String(year.end_date).slice(0, 10),
      collegeId, ...where.params, ...teacher.params],
  );
  return json(res, 200, { start_date: year.start_date, end_date: year.end_date, rows: rows.map((row) => ({
    ...row, student_id: Number(row.student_id), total_days: Number(row.total_days),
    present: Number(row.present), absent: Number(row.absent), od: Number(row.od),
  })) });
}

function timeValue(value, label, defaultValue = null) {
  const time = value || defaultValue;
  if (time === null) return null;
  if (typeof time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw Object.assign(new Error(`${label} must use HH:MM format.`), { status: 400 });
  }
  return `${time}:00`;
}

async function staffEntry(db, req, res, collegeId, user, method) {
  const url = new URL(req.url, "http://localhost");
  const date = validDate(url.searchParams.get("date") || "");
  const scope = await getTeacherScope(db, user);
  if (method === "GET") {
    const [rows] = await db.execute(
      `SELECT st.id, st.employee_no, st.first_name, st.last_name, st.image_data_url,
              d.name AS department_name, v.name AS designation_name,
              a.status, a.day_type, TIME_FORMAT(a.in_time, '%H:%i') AS in_time,
              TIME_FORMAT(a.out_time, '%H:%i') AS out_time
       FROM staff st
       LEFT JOIN departments d ON d.id = st.department_id
       LEFT JOIN meta_data_values v ON v.id = st.designation_id
       LEFT JOIN staff_attendance a ON a.staff_id = st.id AND a.attendance_date = ?
       WHERE st.college_id = ? AND st.is_active = TRUE ${scope ? "AND st.id = ?" : ""}
       ORDER BY st.first_name, st.last_name`,
      scope ? [date, collegeId, scope.staff_id] : [date, collegeId],
    );
    return json(res, 200, { staff: rows.map((row) => ({
      ...row, id: Number(row.id), status: row.status || "Present", day_type: row.day_type || "Full Day",
      in_time: row.in_time || "09:00", out_time: row.out_time || "16:00",
    })) });
  }
  if (method !== "POST") return json(res, 405, { error: "Unsupported attendance operation." });
  const body = await readBody(req);
  if (!Array.isArray(body.attendance) || !body.attendance.length) throw Object.assign(new Error("Select staff attendance to save."), { status: 400 });
  const items = body.attendance.map((record) => {
    const staffId = positiveId(record.staff_id);
    if (!staffId || !STATUS.has(record.status)) throw Object.assign(new Error("Attendance contains an invalid staff member or status."), { status: 400 });
    const dayType = record.day_type === "Half Day" ? "Half Day" : "Full Day";
    const inTime = record.status === "Present" ? timeValue(record.in_time, "In Time", "09:00") : null;
    const outTime = record.status === "Present" ? timeValue(record.out_time, "Out Time", "16:00") : null;
    if (inTime && outTime && inTime >= outTime) throw Object.assign(new Error("Out Time must be later than In Time."), { status: 400 });
    return { staffId, status: record.status, dayType, inTime, outTime };
  });
  if (new Set(items.map((item) => item.staffId)).size !== items.length) throw Object.assign(new Error("Attendance contains a duplicate staff member."), { status: 400 });
  const ids = items.map((item) => item.staffId);
  const [valid] = await db.execute(
    `SELECT id, employee_no, first_name, last_name FROM staff WHERE college_id = ? AND is_active = TRUE
      AND id IN (${ids.map(() => "?").join(", ")})${scope ? " AND id = ?" : ""}`,
    scope ? [collegeId, ...ids, scope.staff_id] : [collegeId, ...ids],
  );
  if (valid.length !== items.length) throw Object.assign(new Error("One or more staff members are outside your access."), { status: 403 });
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [existing] = await connection.execute(
      `SELECT staff_id, status FROM staff_attendance
       WHERE college_id = ? AND attendance_date = ? AND staff_id IN (${ids.map(() => "?").join(", ")}) FOR UPDATE`,
      [collegeId, date, ...ids],
    );
    const existingStatus = new Map(existing.map((row) => [Number(row.staff_id), row.status]));
    for (const item of items) {
      await connection.execute(
        `INSERT INTO staff_attendance (college_id, staff_id, attendance_date, status, day_type, in_time, out_time, marked_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE status = VALUES(status), day_type = VALUES(day_type),
           in_time = VALUES(in_time), out_time = VALUES(out_time), marked_by = VALUES(marked_by)`,
        [collegeId, item.staffId, date, item.status, item.dayType, item.inTime, item.outTime, user.id],
      );
      if (item.status === "Absent" && existingStatus.get(item.staffId) !== "Absent") {
        const staffMember = valid.find((row) => Number(row.id) === item.staffId);
        const [recipients] = await connection.execute(
          `SELECT DISTINCT u.id
           FROM users u
           LEFT JOIN roles r ON r.id = u.role_id
           LEFT JOIN staff st ON st.user_id = u.id AND st.college_id = u.college_id AND st.is_active = TRUE
           WHERE u.college_id = ? AND u.is_active = TRUE
             AND (r.name = 'Administration' OR st.id IS NOT NULL)`,
          [collegeId],
        );
        const message = `${staffMember.first_name} ${staffMember.last_name} (${staffMember.employee_no}) was marked absent on ${date}.`;
        for (const recipient of recipients) {
          await connection.execute(
            `INSERT INTO notifications (college_id, recipient_user_id, notification_type, title, message)
             VALUES (?, ?, 'staff_absent', 'Staff absence', ?)`,
            [collegeId, recipient.id, message],
          );
        }
      }
    }
    await connection.commit();
    return json(res, 200, { ok: true, saved: items.length });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function staffGroups(db, collegeId, user) {
  const scope = await getTeacherScope(db, user);
  const [rows] = await db.execute(
    `SELECT st.id, st.employee_no, st.first_name, st.last_name, st.image_data_url,
            d.name AS department_name, v.name AS designation_name
     FROM staff st LEFT JOIN departments d ON d.id = st.department_id
     LEFT JOIN meta_data_values v ON v.id = st.designation_id
     WHERE st.college_id = ? AND st.is_active = TRUE${scope ? " AND st.id = ?" : ""}
     ORDER BY st.first_name, st.last_name`,
    scope ? [collegeId, scope.staff_id] : [collegeId],
  );
  return rows.map((row) => ({ ...row, id: Number(row.id) }));
}

async function staffRecords(db, req, res, collegeId, user, report = false) {
  const url = new URL(req.url, "http://localhost");
  const month = validMonth(url.searchParams.get("month"));
  const [start, end] = monthBounds(month);
  const scope = await getTeacherScope(db, user);
  const staffId = positiveId(url.searchParams.get("staff_id"));
  let reportStart = start;
  let reportEnd = end;
  if (url.searchParams.has("staff_id") && !staffId) throw Object.assign(new Error("Choose a staff member."), { status: 400 });
  if (scope && staffId && staffId !== scope.staff_id) throw Object.assign(new Error("You can only view your own attendance."), { status: 403 });
  if (!report) {
    const academicYearId = positiveId(url.searchParams.get("academic_year_id"));
    const year = await academicYearRange(db, collegeId, academicYearId);
    if (end < String(year.start_date).slice(0, 10) || start > String(year.end_date).slice(0, 10)) {
      throw Object.assign(new Error("Choose a month within the selected academic year."), { status: 400 });
    }
    reportStart = start < String(year.start_date).slice(0, 10) ? String(year.start_date).slice(0, 10) : start;
    reportEnd = end > String(year.end_date).slice(0, 10) ? String(year.end_date).slice(0, 10) : end;
    if (staffId) {
      const [[staff]] = await db.execute(
        "SELECT id FROM staff WHERE id = ? AND college_id = ? AND is_active = TRUE",
        [staffId, collegeId],
      );
      if (!staff) throw Object.assign(new Error("Staff member not found."), { status: 404 });
    }
  }
  const whereStaff = staffId ? "AND st.id = ?" : "";
  const scopeStaff = scope ? "AND st.id = ?" : "";
  if (!report) {
    const [rows] = await db.execute(
      `SELECT st.id, st.employee_no, CONCAT_WS(' ', st.first_name, st.last_name) AS staff_name,
              a.attendance_date, a.status, a.day_type,
              TIME_FORMAT(a.in_time, '%H:%i') AS in_time, TIME_FORMAT(a.out_time, '%H:%i') AS out_time,
              (a.status = 'Present' AND a.in_time > '09:00:00') AS is_late,
              (a.status = 'Present' AND a.out_time < '16:00:00') AS is_early
       FROM staff st LEFT JOIN staff_attendance a ON a.staff_id = st.id AND a.college_id = st.college_id
         AND a.attendance_date BETWEEN ? AND ?
       WHERE st.college_id = ? AND st.is_active = TRUE ${whereStaff}${scopeStaff}
       ORDER BY a.attendance_date`,
      [reportStart, reportEnd, collegeId, ...(staffId ? [staffId] : []), ...(scope ? [scope.staff_id] : [])],
    );
    return json(res, 200, { month, records: rows });
  }
  const academicYearId = positiveId(url.searchParams.get("academic_year_id"));
  const year = await academicYearRange(db, collegeId, academicYearId);
  const [rows] = await db.execute(
    `SELECT st.id AS staff_id, st.employee_no, CONCAT_WS(' ', st.first_name, st.last_name) AS staff_name,
            d.name AS department_name, dv.name AS designation_name,
            DATE_FORMAT(a.attendance_date, '%Y-%m') AS month,
            COUNT(a.id) AS total_days,
            COALESCE(SUM(a.status = 'Present'), 0) AS present,
            COALESCE(SUM(a.status = 'Absent'), 0) AS absent,
            COALESCE(SUM(a.status = 'OD'), 0) AS od,
            COALESCE(SUM(a.status = 'Present' AND a.day_type = 'Full Day'), 0) AS full_days,
            COALESCE(SUM(a.status = 'Present' AND a.day_type = 'Half Day'), 0) AS half_days,
            COALESCE(SUM(a.status = 'Present' AND a.in_time > '09:00:00'), 0) AS late_attendance,
            COALESCE(SUM(a.status = 'Present' AND a.out_time < '16:00:00'), 0) AS early_attendance
     FROM staff st
     LEFT JOIN departments d ON d.id = st.department_id
     LEFT JOIN meta_data_values dv ON dv.id = st.designation_id
     LEFT JOIN staff_attendance a ON a.staff_id = st.id AND a.college_id = st.college_id
       AND a.attendance_date BETWEEN ? AND ?
     WHERE st.college_id = ? AND st.is_active = TRUE ${whereStaff}${scopeStaff}
     GROUP BY st.id, st.employee_no, st.first_name, st.last_name, d.name, dv.name,
              DATE_FORMAT(a.attendance_date, '%Y-%m')
     ORDER BY st.first_name, st.last_name, month`,
    [String(year.start_date).slice(0, 10), String(year.end_date).slice(0, 10), collegeId,
      ...(staffId ? [staffId] : []), ...(scope ? [scope.staff_id] : [])],
  );
  const numberFields = ["total_days", "present", "absent", "od", "full_days", "half_days", "late_attendance", "early_attendance"];
  return json(res, 200, { start_date: year.start_date, end_date: year.end_date, rows: rows.map((row) => ({
    ...row, staff_id: Number(row.staff_id), ...Object.fromEntries(numberFields.map((field) => [field, Number(row[field])])),
  })) });
}

async function personalAttendance(db, req, res, user, kind) {
  const page = kind === "student" ? STUDENT_PAGES.personal : STAFF_PAGES.personal;
  const permission = await requirePage(req, res, db, [page]);
  if (!permission) return;
  const collegeId = collegeFor(permission, res);
  if (!collegeId) return;
  const url = new URL(req.url, "http://localhost");
  const month = validMonth(url.searchParams.get("month"));
  const [start, end] = monthBounds(month);
  let entity;
  let records;
  if (kind === "student") {
    entity = await getStudentForUser(db, req, permission);
    const [rows] = await db.execute(
      "SELECT attendance_date, status FROM student_attendance WHERE college_id = ? AND student_id = ? AND attendance_date BETWEEN ? AND ?",
      [collegeId, entity.id, start, end],
    );
    records = new Map(rows.map((row) => [String(row.attendance_date).slice(0, 10), row.status]));
  } else {
    const [[staff]] = await db.execute(
      "SELECT id FROM staff WHERE college_id = ? AND user_id = ? AND is_active = TRUE",
      [collegeId, permission.id],
    );
    if (!staff) throw Object.assign(new Error("Your staff profile is not linked to this account."), { status: 404 });
    entity = staff;
    const [rows] = await db.execute(
      `SELECT attendance_date, status, day_type, TIME_FORMAT(in_time, '%H:%i') AS in_time,
              TIME_FORMAT(out_time, '%H:%i') AS out_time,
              (status = 'Present' AND in_time > '09:00:00') AS is_late,
              (status = 'Present' AND out_time < '16:00:00') AS is_early
       FROM staff_attendance WHERE college_id = ? AND staff_id = ? AND attendance_date BETWEEN ? AND ?`,
      [collegeId, entity.id, start, end],
    );
    records = new Map(rows.map((row) => [String(row.attendance_date).slice(0, 10), row]));
  }
  const [holidays] = await db.execute(
    "SELECT holiday_date, name FROM holidays WHERE college_id = ? AND holiday_date BETWEEN ? AND ? AND is_active = TRUE",
    [collegeId, start, end],
  );
  const holidayMap = new Map(holidays.map((row) => [String(row.holiday_date).slice(0, 10), row.name]));
  const days = dateList(month).map((date) => {
    const record = records.get(date);
    if (kind === "student") {
      return { date, attendance: record || (holidayMap.has(date) ? "Holiday" : "-"), description: record ? "" : holidayMap.get(date) || "" };
    }
    if (!record) return { date, attendance: holidayMap.has(date) ? "Holiday" : "-", remarks: holidayMap.get(date) || "" };
    const remarks = record.status === "Absent" ? ["Leave"]
      : record.status === "OD" ? ["OD"]
        : [record.day_type || "Full Day", ...(record.is_late ? ["Late Attendance"] : []), ...(record.is_early ? ["Early Attendance"] : [])];
    return { date, attendance: record.status, remarks: remarks.join(", "), in_time: record.in_time, out_time: record.out_time };
  });
  return json(res, 200, { month, days, student: kind === "student" ? entity : undefined });
}

export async function handleAttendanceRoutes(db, req, res, parts, method) {
  const resource = parts[0];
  if (resource !== "student-groups" && resource !== "student-entry" && resource !== "student-records"
    && resource !== "student-report" && resource !== "staff-entry" && resource !== "staff-records"
    && resource !== "staff-report" && resource !== "staff-groups" && resource !== "my-student" && resource !== "my-staff"
    && resource !== "staff-student-groups" && resource !== "staff-student-entry") return false;
  if (resource === "my-student" || resource === "my-staff") {
    const user = await requirePage(req, res, db, [resource === "my-student" ? STUDENT_PAGES.personal : STAFF_PAGES.personal]);
    if (!user) return true;
    await personalAttendance(db, req, res, user, resource === "my-student" ? "student" : "staff");
    return true;
  }
  const staffStudent = resource.startsWith("staff-student-");
  const kind = resource.startsWith("student") || staffStudent ? "student" : "staff";
  const requestedView = new URL(req.url, "http://localhost").searchParams.get("view");
  const view = resource.endsWith("groups") ? requestedView === "report" ? "report" : requestedView === "view" ? "view" : "entry"
    : resource.endsWith("entry") ? "entry"
      : resource.endsWith("report") ? "report" : "view";
  const page = staffStudent ? STAFF_STUDENT_PAGE : (kind === "student" ? STUDENT_PAGES : STAFF_PAGES)[view];
  const pagePermissions = view === "report"
    ? [page, kind === "student" ? "student-attendance-monthly-view" : "staff-attendance-monthly-view"]
    : [page];
  const user = await requirePage(req, res, db, pagePermissions);
  if (!user) return true;
  const collegeId = collegeFor(user, res);
  if (!collegeId) return true;
  if (resource.startsWith("student") || staffStudent) {
    if (resource === "student-groups") {
      const academicYearId = positiveId(new URL(req.url, "http://localhost").searchParams.get("academic_year_id"));
      return json(res, 200, { groups: await studentGroups(db, collegeId, user, academicYearId) }), true;
    }
    if (resource === "student-entry") {
      await studentEntry(db, req, res, collegeId, user, method);
      return true;
    }
    if (staffStudent) {
      if (resource === "staff-student-groups") {
        const academicYearId = positiveId(new URL(req.url, "http://localhost").searchParams.get("academic_year_id"));
        return json(res, 200, { groups: await studentGroups(db, collegeId, user, academicYearId) }), true;
      }
      await studentEntry(db, req, res, collegeId, user, method);
      return true;
    }
    await studentRecords(db, req, res, collegeId, user, resource === "student-report");
    return true;
  }
  if (resource === "staff-entry") {
    await staffEntry(db, req, res, collegeId, user, method);
    return true;
  }
  if (resource === "staff-groups") return json(res, 200, { staff: await staffGroups(db, collegeId, user) }), true;
  await staffRecords(db, req, res, collegeId, user, resource === "staff-report");
  return true;
}
