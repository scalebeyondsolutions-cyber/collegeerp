import { cleanText, json, positiveId, readBody, requirePage } from "./api.js";
import { getTeacherScope, teacherGroupCondition } from "./allocations.js";
import { getStudentForUser } from "./portal.js";

function collegeFor(user, res) {
  if (!user.college_id) {
    json(res, 403, { error: "Exams are available only to college accounts." });
    return null;
  }
  return Number(user.college_id);
}

function groupScope(scope, alias = "e") {
  if (!scope) return { sql: "", params: [] };
  const checks = [];
  const params = [];
  if (scope.has_semester) {
    checks.push(`EXISTS (
      SELECT 1 FROM staff_semester_allocations sa
      WHERE sa.college_id = ${alias}.college_id AND sa.staff_id = ?
        AND sa.academic_year_id = ${alias}.academic_year_id
        AND sa.semester_id = ${alias}.semester_id AND sa.is_active = TRUE
    )`);
    params.push(scope.staff_id);
  }
  if (scope.has_subject) {
    checks.push(`EXISTS (
      SELECT 1 FROM exam_schedules assigned_schedule
      WHERE assigned_schedule.exam_id = ${alias}.id AND (
        EXISTS (
          SELECT 1 FROM staff_subject_allocations ss
          JOIN students allocated_student ON allocated_student.college_id = ss.college_id
            AND allocated_student.academic_year_id = ss.academic_year_id
            AND allocated_student.course_id = ss.course_id AND allocated_student.degree_id = ss.degree_id
            AND allocated_student.course_year_id = ss.year_id AND allocated_student.semester_id = ss.semester_id
            AND allocated_student.class_name = ss.class_name AND allocated_student.section = ss.section
          WHERE ss.college_id = ${alias}.college_id AND ss.staff_id = ?
            AND ss.academic_year_id = ${alias}.academic_year_id
            AND ss.semester_id = ${alias}.semester_id
            AND ss.subject_id = assigned_schedule.subject_id AND ss.is_active = TRUE
            AND allocated_student.status = 'Active'
        )
        OR EXISTS (
          SELECT 1 FROM staff_semester_subject_allocations ssa
          WHERE ssa.college_id = ${alias}.college_id AND ssa.staff_id = ?
            AND ssa.academic_year_id = ${alias}.academic_year_id
            AND ssa.semester_id = ${alias}.semester_id
            AND ssa.subject_id = assigned_schedule.subject_id AND ssa.is_active = TRUE
        )
      )
    )`);
    params.push(scope.staff_id, scope.staff_id);
  }
  return { sql: ` AND (${checks.length ? checks.join(" OR ") : "1 = 0"})`, params };
}

function studentGroupScope(scope, alias = "s") {
  return teacherGroupCondition(scope, {
    college: `${alias}.college_id`,
    academicYear: `${alias}.academic_year_id`,
    semester: `${alias}.semester_id`,
    className: `${alias}.class_name`,
    section: `${alias}.section`,
  });
}

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

async function allocatedSections(db, collegeId, scope, group, sections = []) {
  const teacher = studentGroupScope(scope, "s");
  const sectionFilter = sections.length && !sections.includes("*")
    ? `AND s.section IN (${sections.map(() => "?").join(", ")})` : "";
  const classFilter = group.class_name === "*" ? "" : "AND s.class_name = ?";
  const [rows] = await db.execute(
    `SELECT DISTINCT s.section FROM students s
     WHERE s.college_id = ? AND s.academic_year_id = ? AND s.course_id = ?
       AND s.degree_id = ? AND s.course_year_id = ? AND s.semester_id = ?
       ${classFilter} AND s.status = 'Active' ${sectionFilter}${teacher.sql}
     ORDER BY s.section`,
    [collegeId, group.academic_year_id, group.course_id, group.degree_id,
      group.year_id, group.semester_id, ...(group.class_name === "*" ? [] : [group.class_name]),
      ...(sectionFilter ? sections : []), ...teacher.params],
  );
  return rows.map((row) => row.section);
}

function scheduleScope(scope, examAlias = "e", scheduleAlias = "sc", sectionAlias = "ss") {
  if (!scope) return { sql: "", params: [] };
  if (!scope.has_subject) return { sql: " AND 1 = 0", params: [] };
  return {
    sql: ` AND (
      EXISTS (
        SELECT 1 FROM staff_subject_allocations assigned_subject
        JOIN students allocated_student ON allocated_student.college_id = assigned_subject.college_id
          AND allocated_student.academic_year_id = assigned_subject.academic_year_id
          AND allocated_student.course_id = assigned_subject.course_id
          AND allocated_student.degree_id = assigned_subject.degree_id
          AND allocated_student.course_year_id = assigned_subject.year_id
          AND allocated_student.semester_id = assigned_subject.semester_id
          AND allocated_student.class_name = assigned_subject.class_name
          AND allocated_student.section = assigned_subject.section
        WHERE assigned_subject.college_id = ${examAlias}.college_id
          AND assigned_subject.staff_id = ?
          AND assigned_subject.academic_year_id = ${examAlias}.academic_year_id
          AND assigned_subject.semester_id = ${examAlias}.semester_id
          AND assigned_subject.subject_id = ${scheduleAlias}.subject_id
          AND assigned_subject.is_active = TRUE
          AND allocated_student.status = 'Active'
          AND (${examAlias}.class_name = '*' OR allocated_student.class_name = ${examAlias}.class_name)
      )
      OR EXISTS (
        SELECT 1 FROM staff_semester_subject_allocations assigned_semester_subject
        WHERE assigned_semester_subject.college_id = ${examAlias}.college_id
          AND assigned_semester_subject.staff_id = ?
          AND assigned_semester_subject.academic_year_id = ${examAlias}.academic_year_id
          AND assigned_semester_subject.semester_id = ${examAlias}.semester_id
          AND assigned_semester_subject.subject_id = ${scheduleAlias}.subject_id
          AND assigned_semester_subject.is_active = TRUE
      )
    )`,
    params: [scope.staff_id, scope.staff_id],
  };
}

async function examAccess(db, collegeId, examId, user, scope = null) {
  const filtered = groupScope(scope, "e");
  const [[exam]] = await db.execute(
    `SELECT e.* FROM exams e WHERE e.id = ? AND e.college_id = ?${filtered.sql} LIMIT 1`,
    [examId, collegeId, ...filtered.params],
  );
  if (!exam) throw Object.assign(new Error("Exam not found or outside your allocation."), { status: 404 });
  return exam;
}

async function validateGroup(db, collegeId, user, body, scope) {
  const academicYearId = positiveId(body.academic_year_id);
  const courseId = positiveId(body.course_id);
  const degreeId = positiveId(body.degree_id);
  const yearId = positiveId(body.year_id);
  const semesterId = positiveId(body.semester_id);
  if (!academicYearId || !courseId || !degreeId || !yearId || !semesterId) {
    throw Object.assign(new Error("Choose an academic year, course, degree, year, and semester."), { status: 400 });
  }
  const [[group]] = await db.execute(
    `SELECT s.id FROM semesters s
     JOIN course_years y ON y.id = s.year_id
     JOIN degrees d ON d.id = s.degree_id
     JOIN courses c ON c.id = s.course_id
     JOIN academic_years ay ON ay.id = ?
     WHERE s.id = ? AND s.course_id = ? AND s.degree_id = ? AND s.year_id = ?
       AND s.is_active = TRUE AND y.is_active = TRUE AND d.is_active = TRUE AND c.is_active = TRUE
       AND s.college_id = ? AND y.college_id = ? AND d.college_id = ? AND c.college_id = ?
       AND ay.college_id = ? AND ay.is_active = TRUE LIMIT 1`,
    [academicYearId, semesterId, courseId, degreeId, yearId,
      collegeId, collegeId, collegeId, collegeId, collegeId],
  );
  if (!group) throw Object.assign(new Error("The selected academic details do not match or are outside this college."), { status: 400 });
  if (scope) {
    const teacher = studentGroupScope(scope, "s");
    const [[allocatedStudent]] = await db.execute(
      `SELECT s.id FROM students s
       WHERE s.college_id = ? AND s.academic_year_id = ? AND s.semester_id = ?
         AND s.course_id = ? AND s.degree_id = ? AND s.course_year_id = ?
         AND s.status = 'Active'${teacher.sql} LIMIT 1`,
      [collegeId, academicYearId, semesterId, courseId, degreeId, yearId, ...teacher.params],
    );
    if (!allocatedStudent) throw Object.assign(new Error("This academic group is outside your staff allocation."), { status: 403 });
  }
  return {
    academicYearId, courseId, degreeId, yearId, semesterId, className: "*",
  };
}

async function examGroups(db, collegeId, user) {
  const scope = await getTeacherScope(db, user);
  const allocationFilter = scope
    ? `AND (
         EXISTS (SELECT 1 FROM staff_semester_allocations sa
           WHERE sa.college_id = ay.college_id AND sa.staff_id = ? AND sa.academic_year_id = ay.id
             AND sa.semester_id = sm.id AND sa.is_active = TRUE)
         OR EXISTS (SELECT 1 FROM staff_semester_subject_allocations ssa
           WHERE ssa.college_id = ay.college_id AND ssa.staff_id = ? AND ssa.academic_year_id = ay.id
             AND ssa.semester_id = sm.id AND ssa.is_active = TRUE)
         OR EXISTS (SELECT 1 FROM staff_subject_allocations ss
           JOIN students allocated_student ON allocated_student.college_id = ss.college_id
             AND allocated_student.academic_year_id = ss.academic_year_id
             AND allocated_student.course_id = ss.course_id AND allocated_student.degree_id = ss.degree_id
             AND allocated_student.course_year_id = ss.year_id AND allocated_student.semester_id = ss.semester_id
             AND allocated_student.class_name = ss.class_name AND allocated_student.section = ss.section
           WHERE ss.college_id = ay.college_id AND ss.staff_id = ? AND ss.academic_year_id = ay.id
             AND ss.semester_id = sm.id AND ss.is_active = TRUE AND allocated_student.status = 'Active')
       )`
    : "";
  const [rows] = await db.execute(
    `SELECT ay.id AS academic_year_id, ay.name AS academic_year, ay.start_date, ay.end_date,
            c.id AS course_id, c.name AS course_name, dep.name AS course_department_name, d.id AS degree_id, d.name AS degree_name,
            y.id AS year_id, y.name AS year_name, sm.id AS semester_id, sm.name AS semester_name
     FROM academic_years ay
     JOIN semesters sm ON sm.college_id = ay.college_id AND sm.is_active = TRUE
     JOIN courses c ON c.id = sm.course_id AND c.college_id = ay.college_id AND c.is_active = TRUE
     LEFT JOIN departments dep ON dep.id = c.department_id
     JOIN degrees d ON d.id = sm.degree_id AND d.course_id = c.id AND d.college_id = ay.college_id AND d.is_active = TRUE
     JOIN course_years y ON y.id = sm.year_id AND y.course_id = c.id AND y.degree_id = d.id
       AND y.college_id = ay.college_id AND y.is_active = TRUE
     WHERE ay.college_id = ? AND ay.is_active = TRUE ${allocationFilter}
     ORDER BY ay.start_date DESC, c.name, d.name, y.name, sm.name`,
    [collegeId, ...(scope ? [scope.staff_id, scope.staff_id, scope.staff_id] : [])],
  );
  return rows;
}

async function subjectsForGroup(db, collegeId, scope, exam) {
  const semesterSubjectFilter = ` AND (
       NOT EXISTS (SELECT 1 FROM semester_subjects current_subjects
         WHERE current_subjects.college_id = sb.college_id
           AND current_subjects.academic_year_id = ? AND current_subjects.semester_id = ?)
       OR EXISTS (SELECT 1 FROM semester_subjects current_subjects
         WHERE current_subjects.college_id = sb.college_id
           AND current_subjects.academic_year_id = ? AND current_subjects.semester_id = ?
           AND current_subjects.subject_id = sb.id))`;
  const staffFilter = scope
    ? ` AND (EXISTS (SELECT 1 FROM staff_subject_allocations ss
          JOIN students allocated_student ON allocated_student.college_id = ss.college_id
            AND allocated_student.academic_year_id = ss.academic_year_id
            AND allocated_student.course_id = ss.course_id AND allocated_student.degree_id = ss.degree_id
            AND allocated_student.course_year_id = ss.year_id AND allocated_student.semester_id = ss.semester_id
            AND allocated_student.class_name = ss.class_name AND allocated_student.section = ss.section
          WHERE ss.college_id = sb.college_id AND ss.staff_id = ?
            AND ss.academic_year_id = ? AND ss.semester_id = ?
            AND ss.subject_id = sb.id AND ss.is_active = TRUE AND allocated_student.status = 'Active')
       OR EXISTS (SELECT 1 FROM staff_semester_subject_allocations ssa
          WHERE ssa.college_id = sb.college_id AND ssa.staff_id = ?
            AND ssa.academic_year_id = ? AND ssa.semester_id = ?
            AND ssa.subject_id = sb.id AND ssa.is_active = TRUE))`
    : "";
  const params = [
    collegeId, exam.academic_year_id, exam.semester_id, exam.academic_year_id, exam.semester_id,
    ...(staffFilter ? [scope.staff_id, exam.academic_year_id, exam.semester_id,
      scope.staff_id, exam.academic_year_id, exam.semester_id] : []),
  ];
  const [rows] = await db.execute(
    `SELECT DISTINCT sb.id, sb.code, sb.name FROM subjects sb
     WHERE sb.college_id = ? AND sb.is_active = TRUE${semesterSubjectFilter}${staffFilter}
     ORDER BY sb.name`,
    params,
  );
  return rows;
}

async function gradeRoutes(db, req, res, parts, method, user, collegeId) {
  const systemId = parts[1] ? positiveId(parts[1]) : null;
  const gradeId = parts[3] ? positiveId(parts[3]) : null;
  if (parts[1] && !systemId) return json(res, 400, { error: "Invalid grading system ID." });
  if (parts[3] && !gradeId) return json(res, 400, { error: "Invalid grade ID." });
  if (!systemId && method === "GET") {
    const [rows] = await db.execute(
      `SELECT gs.id, gs.name, gs.is_active, COUNT(g.id) AS grade_count
       FROM grading_systems gs LEFT JOIN grades g ON g.grading_system_id = gs.id
       WHERE gs.college_id = ? GROUP BY gs.id, gs.name, gs.is_active ORDER BY gs.name`,
      [collegeId],
    );
    return json(res, 200, { grading_systems: rows });
  }
  if (!systemId && method === "POST") {
    const body = await readBody(req);
    const name = cleanText(body.name, "Grading system", 120);
    const [result] = await db.execute(
      "INSERT INTO grading_systems (college_id, name, is_active) VALUES (?, ?, ?)",
      [collegeId, name, body.is_active === false ? 0 : 1],
    );
    return json(res, 201, { id: Number(result.insertId) });
  }
  const [[system]] = await db.execute(
    "SELECT id, name, is_active FROM grading_systems WHERE id = ? AND college_id = ?",
    [systemId, collegeId],
  );
  if (!system) return json(res, 404, { error: "Grading system not found." });
  if (parts[2] !== "grades" && method === "PUT") {
    const body = await readBody(req);
    await db.execute("UPDATE grading_systems SET name = ?, is_active = ? WHERE id = ? AND college_id = ?", [
      cleanText(body.name, "Grading system", 120), body.is_active === false ? 0 : 1, systemId, collegeId,
    ]);
    return json(res, 200, { ok: true });
  }
  if (parts[2] !== "grades" && method === "DELETE") {
    const [deleted] = await db.execute("DELETE FROM grading_systems WHERE id = ? AND college_id = ?", [systemId, collegeId]);
    return json(res, deleted.affectedRows ? 200 : 404, deleted.affectedRows ? { ok: true } : { error: "Grading system not found." });
  }
  if (parts[2] !== "grades") return json(res, 404, { error: "Grade endpoint not found." });
  if (!gradeId && method === "GET") {
    const [rows] = await db.execute(
      "SELECT id, name, from_mark, to_mark, grade_point, description, result, is_active FROM grades WHERE grading_system_id = ? ORDER BY from_mark DESC, name",
      [systemId],
    );
    return json(res, 200, { grading_system: system, grades: rows });
  }
  if (method === "POST" || (method === "PUT" && gradeId)) {
    const body = await readBody(req);
    const name = cleanText(body.name, "Grade name", 40);
    const from = Number(body.from_mark);
    const to = Number(body.to_mark);
    const gradePoint = Number(body.grade_point);
    const description = cleanText(body.description || "", "Description", 255, false);
    const result = body.result === "Fail" ? "Fail" : body.result === "Pass" ? "Pass" : "";
    if (!Number.isFinite(from) || !Number.isFinite(to) || from < 0 || to > 100 || from > to
      || !Number.isFinite(gradePoint) || gradePoint < 0 || gradePoint > 10 || !result) {
      throw Object.assign(new Error("Enter a valid mark range, a grade point from 0 to 10, and choose Pass or Fail."), { status: 400 });
    }
    const [[overlap]] = await db.execute(
      `SELECT id FROM grades
       WHERE grading_system_id = ? AND from_mark <= ? AND to_mark >= ?${gradeId ? " AND id <> ?" : ""}
       LIMIT 1`,
      [systemId, to, from, ...(gradeId ? [gradeId] : [])],
    );
    if (overlap) throw Object.assign(new Error("Grade ranges in a grading system cannot overlap."), { status: 409 });
    if (method === "POST") {
      const [created] = await db.execute(
        "INSERT INTO grades (grading_system_id, name, from_mark, to_mark, grade_point, description, result, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [systemId, name, from, to, gradePoint, description, result, body.is_active === false ? 0 : 1],
      );
      return json(res, 201, { id: Number(created.insertId) });
    }
    const [updated] = await db.execute(
      `UPDATE grades SET name = ?, from_mark = ?, to_mark = ?, grade_point = ?, description = ?, result = ?, is_active = ?
       WHERE id = ? AND grading_system_id = ?`,
      [name, from, to, gradePoint, description, result, body.is_active === false ? 0 : 1, gradeId, systemId],
    );
    return json(res, updated.affectedRows ? 200 : 404, updated.affectedRows ? { ok: true } : { error: "Grade not found." });
  }
  if (method === "DELETE" && gradeId) {
    const [deleted] = await db.execute("DELETE FROM grades WHERE id = ? AND grading_system_id = ?", [gradeId, systemId]);
    return json(res, deleted.affectedRows ? 200 : 404, deleted.affectedRows ? { ok: true } : { error: "Grade not found." });
  }
  return json(res, 405, { error: "Unsupported grading operation." });
}

async function examCollection(db, req, res, method, user, collegeId, examId = null) {
  const url = new URL(req.url, "http://localhost");
  if (method === "GET" && url.searchParams.get("options") === "1") {
    const groups = await examGroups(db, collegeId, user);
    return json(res, 200, { groups });
  }
  if (method === "GET") {
    const scope = await getTeacherScope(db, user);
    const filter = groupScope(scope, "e");
    const [rows] = await db.execute(
      `SELECT e.id, e.name, e.exam_type, e.start_date, e.end_date, e.class_name, e.is_published, e.academic_year_id, ay.name AS academic_year,
              e.course_id, c.name AS course_name, e.degree_id, d.name AS degree_name,
              e.year_id, y.name AS year_name, e.semester_id, sm.name AS semester_name,
              GROUP_CONCAT(DISTINCT es.section ORDER BY es.section SEPARATOR ',') AS sections,
              COUNT(DISTINCT sc.id) AS schedule_count
       FROM exams e JOIN academic_years ay ON ay.id = e.academic_year_id
       JOIN courses c ON c.id = e.course_id JOIN degrees d ON d.id = e.degree_id
       JOIN course_years y ON y.id = e.year_id JOIN semesters sm ON sm.id = e.semester_id
       LEFT JOIN exam_sections es ON es.exam_id = e.id
       LEFT JOIN exam_schedules sc ON sc.exam_id = e.id
       WHERE e.college_id = ?${filter.sql}
       GROUP BY e.id, e.name, e.exam_type, e.start_date, e.end_date, e.class_name, e.is_published, e.academic_year_id, ay.name,
                e.course_id, c.name, e.degree_id, d.name, e.year_id, y.name, e.semester_id, sm.name
       ORDER BY ay.start_date DESC, e.name`,
      [collegeId, ...filter.params],
    );
    return json(res, 200, { exams: rows.map((row) => {
      const sections = row.sections ? row.sections.split(",") : [];
      return {
        ...row,
        id: Number(row.id),
        is_published: Boolean(row.is_published),
        schedule_count: Number(row.schedule_count),
        sections: sections.length ? sections : ["*"],
      };
    }) });
  }
  if (method === "DELETE" && examId) {
    const scope = await getTeacherScope(db, user);
    const exam = await examAccess(db, collegeId, examId, user, scope);
    if (exam.is_published) throw Object.assign(new Error("Published exams cannot be deleted."), { status: 409 });
    await db.execute("DELETE FROM exams WHERE id = ? AND college_id = ?", [examId, collegeId]);
    return json(res, 200, { ok: true });
  }
  if (method === "PUT" && examId) {
    const scope = await getTeacherScope(db, user);
    const exam = await examAccess(db, collegeId, examId, user, scope);
    if (exam.is_published) throw Object.assign(new Error("Published exams cannot be edited."), { status: 409 });
    const [[schedule]] = await db.execute("SELECT id FROM exam_schedules WHERE exam_id = ? LIMIT 1", [examId]);
    if (schedule) throw Object.assign(new Error("An exam cannot be edited after schedules have been added."), { status: 409 });
    const body = await readBody(req);
    const group = await validateGroup(db, collegeId, user, body, scope);
    const name = cleanText(body.name, "Exam name", 120);
    const examType = cleanText(body.exam_type, "Exam type", 80);
    const startDate = body.start_date;
    const endDate = body.end_date;
    if (!validDate(startDate) || !validDate(endDate) || startDate > endDate) {
      throw Object.assign(new Error("Enter valid exam start and end dates."), { status: 400 });
    }
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute(
        `UPDATE exams SET academic_year_id = ?, course_id = ?, degree_id = ?, year_id = ?,
         semester_id = ?, class_name = ?, name = ?, exam_type = ?, start_date = ?, end_date = ?
         WHERE id = ? AND college_id = ?`,
        [group.academicYearId, group.courseId, group.degreeId, group.yearId,
          group.semesterId, group.className, name, examType, startDate, endDate, examId, collegeId],
      );
      await connection.execute("DELETE FROM exam_sections WHERE exam_id = ?", [examId]);
      await connection.execute("INSERT INTO exam_sections (exam_id, section) VALUES (?, '*')", [examId]);
      await connection.commit();
      return json(res, 200, { ok: true });
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }
  if (method !== "POST") return json(res, 405, { error: "Unsupported exam operation." });
  const body = await readBody(req);
  const scope = await getTeacherScope(db, user);
  const group = await validateGroup(db, collegeId, user, body, scope);
  const name = cleanText(body.name, "Exam name", 120);
  const examType = cleanText(body.exam_type, "Exam type", 80);
  const startDate = body.start_date;
  const endDate = body.end_date;
  if (!validDate(startDate) || !validDate(endDate) || startDate > endDate) {
    throw Object.assign(new Error("Enter valid exam start and end dates."), { status: 400 });
  }
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [created] = await connection.execute(
      `INSERT INTO exams (college_id, academic_year_id, course_id, degree_id, year_id, semester_id,
         class_name, name, exam_type, start_date, end_date, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [collegeId, group.academicYearId, group.courseId, group.degreeId, group.yearId,
        group.semesterId, group.className, name, examType, startDate, endDate, user.id],
    );
    await connection.execute("INSERT INTO exam_sections (exam_id, section) VALUES (?, '*')", [created.insertId]);
    await connection.commit();
    return json(res, 201, { id: Number(created.insertId) });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function scheduleRoute(db, req, res, examId, scheduleId, method, user, collegeId) {
  const scope = await getTeacherScope(db, user);
  const exam = await examAccess(db, collegeId, examId, user, scope);
  const url = new URL(req.url, "http://localhost");
  if (method === "GET") {
    const scheduleFilter = scheduleScope(scope, "e", "sc", "es");
    const [rows] = await db.execute(
      `SELECT sc.id, sc.subject_id, sb.code AS subject_code, sb.name AS subject_name,
              sc.exam_date, sc.session, TIME_FORMAT(sc.from_time, '%H:%i') AS from_time,
              TIME_FORMAT(sc.to_time, '%H:%i') AS to_time, sc.is_grade, sc.is_mark,
              sc.grading_system_id, gs.name AS grading_system, sc.total_marks, sc.pass_mark,
              GROUP_CONCAT(DISTINCT es.section ORDER BY es.section SEPARATOR ',') AS sections
       FROM exam_schedules sc JOIN subjects sb ON sb.id = sc.subject_id
       LEFT JOIN grading_systems gs ON gs.id = sc.grading_system_id
       LEFT JOIN exam_schedule_sections es ON es.schedule_id = sc.id
       JOIN exams e ON e.id = sc.exam_id
       WHERE sc.exam_id = ?${scheduleFilter.sql}
       GROUP BY sc.id, sc.subject_id, sb.code, sb.name, sc.exam_date, sc.session,
                sc.from_time, sc.to_time, sc.is_grade, sc.is_mark, sc.grading_system_id,
                gs.name, sc.total_marks, sc.pass_mark
       ORDER BY sc.exam_date, sc.from_time, sb.name`,
      [examId, ...scheduleFilter.params],
    );
    const subjects = await subjectsForGroup(db, collegeId, scope, exam);
    const [systems] = await db.execute(
      "SELECT id, name FROM grading_systems WHERE college_id = ? AND is_active = TRUE ORDER BY name",
      [collegeId],
    );
    return json(res, 200, {
      exam,
      schedules: rows.map((row) => ({ ...row, id: Number(row.id), subject_id: Number(row.subject_id), sections: row.sections ? row.sections.split(",") : [] })),
      subjects,
      grading_systems: systems,
    });
  }
  if (!["POST", "PUT", "DELETE"].includes(method)) return json(res, 405, { error: "Unsupported schedule operation." });
  if (exam.is_published) throw Object.assign(new Error("Schedules cannot be changed after the exam is published."), { status: 409 });
  let currentSchedule = null;
  if (scheduleId) {
    [[currentSchedule]] = await db.execute(
      "SELECT id FROM exam_schedules WHERE id = ? AND exam_id = ?",
      [scheduleId, examId],
    );
    if (!currentSchedule) throw Object.assign(new Error("Schedule not found."), { status: 404 });
    const [[existingMark]] = await db.execute("SELECT id FROM exam_marks WHERE schedule_id = ? LIMIT 1", [scheduleId]);
    if (existingMark) {
      const action = method === "DELETE" ? "deleted" : "edited";
      throw Object.assign(new Error(`A schedule with entered marks cannot be ${action}.`), { status: 409 });
    }
  }
  if (method !== "POST" && !scheduleId) throw Object.assign(new Error("Choose a schedule to update."), { status: 400 });
  if (method === "DELETE") {
    const [[mark]] = await db.execute("SELECT id FROM exam_marks WHERE schedule_id = ? LIMIT 1", [scheduleId]);
    if (mark) throw Object.assign(new Error("A schedule with entered marks cannot be deleted."), { status: 409 });
    await db.execute("DELETE FROM exam_schedules WHERE id = ? AND exam_id = ?", [scheduleId, examId]);
    return json(res, 200, { ok: true });
  }
  const body = await readBody(req);
  const subjectId = positiveId(body.subject_id);
  const isGrade = body.is_grade === true || body.is_grade === 1;
  const isMark = body.is_mark === true || body.is_mark === 1;
  const [allowedSections] = await db.execute("SELECT section FROM exam_sections WHERE exam_id = ?", [examId]);
  const sections = allowedSections.map((row) => row.section);
  if (!subjectId || isGrade === isMark || !sections.length) {
    throw Object.assign(new Error("Select a subject and exactly one grading mode for this exam."), { status: 400 });
  }
  const [validSubject] = await db.execute(
    `SELECT sb.id FROM subjects sb
     WHERE sb.id = ? AND sb.college_id = ? AND sb.is_active = TRUE
       AND (NOT EXISTS (SELECT 1 FROM semester_subjects mapped_subject
             WHERE mapped_subject.college_id = sb.college_id
               AND mapped_subject.academic_year_id = ? AND mapped_subject.semester_id = ?)
         OR EXISTS (SELECT 1 FROM semester_subjects mapped_subject
             WHERE mapped_subject.college_id = sb.college_id
               AND mapped_subject.academic_year_id = ? AND mapped_subject.semester_id = ?
               AND mapped_subject.subject_id = sb.id))`,
    [subjectId, collegeId, exam.academic_year_id, exam.semester_id, exam.academic_year_id, exam.semester_id],
  );
  if (!validSubject.length) throw Object.assign(new Error("Choose an active subject assigned to this semester."), { status: 400 });
  if (scope) {
    if (!scope.has_subject) throw Object.assign(new Error("A subject allocation is required to manage exam schedules."), { status: 403 });
    const [assigned] = await db.execute(
      `SELECT sb.id FROM subjects sb
       WHERE sb.id = ? AND (
         EXISTS (SELECT 1 FROM staff_subject_allocations ss
           JOIN students allocated_student ON allocated_student.college_id = ss.college_id
             AND allocated_student.academic_year_id = ss.academic_year_id
             AND allocated_student.course_id = ss.course_id AND allocated_student.degree_id = ss.degree_id
             AND allocated_student.course_year_id = ss.year_id AND allocated_student.semester_id = ss.semester_id
             AND allocated_student.class_name = ss.class_name AND allocated_student.section = ss.section
           WHERE ss.college_id = ? AND ss.staff_id = ? AND ss.academic_year_id = ?
             AND ss.semester_id = ? AND ss.subject_id = sb.id AND ss.is_active = TRUE
             AND allocated_student.status = 'Active')
         OR EXISTS (SELECT 1 FROM staff_semester_subject_allocations ssa
           WHERE ssa.college_id = ? AND ssa.staff_id = ? AND ssa.academic_year_id = ?
             AND ssa.semester_id = ? AND ssa.subject_id = sb.id AND ssa.is_active = TRUE)
       ) LIMIT 1`,
      [subjectId, collegeId, scope.staff_id, exam.academic_year_id, exam.semester_id,
        collegeId, scope.staff_id, exam.academic_year_id, exam.semester_id],
    );
    if (!assigned.length) throw Object.assign(new Error("Choose a subject allocated to your staff account."), { status: 403 });
  }
  const [duplicateSubject] = await db.execute(
    `SELECT sc.id FROM exam_schedules sc
     WHERE sc.exam_id = ? AND sc.subject_id = ? ${scheduleId ? "AND sc.id <> ?" : ""}
     LIMIT 1`,
    [examId, subjectId, ...(scheduleId ? [scheduleId] : [])],
  );
  if (duplicateSubject.length) {
    throw Object.assign(new Error("A subject can have only one schedule in an exam."), { status: 409 });
  }
  const examDate = typeof body.exam_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.exam_date)
    ? body.exam_date : "";
  if (!validDate(examDate)) {
    throw Object.assign(new Error("Choose a valid exam date."), { status: 400 });
  }
  if ((exam.start_date && examDate < String(exam.start_date).slice(0, 10))
    || (exam.end_date && examDate > String(exam.end_date).slice(0, 10))) {
    throw Object.assign(new Error("The schedule date must be within the exam start and end dates."), { status: 400 });
  }
  const session = cleanText(body.session, "Session", 80);
  const from = body.from_time;
  const to = body.to_time;
  if (typeof from !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(from)
    || typeof to !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(to) || from >= to) {
    throw Object.assign(new Error("Enter valid exam start and end times."), { status: 400 });
  }
  let gradingId = null;
  let totalMarks = null;
  let passMark = null;
  if (isGrade) {
    gradingId = positiveId(body.grading_system_id);
    const [[system]] = await db.execute(
      "SELECT id FROM grading_systems WHERE id = ? AND college_id = ? AND is_active = TRUE",
      [gradingId, collegeId],
    );
    if (!system) throw Object.assign(new Error("Choose an active grading system."), { status: 400 });
  } else {
    totalMarks = Number(body.total_marks);
    passMark = Number(body.pass_mark);
    if (!Number.isFinite(totalMarks) || totalMarks <= 0 || !Number.isFinite(passMark) || passMark < 0 || passMark > totalMarks) {
      throw Object.assign(new Error("Enter valid total and pass marks."), { status: 400 });
    }
  }
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    let savedId = scheduleId;
    if (scheduleId) {
      await connection.execute(
        `UPDATE exam_schedules SET subject_id = ?, exam_date = ?, session = ?, from_time = ?,
         to_time = ?, is_grade = ?, is_mark = ?, grading_system_id = ?, total_marks = ?, pass_mark = ?
         WHERE id = ? AND exam_id = ?`,
        [subjectId, examDate, session, `${from}:00`, `${to}:00`, isGrade, isMark,
          gradingId, totalMarks, passMark, scheduleId, examId],
      );
      await connection.execute("DELETE FROM exam_schedule_sections WHERE schedule_id = ?", [scheduleId]);
    } else {
      const [created] = await connection.execute(
        `INSERT INTO exam_schedules
          (exam_id, subject_id, exam_date, session, from_time, to_time, is_grade, is_mark, grading_system_id, total_marks, pass_mark)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [examId, subjectId, examDate, session, `${from}:00`, `${to}:00`, isGrade, isMark, gradingId, totalMarks, passMark],
      );
      savedId = Number(created.insertId);
    }
    for (const section of sections) {
      await connection.execute(
        "INSERT INTO exam_schedule_sections (schedule_id, section) VALUES (?, ?)",
        [savedId, section],
      );
    }
    await connection.commit();
    return json(res, scheduleId ? 200 : 201, { id: Number(savedId) });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function publishExam(db, res, examId, collegeId, user) {
  const scope = await getTeacherScope(db, user);
  const exam = await examAccess(db, collegeId, examId, user, scope);
  const [allSections] = await db.execute("SELECT section FROM exam_sections WHERE exam_id = ?", [examId]);
  if (!allSections.length) throw Object.assign(new Error("Add at least one section before publishing the exam."), { status: 400 });
  if (scope && (await allocatedSections(db, collegeId, scope, exam, allSections.map((row) => row.section))).length !== allSections.length) {
    throw Object.assign(new Error("Only a teacher allocated to every exam section can publish this exam."), { status: 403 });
  }
  const [unscheduled] = await db.execute(
    `SELECT es.section FROM exam_sections es
     LEFT JOIN exam_schedule_sections ss ON ss.section = es.section
     LEFT JOIN exam_schedules sc ON sc.id = ss.schedule_id AND sc.exam_id = es.exam_id
     WHERE es.exam_id = ? GROUP BY es.section HAVING COUNT(sc.id) = 0`,
    [examId],
  );
  if (unscheduled.length) throw Object.assign(new Error("Add at least one schedule for every exam section before publishing."), { status: 400 });
  const [updated] = await db.execute(
    "UPDATE exams SET is_published = TRUE WHERE id = ? AND college_id = ?",
    [examId, collegeId],
  );
  return json(res, updated.affectedRows ? 200 : 404, updated.affectedRows ? { ok: true } : { error: "Exam not found." });
}

async function markRoutes(db, req, res, examId, method, user, collegeId) {
  const scope = await getTeacherScope(db, user);
  const exam = await examAccess(db, collegeId, examId, user, scope);
  if (!exam.is_published) throw Object.assign(new Error("Marks are available only for published exams."), { status: 409 });
  const url = new URL(req.url, "http://localhost");
  const section = cleanText(url.searchParams.get("section") || "", "Section", 80);
  const scheduleId = positiveId(url.searchParams.get("schedule_id"));
  if (!section || !scheduleId) throw Object.assign(new Error("Choose a section and subject schedule."), { status: 400 });
  const [[sectionRow]] = await db.execute("SELECT section FROM exam_sections WHERE exam_id = ? AND section = ?", [examId, section]);
  if (!sectionRow) throw Object.assign(new Error("Section is not part of this exam."), { status: 400 });
  const [[schedule]] = await db.execute(
    `SELECT sc.*, ss.marks_submitted, es.marks_published
     FROM exam_schedules sc
     JOIN exam_schedule_sections ss ON ss.schedule_id = sc.id
     JOIN exam_sections es ON es.exam_id = sc.exam_id AND es.section = ss.section
     WHERE sc.id = ? AND sc.exam_id = ? AND ss.section = ?`,
    [scheduleId, examId, section],
  );
  if (!schedule) throw Object.assign(new Error("Schedule not found for this section."), { status: 404 });
  const accessFilter = scheduleScope(scope, "e", "sc", "es");
  const [[allowed]] = await db.execute(
    `SELECT sc.id FROM exam_schedules sc
     JOIN exams e ON e.id = sc.exam_id
     JOIN exam_schedule_sections es ON es.schedule_id = sc.id
     WHERE sc.id = ? AND es.section = ?${accessFilter.sql}`,
    [scheduleId, section, ...accessFilter.params],
  );
  if (!allowed) throw Object.assign(new Error("This subject is outside your staff allocation."), { status: 403 });
  if (method === "GET") {
    const [students] = await db.execute(
      `SELECT s.id, s.student_no, s.roll_no, s.registration_no, s.university_register_no, s.name, s.first_name, s.last_name, m.score, m.grade_id,
              g.name AS grade_name, m.remarks
       FROM exam_schedule_sections ss
       JOIN exam_schedules sc ON sc.id = ss.schedule_id
       JOIN exams e ON e.id = sc.exam_id
       JOIN students s ON s.college_id = e.college_id AND s.academic_year_id = e.academic_year_id
         AND s.course_id = e.course_id AND s.degree_id = e.degree_id AND s.course_year_id = e.year_id
         AND s.semester_id = e.semester_id
         AND (e.class_name = '*' OR s.class_name = e.class_name)
         AND (ss.section = '*' OR s.section = ss.section)
         AND s.status = 'Active'
       LEFT JOIN exam_marks m ON m.schedule_id = sc.id AND m.student_id = s.id
       LEFT JOIN grades g ON g.id = m.grade_id
       WHERE ss.schedule_id = ? AND ss.section = ?
       ORDER BY s.student_no`,
      [scheduleId, section],
    );
    let grades = [];
    if (schedule.is_grade) {
      [grades] = await db.execute(
        "SELECT id, name, result, grade_point, description FROM grades WHERE grading_system_id = ? AND is_active = TRUE ORDER BY from_mark DESC",
        [schedule.grading_system_id],
      );
    }
    return json(res, 200, {
      exam,
      schedule: { ...schedule, marks_submitted: Boolean(schedule.marks_submitted), marks_published: Boolean(schedule.marks_published) },
      students,
      grades,
    });
  }
  if (method !== "POST") return json(res, 405, { error: "Unsupported marks operation." });
  if (schedule.marks_published) throw Object.assign(new Error("Published marks cannot be changed."), { status: 409 });
  if (schedule.marks_submitted) throw Object.assign(new Error("Marks have already been submitted for this subject and section."), { status: 409 });
  const body = await readBody(req);
  const submitMarks = body.action === "submit";
  if (body.action !== "draft" && !submitMarks) {
    throw Object.assign(new Error("Choose Save Draft or Submit Marks."), { status: 400 });
  }
  if (!Array.isArray(body.marks) || !body.marks.length) throw Object.assign(new Error("Enter marks for at least one student."), { status: 400 });
  const studentIds = body.marks.map((row) => positiveId(row.student_id));
  if (studentIds.some((id) => !id) || new Set(studentIds).size !== studentIds.length) {
    throw Object.assign(new Error("Marks contain an invalid or duplicate student."), { status: 400 });
  }
  const [roster] = await db.execute(
    `SELECT s.id FROM students s
     WHERE s.college_id = ? AND s.academic_year_id = ? AND s.course_id = ?
       AND s.degree_id = ? AND s.course_year_id = ? AND s.semester_id = ?
       AND (? = '*' OR s.class_name = ?) AND (? = '*' OR s.section = ?) AND s.status = 'Active'
     ORDER BY s.student_no`,
    [collegeId, exam.academic_year_id, exam.course_id, exam.degree_id, exam.year_id,
      exam.semester_id, exam.class_name, exam.class_name, section, section],
  );
  const eligibleIds = new Set(roster.map((row) => Number(row.id)));
  if (studentIds.some((id) => !eligibleIds.has(id))) {
    throw Object.assign(new Error("One or more students are outside the selected exam section."), { status: 403 });
  }
  if (submitMarks && studentIds.length !== roster.length) {
    throw Object.assign(new Error("Submit marks for every active student in this section."), { status: 400 });
  }
  for (const row of body.marks) {
    let score = null;
    let gradeId = null;
    const empty = schedule.is_mark
      ? row.score === "" || row.score === null || row.score === undefined
      : row.grade_id === "" || row.grade_id === null || row.grade_id === undefined;
    if (empty && submitMarks) throw Object.assign(new Error("Complete every student's mark before submitting."), { status: 400 });
    if (!empty && schedule.is_mark) {
      score = Number(row.score);
      if (!Number.isFinite(score) || score < 0 || score > Number(schedule.total_marks)) {
        throw Object.assign(new Error(`Marks must be between 0 and ${schedule.total_marks}.`), { status: 400 });
      }
    } else if (!empty) {
      gradeId = positiveId(row.grade_id);
      const [[validGrade]] = await db.execute(
        "SELECT id FROM grades WHERE id = ? AND grading_system_id = ? AND is_active = TRUE",
        [gradeId, schedule.grading_system_id],
      );
      if (!validGrade) throw Object.assign(new Error("Choose a grade from the selected grading system."), { status: 400 });
    }
    row.isEmpty = empty;
    row.validatedScore = score;
    row.validatedGradeId = gradeId;
  }
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    for (const row of body.marks) {
      if (row.isEmpty) {
        await connection.execute(
          "DELETE FROM exam_marks WHERE schedule_id = ? AND student_id = ?",
          [scheduleId, positiveId(row.student_id)],
        );
        continue;
      }
      await connection.execute(
        `INSERT INTO exam_marks (schedule_id, student_id, score, grade_id, remarks, entered_by)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE score = VALUES(score), grade_id = VALUES(grade_id),
           remarks = VALUES(remarks), entered_by = VALUES(entered_by)`,
        [scheduleId, positiveId(row.student_id), row.validatedScore, row.validatedGradeId,
          cleanText(row.remarks || "", "Remarks", 500, false), user.id],
      );
    }
    if (submitMarks) {
      await connection.execute(
        "UPDATE exam_schedule_sections SET marks_submitted = TRUE WHERE schedule_id = ? AND section = ?",
        [scheduleId, section],
      );
    }
    await connection.commit();
    return json(res, 200, { ok: true, saved: body.marks.length, submitted: submitMarks });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function marksheets(db, req, res, user, collegeId, examId = null) {
  const scope = await getTeacherScope(db, user);
  const filter = scheduleScope(scope, "e", "sc", "scheduled_section");
  const params = [collegeId, ...(examId ? [examId] : []), ...filter.params];
  const [rows] = await db.execute(
    `SELECT e.id AS exam_id, e.name AS exam_name, e.exam_type, e.class_name, es.section, e.is_published,
            es.marks_published, e.academic_year_id, ay.name AS academic_year,
            e.course_id, c.name AS course_name, e.degree_id, d.name AS degree_name,
            e.year_id, y.name AS year_name, e.semester_id, sm.name AS semester_name,
            COUNT(DISTINCT sc.id) AS schedule_count,
            COUNT(DISTINCT CASE WHEN scheduled_section.marks_submitted = TRUE THEN sc.id END) AS submitted_count
     FROM exams e JOIN exam_sections es ON es.exam_id = e.id
     JOIN exam_schedules sc ON sc.exam_id = e.id
     JOIN exam_schedule_sections scheduled_section ON scheduled_section.schedule_id = sc.id
       AND scheduled_section.section = es.section
     JOIN academic_years ay ON ay.id = e.academic_year_id
     JOIN courses c ON c.id = e.course_id JOIN degrees d ON d.id = e.degree_id
     JOIN course_years y ON y.id = e.year_id JOIN semesters sm ON sm.id = e.semester_id
     WHERE e.college_id = ? AND e.is_published = TRUE ${examId ? "AND e.id = ?" : ""}${filter.sql}
     GROUP BY e.id, e.name, e.exam_type, e.class_name, es.section, e.is_published, es.marks_published,
              e.academic_year_id, ay.name, e.course_id, c.name, e.degree_id, d.name,
              e.year_id, y.name, e.semester_id, sm.name
     ORDER BY ay.start_date DESC, e.name, es.section`,
    params,
  );
  return rows.map((row) => ({
    ...row,
    schedule_count: Number(row.schedule_count),
    submitted_count: Number(row.submitted_count),
    marks_published: Boolean(row.marks_published),
    can_publish: !scope,
  }));
}

async function markSheetDetails(db, req, res, user, collegeId, examId) {
  const scope = await getTeacherScope(db, user);
  const exam = await examAccess(db, collegeId, examId, user, scope);
  const url = new URL(req.url, "http://localhost");
  const section = cleanText(url.searchParams.get("section") || "", "Section", 80);
  if (!section) throw Object.assign(new Error("Choose an exam section."), { status: 400 });
  const [[validSection]] = await db.execute(
    "SELECT section FROM exam_sections WHERE exam_id = ? AND section = ?",
    [examId, section],
  );
  if (!validSection) throw Object.assign(new Error("Section is not part of this exam."), { status: 404 });
  const filter = scheduleScope(scope, "e", "sc", "ss");
  const [rows] = await db.execute(
    `SELECT s.id AS student_id, s.student_no, s.registration_no, s.university_register_no, s.roll_no, s.name,
            sb.name AS subject_name, sc.total_marks, sc.pass_mark, sc.is_grade, sc.grading_system_id,
            m.score, COALESCE(g.name, calculated_grade.name) AS grade_name,
            COALESCE(g.grade_point, calculated_grade.grade_point) AS grade_point,
            CASE WHEN m.id IS NULL THEN 'Pending'
                 WHEN sc.is_grade THEN g.result
                 WHEN calculated_grade.id IS NOT NULL THEN calculated_grade.result
                 WHEN m.score >= sc.pass_mark THEN 'Pass' ELSE 'Fail' END AS result,
            m.remarks, ss.marks_submitted, es.marks_published
     FROM exam_schedule_sections ss
     JOIN exam_schedules sc ON sc.id = ss.schedule_id
     JOIN exams e ON e.id = sc.exam_id
     JOIN exam_sections es ON es.exam_id = e.id AND es.section = ss.section
     JOIN students s ON s.college_id = e.college_id AND s.academic_year_id = e.academic_year_id
       AND s.course_id = e.course_id AND s.degree_id = e.degree_id AND s.course_year_id = e.year_id
       AND s.semester_id = e.semester_id
       AND (e.class_name = '*' OR s.class_name = e.class_name)
       AND (ss.section = '*' OR s.section = ss.section)
       AND s.status = 'Active'
     JOIN subjects sb ON sb.id = sc.subject_id
     LEFT JOIN exam_marks m ON m.schedule_id = sc.id AND m.student_id = s.id
     LEFT JOIN grades g ON g.id = m.grade_id
     LEFT JOIN grades calculated_grade ON calculated_grade.grading_system_id = sc.grading_system_id
       AND calculated_grade.is_active = TRUE
       AND ((m.score / NULLIF(sc.total_marks, 0)) * 100) BETWEEN calculated_grade.from_mark AND calculated_grade.to_mark
     WHERE e.id = ? AND ss.section = ?${filter.sql}
     ORDER BY s.student_no, sc.exam_date, sc.from_time, sb.name`,
    [examId, section, ...filter.params],
  );
  const gradingSystemIds = [...new Set(rows.map((row) => Number(row.grading_system_id)).filter(Boolean))];
  const gradeBands = gradingSystemIds.length
    ? (await db.execute(
      `SELECT grading_system_id, name, from_mark, to_mark, grade_point, result
       FROM grades WHERE grading_system_id IN (${gradingSystemIds.map(() => "?").join(", ")})
         AND is_active = TRUE ORDER BY from_mark DESC`,
      gradingSystemIds,
    ))[0]
    : [];
  const summaries = new Map();
  for (const row of rows) {
    const key = Number(row.student_id);
    if (!summaries.has(key)) {
      summaries.set(key, {
        student_id: key,
        student_no: row.student_no,
        registration_no: row.registration_no,
        university_register_no: row.university_register_no,
        roll_no: row.roll_no,
        name: row.name,
        total: 0,
        max: 0,
        grade_points: [],
        grading_system_id: null,
        failed: false,
        pending: false,
      });
    }
    const summary = summaries.get(key);
    if (row.total_marks !== null) {
      summary.total += Number(row.score) || 0;
      summary.max += Number(row.total_marks) || 0;
    }
    if (row.grade_point !== null && Number.isFinite(Number(row.grade_point))) {
      summary.grade_points.push(Number(row.grade_point));
    }
    if (!summary.grading_system_id && row.grading_system_id) {
      summary.grading_system_id = Number(row.grading_system_id);
    }
    summary.failed = summary.failed || row.result === "Fail";
    summary.pending = summary.pending || row.result === "Pending";
  }
  for (const summary of summaries.values()) {
    const hasNumericMarks = summary.max > 0;
    summary.percentage = hasNumericMarks ? (summary.total / summary.max) * 100 : null;
    const bands = gradeBands.filter((band) => Number(band.grading_system_id) === summary.grading_system_id);
    let overallBand = summary.percentage === null
      ? null
      : bands.find((band) => summary.percentage >= Number(band.from_mark) && summary.percentage <= Number(band.to_mark));
    if (summary.percentage === null && summary.grade_points.length && bands.length) {
      const average = summary.grade_points.reduce((sum, point) => sum + point, 0) / summary.grade_points.length;
      overallBand = bands.reduce((nearest, band) =>
        !nearest || Math.abs(Number(band.grade_point) - average) < Math.abs(Number(nearest.grade_point) - average) ? band : nearest,
      null);
      summary.overall_grade_point = average;
    } else {
      summary.overall_grade_point = overallBand?.grade_point ?? null;
    }
    summary.overall_grade = overallBand?.name || null;
    summary.overall_result = summary.pending ? "Pending" : summary.failed ? "Fail" : "Pass";
    summary.total = hasNumericMarks ? summary.total : null;
    summary.max = hasNumericMarks ? summary.max : null;
    delete summary.grade_points;
    delete summary.grading_system_id;
    delete summary.failed;
    delete summary.pending;
  }
  const summaryByStudent = new Map([...summaries.values()].map((summary) => [summary.student_id, summary]));
  return json(res, 200, {
    exam: { id: exam.id, name: exam.name, exam_type: exam.exam_type, section },
    mark_sheet: rows.map((row) => ({
      ...row,
      is_grade: Boolean(row.is_grade),
      marks_submitted: Boolean(row.marks_submitted),
      marks_published: Boolean(row.marks_published),
      obtained_marks: row.score ?? row.grade_name,
      ...summaryByStudent.get(Number(row.student_id)),
    })),
    student_summaries: [...summaries.values()],
  });
}

async function examPortal(db, req, res, user, kind) {
  const page = kind === "exams" ? "student-my-exam-timetable" : "student-my-marksheet";
  const permission = await requirePage(req, res, db, [page]);
  if (!permission) return;
  const collegeId = collegeFor(permission, res);
  if (!collegeId) return;
  const student = await getStudentForUser(db, req, permission);
  if (kind === "exams") {
    const [rows] = await db.execute(
      `SELECT e.name AS exam_name, e.exam_type, sb.name AS subject_name, sc.exam_date, sc.session,
              TIME_FORMAT(sc.from_time, '%H:%i') AS from_time, TIME_FORMAT(sc.to_time, '%H:%i') AS to_time,
              c.name AS course_name, d.name AS degree_name, y.name AS year_name, sm.name AS semester_name
       FROM exams e JOIN exam_sections es ON es.exam_id = e.id AND (es.section = '*' OR es.section = ?)
       JOIN exam_schedules sc ON sc.exam_id = e.id
       JOIN exam_schedule_sections ss ON ss.schedule_id = sc.id AND ss.section = es.section
       JOIN subjects sb ON sb.id = sc.subject_id
       JOIN courses c ON c.id = e.course_id JOIN degrees d ON d.id = e.degree_id
       JOIN course_years y ON y.id = e.year_id JOIN semesters sm ON sm.id = e.semester_id
       WHERE e.college_id = ? AND e.is_published = TRUE AND e.academic_year_id = ?
         AND e.course_id = ? AND e.degree_id = ? AND e.year_id = ?
         AND e.semester_id = ? AND (e.class_name = '*' OR e.class_name = ?)
       ORDER BY sc.exam_date, sc.from_time`,
      [student.section, collegeId, student.academic_year_id, student.course_id, student.degree_id,
        student.course_year_id, student.semester_id, student.class_name],
    );
    return json(res, 200, { exams: rows });
  }
  const url = new URL(req.url, "http://localhost");
  const examId = positiveId(url.searchParams.get("exam_id"));
  const [[section]] = await db.execute(
    `SELECT e.id FROM exams e JOIN exam_sections es ON es.exam_id = e.id
     WHERE e.college_id = ? AND e.is_published = TRUE AND es.marks_published = TRUE
       AND (es.section = '*' OR es.section = ?) AND e.academic_year_id = ? AND e.course_id = ? AND e.degree_id = ?
       AND e.year_id = ? AND e.semester_id = ? AND (e.class_name = '*' OR e.class_name = ?)
       ${examId ? "AND e.id = ?" : ""} ORDER BY e.name LIMIT 1`,
    examId
      ? [collegeId, student.section, student.academic_year_id, student.course_id, student.degree_id,
        student.course_year_id, student.semester_id, student.class_name, examId]
      : [collegeId, student.section, student.academic_year_id, student.course_id, student.degree_id,
        student.course_year_id, student.semester_id, student.class_name],
  );
  const [availableExams] = await db.execute(
    `SELECT e.id, e.name FROM exams e JOIN exam_sections es ON es.exam_id = e.id
     WHERE e.college_id = ? AND e.is_published = TRUE AND es.marks_published = TRUE
       AND (es.section = '*' OR es.section = ?) AND e.academic_year_id = ? AND e.course_id = ? AND e.degree_id = ?
       AND e.year_id = ? AND e.semester_id = ? AND (e.class_name = '*' OR e.class_name = ?)
     ORDER BY e.name`,
    [collegeId, student.section, student.academic_year_id, student.course_id, student.degree_id,
      student.course_year_id, student.semester_id, student.class_name],
  );
  if (!examId) return json(res, 200, { exams: availableExams, results: [], student });
  const [rows] = await db.execute(
    `SELECT sb.name AS subject_name, sc.total_marks, sc.pass_mark, sc.grading_system_id,
            m.score, m.grade_id, COALESCE(g.name, calculated_grade.name) AS grade_name,
            COALESCE(g.grade_point, calculated_grade.grade_point) AS grade_point,
            COALESCE(g.description, calculated_grade.description) AS grade_description,
            m.remarks,
            CASE WHEN sc.is_grade THEN g.result
                 WHEN calculated_grade.id IS NOT NULL THEN calculated_grade.result
                 WHEN m.score >= sc.pass_mark THEN 'Pass' ELSE 'Fail' END AS result
     FROM exam_marks m JOIN exam_schedules sc ON sc.id = m.schedule_id
     JOIN exam_schedule_sections ss ON ss.schedule_id = sc.id AND (ss.section = '*' OR ss.section = ?)
     JOIN exam_sections es ON es.exam_id = sc.exam_id AND es.section = ss.section AND es.marks_published = TRUE
     JOIN exams e ON e.id = sc.exam_id AND e.is_published = TRUE
     JOIN subjects sb ON sb.id = sc.subject_id
     LEFT JOIN grades g ON g.id = m.grade_id
     LEFT JOIN grades calculated_grade ON calculated_grade.grading_system_id = sc.grading_system_id
       AND calculated_grade.is_active = TRUE
       AND ((m.score / NULLIF(sc.total_marks, 0)) * 100) BETWEEN calculated_grade.from_mark AND calculated_grade.to_mark
     WHERE m.student_id = ? AND e.id = ? AND e.college_id = ?
     ORDER BY sc.exam_date, sc.from_time, sb.name`,
    [student.section, student.id, examId, collegeId],
  );
  const resultRows = rows.map((row) => ({ ...row, max_mark: row.total_marks, scored: row.score ?? row.grade_name }));
  const total = resultRows.reduce((sum, row) => sum + (Number(row.score) || 0), 0);
  const max = resultRows.reduce((sum, row) => sum + (Number(row.total_marks) || 0), 0);
  const percentage = max ? (total / max) * 100 : null;
  const gradingSystemId = resultRows.find((row) => row.grading_system_id)?.grading_system_id;
  let overallGrade = null;
  let overallGradePoint = null;
  if (percentage !== null && gradingSystemId) {
    [[overallGrade]] = await db.execute(
      `SELECT name, grade_point FROM grades WHERE grading_system_id = ? AND is_active = TRUE
       AND ? BETWEEN from_mark AND to_mark LIMIT 1`,
      [gradingSystemId, percentage],
    );
    overallGradePoint = overallGrade?.grade_point ?? null;
  } else {
    const gradePoints = resultRows.map((row) => Number(row.grade_point)).filter(Number.isFinite);
    if (gradingSystemId && gradePoints.length) {
      overallGradePoint = gradePoints.reduce((sum, point) => sum + point, 0) / gradePoints.length;
      [[overallGrade]] = await db.execute(
        `SELECT name, grade_point FROM grades WHERE grading_system_id = ? AND is_active = TRUE
         ORDER BY ABS(grade_point - ?) LIMIT 1`,
        [gradingSystemId, overallGradePoint],
      );
    }
  }
  const overallResult = resultRows.length
    ? (resultRows.some((row) => row.result === "Fail") ? "Fail" : "Pass")
    : null;
  return json(res, 200, {
    exams: availableExams, results: resultRows, total: max ? total : null, max: max || null, percentage,
    overall_grade: overallGrade?.name || null,
    overall_grade_point: overallGradePoint,
    overall_result: overallResult,
    selected_exam: section?.id || examId, student,
  });
}

async function staffExamPortal(db, req, res, user, collegeId) {
  const scope = await getTeacherScope(db, user);
  const filter = scheduleScope(scope, "e", "sc", "ss");
  const [rows] = await db.execute(
    `SELECT e.name AS exam_name, e.exam_type, e.academic_year_id, ay.name AS academic_year,
            c.name AS course_name, d.name AS degree_name, y.name AS year_name, sm.name AS semester_name,
            sb.name AS subject_name, sc.exam_date, sc.session,
            TIME_FORMAT(sc.from_time, '%H:%i') AS from_time,
            TIME_FORMAT(sc.to_time, '%H:%i') AS to_time, ss.section
     FROM exams e
     JOIN exam_schedules sc ON sc.exam_id = e.id
     JOIN exam_schedule_sections ss ON ss.schedule_id = sc.id
     JOIN subjects sb ON sb.id = sc.subject_id
     JOIN academic_years ay ON ay.id = e.academic_year_id
     JOIN courses c ON c.id = e.course_id JOIN degrees d ON d.id = e.degree_id
     JOIN course_years y ON y.id = e.year_id JOIN semesters sm ON sm.id = e.semester_id
     WHERE e.college_id = ? AND e.is_published = TRUE${filter.sql}
     ORDER BY sc.exam_date, sc.from_time, sb.name`,
    [collegeId, ...filter.params],
  );
  return json(res, 200, { exams: rows });
}

export async function handleExamRoutes(db, req, res, parts, method) {
  const resource = parts[0];
  if (!["groups", "grading-systems", "exams", "my-exams", "my-marksheet", "my-staff-exams", "mark-sheets"].includes(resource)) return false;
  if (resource === "my-staff-exams") {
    const user = await requirePage(req, res, db, ["staff-my-exam-timetable"]);
    if (!user) return true;
    const collegeId = collegeFor(user, res);
    if (!collegeId) return true;
    await staffExamPortal(db, req, res, user, collegeId);
    return true;
  }
  if (resource === "my-exams" || resource === "my-marksheet") {
    const user = await requirePage(req, res, db, [resource === "my-exams" ? "student-my-exam-timetable" : "student-my-marksheet"]);
    if (!user) return true;
    await examPortal(db, req, res, user, resource === "my-exams" ? "exams" : "marksheet");
    return true;
  }
  if (resource === "groups") {
    const user = await requirePage(req, res, db, ["exams-list", "exam-schedule", "mark-sheet", "mark-entry"]);
    if (!user) return true;
    const collegeId = collegeFor(user, res);
    if (!collegeId) return true;
    return json(res, 200, { groups: await examGroups(db, collegeId, user) }), true;
  }
  const pages = resource === "grading-systems" ? ["grading-systems"]
    : resource === "mark-sheets" ? ["mark-sheet", "mark-entry"]
      : parts[2] === "mark-sheet" && method === "GET" ? ["mark-sheet", "mark-entry"]
      : parts[2] === "schedules" && method === "GET" ? ["exam-schedule", "mark-sheet", "mark-entry"]
        : parts[2] === "schedules" ? ["exam-schedule"]
          : parts[2] === "marks" ? ["mark-sheet", "mark-entry"] : ["exams-list"];
  const user = await requirePage(req, res, db, pages);
  if (!user) return true;
  const collegeId = collegeFor(user, res);
  if (!collegeId) return true;
  if (resource === "grading-systems") return gradeRoutes(db, req, res, parts, method, user, collegeId);
  if (resource === "mark-sheets") {
    const rows = await marksheets(db, req, res, user, collegeId);
    return json(res, 200, { mark_sheets: rows }), true;
  }
  const id = parts[1] ? positiveId(parts[1]) : null;
  if (parts[1] && !id) return json(res, 400, { error: "Invalid exam ID." }), true;
  if (parts[2] === "mark-sheet" && method === "GET") {
    await markSheetDetails(db, req, res, user, collegeId, id);
    return true;
  }
  if (!id) {
    await examCollection(db, req, res, method, user, collegeId);
    return true;
  }
  if (parts[2] === "schedules") {
    const scheduleId = parts[3] ? positiveId(parts[3]) : null;
    if (parts[3] && !scheduleId) return json(res, 400, { error: "Invalid schedule ID." }), true;
    await scheduleRoute(db, req, res, id, scheduleId, method, user, collegeId);
    return true;
  }
  if (method === "PUT" || method === "DELETE") {
    await examCollection(db, req, res, method, user, collegeId, id);
    return true;
  }
  if (parts[2] === "publish" && method === "POST") {
    await publishExam(db, res, id, collegeId, user);
    return true;
  }
  if (parts[2] === "marks") {
    if (parts[3] === "publish" && method === "POST") {
      const body = await readBody(req);
      const section = cleanText(body.section, "Section", 80);
      const scope = await getTeacherScope(db, user);
      const exam = await examAccess(db, collegeId, id, user, scope);
      if (!exam.is_published) throw Object.assign(new Error("Publish the exam before publishing marks."), { status: 409 });
      if (scope) throw Object.assign(new Error("Only Administration can publish the final marksheet."), { status: 403 });
      const [[progress]] = await db.execute(
        `SELECT COUNT(*) AS schedule_count,
                SUM(CASE WHEN ss.marks_submitted = TRUE THEN 1 ELSE 0 END) AS submitted_count
         FROM exam_schedule_sections ss JOIN exam_schedules sc ON sc.id = ss.schedule_id
         WHERE sc.exam_id = ? AND ss.section = ?`,
        [id, section],
      );
      if (!Number(progress.schedule_count) || Number(progress.submitted_count) !== Number(progress.schedule_count)) {
        throw Object.assign(new Error("Submit marks for every subject in this section before publishing the marksheet."), { status: 409 });
      }
      const [[missingMark]] = await db.execute(
        `SELECT sc.id FROM exam_schedules sc
         JOIN exam_schedule_sections ss ON ss.schedule_id = sc.id AND ss.section = ?
         JOIN students s ON s.college_id = ? AND s.academic_year_id = ?
           AND s.course_id = ? AND s.degree_id = ? AND s.course_year_id = ?
           AND s.semester_id = ? AND (? = '*' OR s.class_name = ?)
           AND (ss.section = '*' OR s.section = ss.section)
           AND s.status = 'Active'
         LEFT JOIN exam_marks m ON m.schedule_id = sc.id AND m.student_id = s.id
         WHERE sc.exam_id = ? AND m.id IS NULL LIMIT 1`,
        [section, collegeId, exam.academic_year_id, exam.course_id, exam.degree_id,
          exam.year_id, exam.semester_id, exam.class_name, exam.class_name, id],
      );
      if (missingMark) throw Object.assign(new Error("Every active student must have a mark before publishing the marksheet."), { status: 409 });
      const [result] = await db.execute(
        `UPDATE exam_sections es JOIN exams e ON e.id = es.exam_id
         SET es.marks_published = TRUE
         WHERE es.exam_id = ? AND es.section = ? AND e.college_id = ?`,
        [id, section, collegeId],
      );
      return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: "Exam section not found." }), true;
    }
    await markRoutes(db, req, res, id, method, user, collegeId);
    return true;
  }
  return json(res, 404, { error: "Exam route not found." }), true;
}
