import { cleanText, json, positiveId, readBody, requirePage } from "./api.js";

const TYPES = {
  semester: {
    page: "staff-sem-allocation",
    table: "staff_semester_allocations",
    fields: ["academic_year_id", "course_id", "degree_id", "year_id", "semester_id", "class_name", "section"],
  },
  subject: {
    page: "staff-subject-allocation",
    table: "staff_subject_allocations",
    fields: ["academic_year_id", "semester_id", "subject_id", "class_name", "section"],
  },
};

export async function getTeacherScope(db, user) {
  if (!user.college_id || user.role_name === "Administration") return null;
  const [[staff]] = await db.execute(
    "SELECT id FROM staff WHERE college_id = ? AND user_id = ? AND is_active = TRUE LIMIT 1",
    [user.college_id, user.id],
  );
  if (!staff) return { staff_id: null, has_semester: false, has_subject: false };
  const [[counts]] = await db.execute(
    `SELECT
       (SELECT COUNT(*) FROM staff_semester_allocations WHERE college_id = ? AND staff_id = ? AND is_active = TRUE) AS semester_count,
       (SELECT COUNT(*) FROM staff_subject_allocations WHERE college_id = ? AND staff_id = ? AND is_active = TRUE) AS subject_count,
       (SELECT COUNT(*) FROM staff_semester_subject_allocations WHERE college_id = ? AND staff_id = ? AND is_active = TRUE) AS semester_subject_count`,
    [user.college_id, staff.id, user.college_id, staff.id, user.college_id, staff.id],
  );
  return {
    staff_id: Number(staff.id),
    has_semester: Number(counts.semester_count) > 0,
    has_subject: Number(counts.subject_count) + Number(counts.semester_subject_count) > 0,
  };
}

export function teacherGroupCondition(scope, fields, { subjects = true } = {}) {
  if (!scope) return { sql: "", params: [] };
  const checks = [];
  const params = [];
  if (scope.has_semester) {
    checks.push(`EXISTS (
      SELECT 1 FROM staff_semester_allocations sa
      WHERE sa.college_id = ${fields.college} AND sa.staff_id = ?
        AND sa.academic_year_id = ${fields.academicYear}
        AND sa.semester_id = ${fields.semester}
        AND sa.class_name = ${fields.className} AND sa.section = ${fields.section}
        AND sa.is_active = TRUE
    )`);
    params.push(scope.staff_id);
  }
  if (subjects && scope.has_subject) {
    checks.push(`EXISTS (
      SELECT 1 FROM staff_subject_allocations ss
      WHERE ss.college_id = ${fields.college} AND ss.staff_id = ?
        AND ss.academic_year_id = ${fields.academicYear}
        AND ss.semester_id = ${fields.semester}
        AND ss.class_name = ${fields.className} AND ss.section = ${fields.section}
        AND ss.is_active = TRUE
    )`);
    params.push(scope.staff_id);
    checks.push(`EXISTS (
      SELECT 1 FROM staff_semester_subject_allocations ssa
      WHERE ssa.college_id = ${fields.college} AND ssa.staff_id = ?
        AND ssa.academic_year_id = ${fields.academicYear}
        AND ssa.semester_id = ${fields.semester}
        AND ssa.is_active = TRUE
    )`);
    params.push(scope.staff_id);
  }
  return { sql: ` AND (${checks.length ? checks.join(" OR ") : "1 = 0"})`, params };
}

async function validateAllocation(db, user, type, body) {
  const values = {};
  for (const field of TYPES[type].fields) {
    if (field.endsWith("_id")) {
      values[field] = positiveId(body[field]);
      if (!values[field]) throw Object.assign(new Error(`Choose a valid ${field.replace(/_id$/, "").replaceAll("_", " ")}.`), { status: 400 });
    } else {
      values[field] = cleanText(body[field], field === "class_name" ? "Class" : "Section", 80);
    }
  }
  const staffId = positiveId(body.staff_id);
  if (!staffId) throw Object.assign(new Error("Choose a staff member."), { status: 400 });
  const [[staff]] = await db.execute(
    "SELECT id FROM staff WHERE id = ? AND college_id = ? AND is_active = TRUE",
    [staffId, user.college_id],
  );
  if (!staff) throw Object.assign(new Error("Choose an active staff member in this college."), { status: 400 });
  const [[academicYear]] = await db.execute(
    "SELECT id FROM academic_years WHERE id = ? AND college_id = ? AND is_active = TRUE",
    [values.academic_year_id, user.college_id],
  );
  if (!academicYear) throw Object.assign(new Error("Choose an active academic year in this college."), { status: 400 });
  const [[semester]] = await db.execute(
    `SELECT s.id FROM semesters s
     JOIN course_years y ON y.id = s.year_id
     JOIN degrees d ON d.id = s.degree_id
     JOIN courses c ON c.id = s.course_id
     WHERE s.id = ? AND s.college_id = ? AND y.college_id = ?
       AND d.college_id = ? AND c.college_id = ?`,
    [values.semester_id, user.college_id, user.college_id, user.college_id, user.college_id],
  );
  if (!semester) throw Object.assign(new Error("Choose a semester in this college."), { status: 400 });
  if (type === "semester") {
    const [[matches]] = await db.execute(
      `SELECT s.id FROM semesters s
       JOIN course_years y ON y.id = s.year_id
       JOIN degrees d ON d.id = s.degree_id
       JOIN courses c ON c.id = s.course_id
       WHERE s.id = ? AND c.id = ? AND d.id = ? AND y.id = ?
         AND s.college_id = ? AND y.college_id = ? AND d.college_id = ? AND c.college_id = ?`,
      [values.semester_id, values.course_id, values.degree_id, values.year_id,
        user.college_id, user.college_id, user.college_id, user.college_id],
    );
    if (!matches) throw Object.assign(new Error("The selected course, degree, year, and semester do not match."), { status: 400 });
  } else {
    const [[subject]] = await db.execute(
      "SELECT id FROM subjects WHERE id = ? AND college_id = ? AND is_active = TRUE",
      [values.subject_id, user.college_id],
    );
    if (!subject) throw Object.assign(new Error("Choose an active subject in this college."), { status: 400 });
  }
  return { ...values, staff_id: staffId };
}

async function allocationRoute(db, req, res, parts, method) {
  const type = parts[0];
  const config = TYPES[type];
  if (!config) return false;
  const user = await requirePage(req, res, db, [config.page]);
  if (!user) return true;
  if (!user.college_id) return json(res, 403, { error: "Staff allocations are available only to college accounts." }), true;
  const id = parts[1] ? positiveId(parts[1]) : null;
  if (parts[1] && !id) return json(res, 400, { error: "Invalid allocation ID." }), true;
  if (method === "GET" && !id) {
    const [rows] = await db.execute(
      type === "semester"
        ? `SELECT a.id, a.staff_id, st.employee_no, CONCAT_WS(' ', st.first_name, st.last_name) AS staff_name,
                  a.academic_year_id, ay.name AS academic_year, a.course_id, c.name AS course_name,
                  a.degree_id, d.name AS degree_name, a.year_id, y.name AS year_name,
                  a.semester_id, s.name AS semester_name, a.class_name, a.section, a.is_active
           FROM staff_semester_allocations a
           JOIN staff st ON st.id = a.staff_id
           JOIN academic_years ay ON ay.id = a.academic_year_id
           JOIN courses c ON c.id = a.course_id
           JOIN degrees d ON d.id = a.degree_id
           JOIN course_years y ON y.id = a.year_id
           JOIN semesters s ON s.id = a.semester_id
           WHERE a.college_id = ? ORDER BY ay.start_date DESC, c.name, d.name, y.name, s.name, a.class_name, a.section`
        : `SELECT a.id, a.staff_id, st.employee_no, CONCAT_WS(' ', st.first_name, st.last_name) AS staff_name,
                  a.academic_year_id, ay.name AS academic_year, a.semester_id, s.name AS semester_name,
                  a.subject_id, sb.name AS subject_name, a.class_name, a.section, a.is_active
           FROM staff_subject_allocations a
           JOIN staff st ON st.id = a.staff_id
           JOIN academic_years ay ON ay.id = a.academic_year_id
           JOIN semesters s ON s.id = a.semester_id
           JOIN subjects sb ON sb.id = a.subject_id
           WHERE a.college_id = ? ORDER BY ay.start_date DESC, s.name, sb.name, a.class_name, a.section`,
      [user.college_id],
    );
    return json(res, 200, { allocations: rows });
  }
  if (method === "POST") {
    const values = await validateAllocation(db, user, type, await readBody(req));
    const columns = ["college_id", ...Object.keys(values)];
    const params = [user.college_id, ...Object.values(values)];
    const [result] = await db.execute(
      `INSERT INTO ${config.table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
      params,
    );
    return json(res, 201, { id: Number(result.insertId) }), true;
  }
  if (method === "DELETE" && id) {
    const [result] = await db.execute(
      `DELETE FROM ${config.table} WHERE id = ? AND college_id = ?`,
      [id, user.college_id],
    );
    return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: "Allocation not found." }), true;
  }
  return json(res, 405, { error: "Unsupported allocation operation." }), true;
}

export async function handleAllocationRoutes(db, req, res, parts, method) {
  if (parts[0] !== "allocations") return false;
  if (parts[1] === "options" && parts[2] === "classes" && method === "GET") {
    const user = await requirePage(req, res, db, ["staff-sem-allocation", "staff-subject-allocation"]);
    if (!user) return true;
    if (!user.college_id) return json(res, 403, { error: "Staff allocations are available only to college accounts." }), true;
    const url = new URL(req.url, "http://localhost");
    const academicYearId = positiveId(url.searchParams.get("academic_year_id"));
    const semesterId = positiveId(url.searchParams.get("semester_id"));
    if (!academicYearId || !semesterId) return json(res, 200, { classes: [] }), true;
    const [rows] = await db.execute(
      `SELECT DISTINCT class_name, section FROM students
       WHERE college_id = ? AND academic_year_id = ? AND semester_id = ?
         AND class_name <> '' AND section <> '' AND status = 'Active'
       ORDER BY class_name, section`,
      [user.college_id, academicYearId, semesterId],
    );
    return json(res, 200, { classes: rows }), true;
  }
  return allocationRoute(db, req, res, parts.slice(1), method);
}
