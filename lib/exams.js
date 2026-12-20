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
      SELECT 1 FROM exam_sections linked_section
      JOIN staff_semester_allocations sa ON sa.college_id = ${alias}.college_id
        AND sa.staff_id = ? AND sa.academic_year_id = ${alias}.academic_year_id
        AND sa.semester_id = ${alias}.semester_id AND sa.class_name = ${alias}.class_name
        AND sa.section = linked_section.section AND sa.is_active = TRUE
      WHERE linked_section.exam_id = ${alias}.id
    )`);
    params.push(scope.staff_id);
  }
  if (scope.has_subject) {
    checks.push(`EXISTS (
      SELECT 1 FROM exam_schedules assigned_schedule
      JOIN exam_schedule_sections assigned_section ON assigned_section.schedule_id = assigned_schedule.id
      WHERE assigned_schedule.exam_id = ${alias}.id AND (
        EXISTS (
          SELECT 1 FROM exam_sections linked_section
          JOIN staff_subject_allocations ss ON ss.college_id = ${alias}.college_id
            AND ss.staff_id = ? AND ss.academic_year_id = ${alias}.academic_year_id
            AND ss.semester_id = ${alias}.semester_id AND ss.class_name = ${alias}.class_name
            AND ss.section = linked_section.section AND ss.is_active = TRUE
          WHERE linked_section.exam_id = ${alias}.id
            AND linked_section.section = assigned_section.section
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

function groupKey(row) {
  return [
    row.academic_year_id, row.course_id, row.degree_id, row.year_id,
    row.semester_id, row.class_name,
  ].map(String).join(":");
}

async function allocatedSections(db, collegeId, scope, group, sections = []) {
  const teacher = studentGroupScope(scope, "s");
  const sectionFilter = sections.length ? `AND s.section IN (${sections.map(() => "?").join(", ")})` : "";
  const [rows] = await db.execute(
    `SELECT DISTINCT s.section FROM students s
     WHERE s.college_id = ? AND s.academic_year_id = ? AND s.course_id = ?
       AND s.degree_id = ? AND s.course_year_id = ? AND s.semester_id = ?
       AND s.class_name = ? AND s.status = 'Active' ${sectionFilter}${teacher.sql}
     ORDER BY s.section`,
    [collegeId, group.academic_year_id, group.course_id, group.degree_id,
      group.year_id, group.semester_id, group.class_name, ...sections, ...teacher.params],
  );
  return rows.map((row) => row.section);
}

function scheduleScope(scope, examAlias = "e", scheduleAlias = "sc") {
  if (!scope) return { sql: "", params: [] };
  const filters = [];
  const params = [];
  if (scope.has_semester) {
    filters.push(`EXISTS (
      SELECT 1 FROM staff_semester_allocations sa
      WHERE sa.college_id = ${examAlias}.college_id AND sa.staff_id = ?
        AND sa.academic_year_id = ${examAlias}.academic_year_id
        AND sa.semester_id = ${examAlias}.semester_id
        AND sa.class_name = ${examAlias}.class_name
        AND sa.section = ${scheduleAlias}.section AND sa.is_active = TRUE
    )`);
    params.push(scope.staff_id);
  }
  if (scope.has_subject) {
    filters.push(`(
      EXISTS (
        SELECT 1 FROM staff_subject_allocations ss
        WHERE ss.college_id = ${examAlias}.college_id AND ss.staff_id = ?
          AND ss.academic_year_id = ${examAlias}.academic_year_id
          AND ss.semester_id = ${examAlias}.semester_id
          AND ss.class_name = ${examAlias}.class_name
          AND ss.section = ${scheduleAlias}.section
          AND ss.subject_id = ${scheduleAlias}.subject_id AND ss.is_active = TRUE
      )
      OR EXISTS (
        SELECT 1 FROM staff_semester_subject_allocations ssa
        WHERE ssa.college_id = ${examAlias}.college_id AND ssa.staff_id = ?
          AND ssa.academic_year_id = ${examAlias}.academic_year_id
          AND ssa.semester_id = ${examAlias}.semester_id
          AND ssa.subject_id = ${scheduleAlias}.subject_id AND ssa.is_active = TRUE
      )
    )`);
    params.push(scope.staff_id, scope.staff_id);
  }
  return { sql: ` AND (${filters.length ? filters.join(" OR ") : "1 = 0"})`, params };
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
  const className = cleanText(body.class_name, "Class", 80);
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
       AND s.college_id = ? AND y.college_id = ? AND d.college_id = ? AND c.college_id = ?
       AND ay.college_id = ? AND ay.is_active = TRUE LIMIT 1`,
    [academicYearId, semesterId, courseId, degreeId, yearId,
      collegeId, collegeId, collegeId, collegeId, collegeId],
  );
  if (!group) throw Object.assign(new Error("The selected academic details do not match or are outside this college."), { status: 400 });
  const teacher = studentGroupScope(scope, "s");
  const [sections] = await db.execute(
    `SELECT DISTINCT s.section FROM students s
     WHERE s.college_id = ? AND s.academic_year_id = ? AND s.semester_id = ?
       AND s.course_id = ? AND s.degree_id = ? AND s.course_year_id = ?
       AND s.class_name = ? AND s.status = 'Active'${teacher.sql}
     ORDER BY s.section`,
    [collegeId, academicYearId, semesterId, courseId, degreeId, yearId, className, ...teacher.params],
  );
  return {
    academicYearId, courseId, degreeId, yearId, semesterId, className,
    sections: sections.map((row) => row.section),
  };
}

async function examGroups(db, collegeId, user) {
  const scope = await getTeacherScope(db, user);
  const teacher = studentGroupScope(scope, "s");
  const [rows] = await db.execute(
    `SELECT s.academic_year_id, ay.name AS academic_year, ay.start_date, ay.end_date,
            s.course_id, c.name AS course_name, s.degree_id, d.name AS degree_name,
            s.course_year_id AS year_id, y.name AS year_name, s.semester_id, sm.name AS semester_name,
            s.class_name, GROUP_CONCAT(DISTINCT s.section ORDER BY s.section SEPARATOR ',') AS sections
     FROM students s JOIN academic_years ay ON ay.id = s.academic_year_id
     JOIN courses c ON c.id = s.course_id JOIN degrees d ON d.id = s.degree_id
     JOIN course_years y ON y.id = s.course_year_id JOIN semesters sm ON sm.id = s.semester_id
     WHERE s.college_id = ? AND s.status = 'Active' AND s.academic_year_id IS NOT NULL
       AND s.semester_id IS NOT NULL AND s.class_name <> ''${teacher.sql}
     GROUP BY s.academic_year_id, ay.name, ay.start_date, ay.end_date, s.course_id, c.name,
              s.degree_id, d.name, s.course_year_id, y.name, s.semester_id, sm.name, s.class_name
     ORDER BY ay.start_date DESC, c.name, d.name, y.name, sm.name, s.class_name`,
    [collegeId, ...teacher.params],
  );
  return rows.map((row) => ({ ...row, sections: row.sections ? row.sections.split(",") : [] }));
}

async function subjectsForGroup(db, collegeId, scope, exam) {
  const sections = scope
    ? await allocatedSections(db, collegeId, scope, exam)
    : (await db.execute("SELECT section FROM exam_sections WHERE exam_id = ?", [exam.id]))[0].map((row) => row.section);
  if (!sections.length) return [];
  const semesterSubjectFilter = ` AND (
       NOT EXISTS (SELECT 1 FROM semester_subjects current_subjects
         WHERE current_subjects.college_id = sb.college_id
           AND current_subjects.academic_year_id = ? AND current_subjects.semester_id = ?)
       OR EXISTS (SELECT 1 FROM semester_subjects current_subjects
         WHERE current_subjects.college_id = sb.college_id
           AND current_subjects.academic_year_id = ? AND current_subjects.semester_id = ?
           AND current_subjects.subject_id = sb.id))`;
  const staffFilter = scope && !scope.has_semester
    ? ` AND (EXISTS (SELECT 1 FROM staff_subject_allocations ss
          WHERE ss.college_id = sb.college_id AND ss.staff_id = ?
            AND ss.academic_year_id = ? AND ss.semester_id = ? AND ss.class_name = ?
            AND ss.section IN (${sections.map(() => "?").join(", ")})
            AND ss.subject_id = sb.id AND ss.is_active = TRUE)
       OR EXISTS (SELECT 1 FROM staff_semester_subject_allocations ssa
          WHERE ssa.college_id = sb.college_id AND ssa.staff_id = ?
            AND ssa.academic_year_id = ? AND ssa.semester_id = ?
            AND ssa.subject_id = sb.id AND ssa.is_active = TRUE))`
    : "";
  const params = [
    collegeId, exam.academic_year_id, exam.semester_id, exam.academic_year_id, exam.semester_id,
    ...(staffFilter ? [scope.staff_id, exam.academic_year_id, exam.semester_id, exam.class_name, ...sections,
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
      "SELECT id, name, from_mark, to_mark, result, is_active FROM grades WHERE grading_system_id = ? ORDER BY from_mark DESC, name",
      [systemId],
    );
    return json(res, 200, { grading_system: system, grades: rows });
  }
  if (method === "POST" || (method === "PUT" && gradeId)) {
    const body = await readBody(req);
    const name = cleanText(body.name, "Grade name", 40);
    const from = Number(body.from_mark);
    const to = Number(body.to_mark);
    const result = body.result === "Fail" ? "Fail" : body.result === "Pass" ? "Pass" : "";
    if (!Number.isFinite(from) || !Number.isFinite(to) || from < 0 || to > 100 || from > to || !result) {
      throw Object.assign(new Error("Enter a valid mark range from 0 to 100 and choose Pass or Fail."), { status: 400 });
    }
    if (method === "POST") {
      const [created] = await db.execute(
        "INSERT INTO grades (grading_system_id, name, from_mark, to_mark, result, is_active) VALUES (?, ?, ?, ?, ?, ?)",
        [systemId, name, from, to, result, body.is_active === false ? 0 : 1],
      );
      return json(res, 201, { id: Number(created.insertId) });
    }
    const [updated] = await db.execute(
      `UPDATE grades SET name = ?, from_mark = ?, to_mark = ?, result = ?, is_active = ?
       WHERE id = ? AND grading_system_id = ?`,
      [name, from, to, result, body.is_active === false ? 0 : 1, gradeId, systemId],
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
      `SELECT e.id, e.name, e.class_name, e.is_published, e.academic_year_id, ay.name AS academic_year,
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
       GROUP BY e.id, e.name, e.class_name, e.is_published, e.academic_year_id, ay.name,
                e.course_id, c.name, e.degree_id, d.name, e.year_id, y.name, e.semester_id, sm.name
       ORDER BY ay.start_date DESC, e.name`,
      [collegeId, ...filter.params],
    );
    const allowedGroups = scope
      ? new Map((await examGroups(db, collegeId, user)).map((group) => [groupKey(group), group.sections]))
      : null;
    return json(res, 200, { exams: rows.map((row) => {
      const sections = row.sections ? row.sections.split(",") : [];
      return {
        ...row,
        id: Number(row.id),
        is_published: Boolean(row.is_published),
        schedule_count: Number(row.schedule_count),
        sections: allowedGroups ? sections.filter((section) => allowedGroups.get(groupKey(row))?.includes(section)) : sections,
      };
    }) });
  }
  if (method === "PUT" && examId) {
    const scope = await getTeacherScope(db, user);
    const exam = await examAccess(db, collegeId, examId, user, scope);
    if (exam.is_published) throw Object.assign(new Error("Published exams cannot be edited."), { status: 409 });
    const [existingSections] = await db.execute("SELECT section FROM exam_sections WHERE exam_id = ?", [examId]);
    if (scope && (await allocatedSections(db, collegeId, scope, exam, existingSections.map((row) => row.section))).length !== existingSections.length) {
      throw Object.assign(new Error("You cannot edit sections outside your teacher allocation."), { status: 403 });
    }
    const [[schedule]] = await db.execute("SELECT id FROM exam_schedules WHERE exam_id = ? LIMIT 1", [examId]);
    if (schedule) throw Object.assign(new Error("An exam cannot be edited after schedules have been added."), { status: 409 });
    const body = await readBody(req);
    const group = await validateGroup(db, collegeId, user, body, scope);
    const name = cleanText(body.name, "Exam name", 120);
    const sections = Array.isArray(body.sections) ? [...new Set(body.sections.map((value) => cleanText(value, "Section", 80)))] : [];
    if (!sections.length || sections.some((section) => !group.sections.includes(section))) {
      throw Object.assign(new Error("Choose one or more sections from the selected class."), { status: 400 });
    }
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute(
        `UPDATE exams SET academic_year_id = ?, course_id = ?, degree_id = ?, year_id = ?,
         semester_id = ?, class_name = ?, name = ? WHERE id = ? AND college_id = ?`,
        [group.academicYearId, group.courseId, group.degreeId, group.yearId,
          group.semesterId, group.className, name, examId, collegeId],
      );
      await connection.execute("DELETE FROM exam_sections WHERE exam_id = ?", [examId]);
      for (const section of sections) {
        await connection.execute("INSERT INTO exam_sections (exam_id, section) VALUES (?, ?)", [examId, section]);
      }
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
  const sections = Array.isArray(body.sections) ? [...new Set(body.sections.map((value) => cleanText(value, "Section", 80)))] : [];
  if (!sections.length || sections.some((section) => !group.sections.includes(section))) {
    throw Object.assign(new Error("Choose one or more sections from the selected class."), { status: 400 });
  }
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [created] = await connection.execute(
      `INSERT INTO exams (college_id, academic_year_id, course_id, degree_id, year_id, semester_id, class_name, name, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [collegeId, group.academicYearId, group.courseId, group.degreeId, group.yearId,
        group.semesterId, group.className, name, user.id],
    );
    for (const section of sections) {
      await connection.execute("INSERT INTO exam_sections (exam_id, section) VALUES (?, ?)", [created.insertId, section]);
    }
    await connection.commit();
    return json(res, 201, { id: Number(created.insertId) });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function scheduleRoute(db, req, res, examId, method, user, collegeId) {
  const scope = await getTeacherScope(db, user);
  const exam = await examAccess(db, collegeId, examId, user, scope);
  const url = new URL(req.url, "http://localhost");
  if (method === "GET") {
    const scheduleFilter = scheduleScope(scope, "e", "es");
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
  if (method !== "POST") return json(res, 405, { error: "Unsupported schedule operation." });
  if (exam.is_published) throw Object.assign(new Error("Schedules cannot be changed after the exam is published."), { status: 409 });
  const body = await readBody(req);
  const subjectId = positiveId(body.subject_id);
  const isGrade = body.is_grade === true || body.is_grade === 1;
  const isMark = body.is_mark === true || body.is_mark === 1;
  const sections = Array.isArray(body.sections) ? [...new Set(body.sections.map((value) => cleanText(value, "Section", 80)))] : [];
  const [allowedSections] = await db.execute("SELECT section FROM exam_sections WHERE exam_id = ?", [examId]);
  const existing = new Set(allowedSections.map((row) => row.section));
  if (!subjectId || isGrade === isMark || !sections.length || sections.some((section) => !existing.has(section))) {
    throw Object.assign(new Error("Select a subject, exactly one grading mode, and valid exam sections."), { status: 400 });
  }
  if (scope && (await allocatedSections(db, collegeId, scope, exam, sections)).length !== sections.length) {
    throw Object.assign(new Error("One or more sections are outside your teacher allocation."), { status: 403 });
  }
  const [validSubject] = await db.execute(
    "SELECT id FROM subjects WHERE id = ? AND college_id = ? AND is_active = TRUE",
    [subjectId, collegeId],
  );
  if (!validSubject.length) throw Object.assign(new Error("Choose an active subject in this college."), { status: 400 });
  const staffFilter = scope?.has_subject && !scope.has_semester ? "AND staff_id = ?" : "";
  const [assigned] = await db.execute(
    `SELECT id FROM staff_subject_allocations WHERE college_id = ?
       AND academic_year_id = ? AND semester_id = ? AND class_name = ? AND subject_id = ?
       AND section IN (${sections.map(() => "?").join(", ")}) AND is_active = TRUE ${staffFilter}`,
    [collegeId, exam.academic_year_id, exam.semester_id, exam.class_name, subjectId,
      ...sections, ...(staffFilter ? [scope.staff_id] : [])],
  );
  if (!assigned.length) throw Object.assign(new Error("Choose a subject allocated to the selected class and section."), { status: 400 });
  const examDate = typeof body.exam_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.exam_date)
    ? body.exam_date : "";
  const parsedExamDate = examDate ? new Date(`${examDate}T00:00:00Z`) : null;
  if (!parsedExamDate || Number.isNaN(parsedExamDate.getTime())
    || parsedExamDate.toISOString().slice(0, 10) !== examDate) {
    throw Object.assign(new Error("Choose a valid exam date."), { status: 400 });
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
    const [created] = await connection.execute(
      `INSERT INTO exam_schedules
        (exam_id, subject_id, exam_date, session, from_time, to_time, is_grade, is_mark, grading_system_id, total_marks, pass_mark)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [examId, subjectId, examDate, session, `${from}:00`, `${to}:00`, isGrade, isMark, gradingId, totalMarks, passMark],
    );
    for (const section of sections) {
      await connection.execute(
        "INSERT INTO exam_schedule_sections (schedule_id, section) VALUES (?, ?)",
        [created.insertId, section],
      );
    }
    await connection.commit();
    return json(res, 201, { id: Number(created.insertId) });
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
    `SELECT sc.* FROM exam_schedules sc
     JOIN exam_schedule_sections ss ON ss.schedule_id = sc.id
     WHERE sc.id = ? AND sc.exam_id = ? AND ss.section = ?`,
    [scheduleId, examId, section],
  );
  if (!schedule) throw Object.assign(new Error("Schedule not found for this section."), { status: 404 });
  const accessFilter = scheduleScope(scope, "e", "es");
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
      `SELECT s.id, s.student_no, s.name, s.first_name, s.last_name, m.score, m.grade_id,
              g.name AS grade_name, m.remarks
       FROM exam_schedule_sections ss
       JOIN exam_schedules sc ON sc.id = ss.schedule_id
       JOIN exams e ON e.id = sc.exam_id
       JOIN students s ON s.college_id = e.college_id AND s.academic_year_id = e.academic_year_id
         AND s.semester_id = e.semester_id AND s.class_name = e.class_name AND s.section = ss.section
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
        "SELECT id, name, result FROM grades WHERE grading_system_id = ? AND is_active = TRUE ORDER BY from_mark DESC",
        [schedule.grading_system_id],
      );
    }
    return json(res, 200, { exam, schedule, students, grades });
  }
  if (method !== "POST") return json(res, 405, { error: "Unsupported marks operation." });
  const body = await readBody(req);
  if (!Array.isArray(body.marks) || !body.marks.length) throw Object.assign(new Error("Enter marks for at least one student."), { status: 400 });
  const studentIds = body.marks.map((row) => positiveId(row.student_id));
  if (studentIds.some((id) => !id) || new Set(studentIds).size !== studentIds.length) {
    throw Object.assign(new Error("Marks contain an invalid or duplicate student."), { status: 400 });
  }
  const placeholders = studentIds.map(() => "?").join(", ");
  const [eligible] = await db.execute(
    `SELECT s.id FROM students s
     JOIN exams e ON e.college_id = s.college_id AND e.academic_year_id = s.academic_year_id
       AND e.semester_id = s.semester_id AND e.class_name = s.class_name
     JOIN exam_sections es ON es.exam_id = e.id AND es.section = s.section
     JOIN exam_schedule_sections ss ON ss.schedule_id = ? AND ss.section = s.section
     WHERE e.id = ? AND s.status = 'Active' AND s.id IN (${placeholders})`,
    [scheduleId, examId, ...studentIds],
  );
  if (eligible.length !== studentIds.length) throw Object.assign(new Error("One or more students are outside the selected exam section."), { status: 403 });
  for (const row of body.marks) {
    let score = null;
    let gradeId = null;
    if (schedule.is_mark) {
      score = Number(row.score);
      if (!Number.isFinite(score) || score < 0 || score > Number(schedule.total_marks)) {
        throw Object.assign(new Error(`Marks must be between 0 and ${schedule.total_marks}.`), { status: 400 });
      }
    } else {
      gradeId = positiveId(row.grade_id);
      const [[validGrade]] = await db.execute(
        "SELECT id FROM grades WHERE id = ? AND grading_system_id = ? AND is_active = TRUE",
        [gradeId, schedule.grading_system_id],
      );
      if (!validGrade) throw Object.assign(new Error("Choose a grade from the selected grading system."), { status: 400 });
    }
    row.validatedScore = score;
    row.validatedGradeId = gradeId;
  }
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    for (const row of body.marks) {
      await connection.execute(
        `INSERT INTO exam_marks (schedule_id, student_id, score, grade_id, remarks, entered_by)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE score = VALUES(score), grade_id = VALUES(grade_id),
           remarks = VALUES(remarks), entered_by = VALUES(entered_by)`,
        [scheduleId, positiveId(row.student_id), row.validatedScore, row.validatedGradeId,
          cleanText(row.remarks || "", "Remarks", 500, false), user.id],
      );
    }
    await connection.commit();
    return json(res, 200, { ok: true, saved: body.marks.length });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function marksheets(db, req, res, user, collegeId, examId = null) {
  const scope = await getTeacherScope(db, user);
  const filter = groupScope(scope, "e");
  const subjectFilter = scope?.has_subject && !scope.has_semester
    ? ` AND EXISTS (
       SELECT 1 FROM exam_schedules assigned_schedule
       JOIN exam_schedule_sections assigned_section ON assigned_section.schedule_id = assigned_schedule.id
       JOIN staff_subject_allocations assigned_subject ON assigned_subject.college_id = e.college_id
         AND assigned_subject.staff_id = ? AND assigned_subject.academic_year_id = e.academic_year_id
         AND assigned_subject.semester_id = e.semester_id AND assigned_subject.class_name = e.class_name
         AND assigned_subject.section = assigned_section.section
         AND assigned_subject.subject_id = assigned_schedule.subject_id AND assigned_subject.is_active = TRUE
       WHERE assigned_schedule.exam_id = e.id
     )`
    : "";
  const params = [
    collegeId, ...(examId ? [examId] : []), ...filter.params,
    ...(subjectFilter ? [scope.staff_id] : []),
  ];
  const [rows] = await db.execute(
    `SELECT e.id AS exam_id, e.name AS exam_name, e.class_name, es.section, e.is_published,
            es.marks_published, e.academic_year_id, ay.name AS academic_year,
            e.course_id, c.name AS course_name, e.degree_id, d.name AS degree_name,
            e.year_id, y.name AS year_name, e.semester_id, sm.name AS semester_name,
            COUNT(DISTINCT sc.id) AS schedule_count
     FROM exams e JOIN exam_sections es ON es.exam_id = e.id
     JOIN exam_schedules sc ON sc.exam_id = e.id
     JOIN exam_schedule_sections scheduled_section ON scheduled_section.schedule_id = sc.id
       AND scheduled_section.section = es.section
     JOIN academic_years ay ON ay.id = e.academic_year_id
     JOIN courses c ON c.id = e.course_id JOIN degrees d ON d.id = e.degree_id
     JOIN course_years y ON y.id = e.year_id JOIN semesters sm ON sm.id = e.semester_id
     WHERE e.college_id = ? AND e.is_published = TRUE ${examId ? "AND e.id = ?" : ""}${filter.sql}${subjectFilter}
     GROUP BY e.id, e.name, e.class_name, es.section, e.is_published, es.marks_published,
              e.academic_year_id, ay.name, e.course_id, c.name, e.degree_id, d.name,
              e.year_id, y.name, e.semester_id, sm.name
     ORDER BY ay.start_date DESC, e.name, es.section`,
    params,
  );
  const allowedGroups = scope
    ? new Map((await examGroups(db, collegeId, user)).map((group) => [groupKey(group), group.sections]))
    : null;
  return allowedGroups
    ? rows.filter((row) => allowedGroups.get(groupKey(row))?.includes(row.section))
    : rows;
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
      `SELECT e.name AS exam_name, sb.name AS subject_name, sc.exam_date, sc.session,
              TIME_FORMAT(sc.from_time, '%H:%i') AS from_time, TIME_FORMAT(sc.to_time, '%H:%i') AS to_time,
              c.name AS course_name, d.name AS degree_name, y.name AS year_name, sm.name AS semester_name
       FROM exams e JOIN exam_sections es ON es.exam_id = e.id AND es.section = ?
       JOIN exam_schedules sc ON sc.exam_id = e.id
       JOIN exam_schedule_sections ss ON ss.schedule_id = sc.id AND ss.section = es.section
       JOIN subjects sb ON sb.id = sc.subject_id
       JOIN courses c ON c.id = e.course_id JOIN degrees d ON d.id = e.degree_id
       JOIN course_years y ON y.id = e.year_id JOIN semesters sm ON sm.id = e.semester_id
       WHERE e.college_id = ? AND e.is_published = TRUE AND e.academic_year_id = ?
         AND e.semester_id = ? AND e.class_name = ?
       ORDER BY sc.exam_date, sc.from_time`,
      [student.section, collegeId, student.academic_year_id, student.semester_id, student.class_name],
    );
    return json(res, 200, { exams: rows });
  }
  const url = new URL(req.url, "http://localhost");
  const examId = positiveId(url.searchParams.get("exam_id"));
  const [[section]] = await db.execute(
    `SELECT e.id FROM exams e JOIN exam_sections es ON es.exam_id = e.id
     WHERE e.college_id = ? AND e.is_published = TRUE AND es.marks_published = TRUE
       AND es.section = ? AND e.academic_year_id = ? AND e.semester_id = ? AND e.class_name = ?
       ${examId ? "AND e.id = ?" : ""} ORDER BY e.name LIMIT 1`,
    examId
      ? [collegeId, student.section, student.academic_year_id, student.semester_id, student.class_name, examId]
      : [collegeId, student.section, student.academic_year_id, student.semester_id, student.class_name],
  );
  const [availableExams] = await db.execute(
    `SELECT e.id, e.name FROM exams e JOIN exam_sections es ON es.exam_id = e.id
     WHERE e.college_id = ? AND e.is_published = TRUE AND es.marks_published = TRUE
       AND es.section = ? AND e.academic_year_id = ? AND e.semester_id = ? AND e.class_name = ?
     ORDER BY e.name`,
    [collegeId, student.section, student.academic_year_id, student.semester_id, student.class_name],
  );
  if (!examId) return json(res, 200, { exams: availableExams, results: [], student });
  const [rows] = await db.execute(
    `SELECT sb.name AS subject_name, sc.total_marks, sc.pass_mark, m.score, m.grade_id,
            g.name AS grade_name, g.result AS grade_result, m.remarks,
            CASE WHEN sc.is_grade THEN g.result
                 WHEN m.score >= sc.pass_mark THEN 'Pass' ELSE 'Fail' END AS result
     FROM exam_marks m JOIN exam_schedules sc ON sc.id = m.schedule_id
     JOIN exam_schedule_sections ss ON ss.schedule_id = sc.id AND ss.section = ?
     JOIN exam_sections es ON es.exam_id = sc.exam_id AND es.section = ss.section AND es.marks_published = TRUE
     JOIN exams e ON e.id = sc.exam_id AND e.is_published = TRUE
     JOIN subjects sb ON sb.id = sc.subject_id LEFT JOIN grades g ON g.id = m.grade_id
     WHERE m.student_id = ? AND e.id = ? AND e.college_id = ?
     ORDER BY sc.exam_date, sc.from_time, sb.name`,
    [student.section, student.id, examId, collegeId],
  );
  const resultRows = rows.map((row) => ({ ...row, max_mark: row.total_marks, scored: row.score ?? row.grade_name }));
  const total = resultRows.reduce((sum, row) => sum + (Number(row.score) || 0), 0);
  const max = resultRows.reduce((sum, row) => sum + (Number(row.total_marks) || 0), 0);
  return json(res, 200, { exams: availableExams, results: resultRows, total, max, percentage: max ? (total / max) * 100 : null, selected_exam: section?.id || examId, student });
}

export async function handleExamRoutes(db, req, res, parts, method) {
  const resource = parts[0];
  if (!["groups", "grading-systems", "exams", "my-exams", "my-marksheet", "mark-sheets"].includes(resource)) return false;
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
  if (!id) {
    await examCollection(db, req, res, method, user, collegeId);
    return true;
  }
  if (method === "PUT") {
    await examCollection(db, req, res, method, user, collegeId, id);
    return true;
  }
  if (parts[2] === "schedules") {
    await scheduleRoute(db, req, res, id, method, user, collegeId);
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
      if (scope && !scope.has_semester) throw Object.assign(new Error("Only the class teacher or Administration can publish marks."), { status: 403 });
      if (scope && !(await allocatedSections(db, collegeId, scope, exam, [section])).includes(section)) {
        throw Object.assign(new Error("That section is outside your teacher allocation."), { status: 403 });
      }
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
