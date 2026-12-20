import { json, positiveId, readBody, requirePage } from "./api.js";

function invalid(message) {
  return Object.assign(new Error(message), { status: 400 });
}

function selectedIds(value) {
  if (!Array.isArray(value) || value.length > 1000) throw invalid("Choose a valid subject list.");
  const ids = value.map(positiveId);
  if (ids.some((id) => !id)) throw invalid("Choose valid subjects.");
  return [...new Set(ids)];
}

function selectedSubjectPairs(value) {
  if (!Array.isArray(value) || value.length > 5000) throw invalid("Choose a valid subject list.");
  const pairs = value.map((item) => {
    const semesterId = positiveId(item?.semester_id);
    const subjectId = positiveId(item?.subject_id);
    if (!semesterId || !subjectId) throw invalid("Choose valid semester subjects.");
    return { semester_id: semesterId, subject_id: subjectId };
  });
  return [...new Map(pairs.map((item) => [`${item.semester_id}:${item.subject_id}`, item])).values()];
}

async function activeAcademicYear(db, collegeId, academicYearId) {
  const [[row]] = await db.execute(
    "SELECT id FROM academic_years WHERE id = ? AND college_id = ? AND is_active = TRUE",
    [academicYearId, collegeId],
  );
  if (!row) throw invalid("Choose an active academic year in this college.");
}

async function activeSemester(db, collegeId, semesterId) {
  const [[row]] = await db.execute(
    `SELECT id FROM semesters WHERE id = ? AND college_id = ? AND is_active = TRUE`,
    [semesterId, collegeId],
  );
  if (!row) throw invalid("Choose an active semester in this college.");
}

async function activeStaff(db, collegeId, staffId) {
  const [[row]] = await db.execute(
    "SELECT id FROM staff WHERE id = ? AND college_id = ? AND is_active = TRUE",
    [staffId, collegeId],
  );
  if (!row) throw invalid("Choose an active staff member in this college.");
}

async function saveTransaction(db, execute) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const result = await execute(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function semesterSubjectsRoute(db, req, res, method, user) {
  const url = new URL(req.url, "http://localhost");
  if (method === "GET") {
    const semesterId = positiveId(url.searchParams.get("semester_id"));
    const academicYearId = positiveId(url.searchParams.get("academic_year_id"));
    if (!semesterId || !academicYearId) throw invalid("Choose an academic year and semester.");
    await activeAcademicYear(db, user.college_id, academicYearId);
    await activeSemester(db, user.college_id, semesterId);
    const [rows] = await db.execute(
      `SELECT s.id, s.code, s.name, r.name AS regulation_name,
              IF(ss.id IS NULL, FALSE, TRUE) AS is_selected
       FROM subjects s
       LEFT JOIN regulations r ON r.id = s.regulation_id AND r.college_id = s.college_id
       LEFT JOIN semester_subjects ss
         ON ss.college_id = s.college_id AND ss.academic_year_id = ?
        AND ss.semester_id = ? AND ss.subject_id = s.id
       WHERE s.college_id = ? AND s.is_active = TRUE
       ORDER BY s.code, s.name`,
      [academicYearId, semesterId, user.college_id],
    );
    return json(res, 200, { subjects: rows });
  }
  if (method !== "POST") return json(res, 405, { error: "Unsupported semester subject operation." });

  const body = await readBody(req);
  const academicYearId = positiveId(body.academic_year_id);
  const semesterId = positiveId(body.semester_id);
  if (!academicYearId || !semesterId) throw invalid("Choose an academic year and semester.");
  const subjectIds = selectedIds(body.subject_ids);

  await saveTransaction(db, async (connection) => {
    await activeAcademicYear(connection, user.college_id, academicYearId);
    await activeSemester(connection, user.college_id, semesterId);
    if (subjectIds.length) {
      const placeholders = subjectIds.map(() => "?").join(", ");
      const [rows] = await connection.execute(
        `SELECT id FROM subjects WHERE college_id = ? AND is_active = TRUE AND id IN (${placeholders})`,
        [user.college_id, ...subjectIds],
      );
      if (rows.length !== subjectIds.length) throw invalid("One or more subjects are not active in this college.");
    }
    await connection.execute(
      "DELETE FROM semester_subjects WHERE college_id = ? AND academic_year_id = ? AND semester_id = ?",
      [user.college_id, academicYearId, semesterId],
    );
    for (const subjectId of subjectIds) {
      await connection.execute(
        "INSERT INTO semester_subjects (college_id, academic_year_id, semester_id, subject_id) VALUES (?, ?, ?, ?)",
        [user.college_id, academicYearId, semesterId, subjectId],
      );
    }
    await connection.execute(
      `DELETE FROM staff_semester_subject_allocations
       WHERE college_id = ? AND academic_year_id = ? AND semester_id = ?
         AND NOT EXISTS (
           SELECT 1 FROM semester_subjects ss
           WHERE ss.college_id = staff_semester_subject_allocations.college_id
             AND ss.academic_year_id = staff_semester_subject_allocations.academic_year_id
             AND ss.semester_id = staff_semester_subject_allocations.semester_id
             AND ss.subject_id = staff_semester_subject_allocations.subject_id
         )`,
      [user.college_id, academicYearId, semesterId],
    );
  });
  return json(res, 200, { ok: true, subject_count: subjectIds.length });
}

async function staffSubjectsRoute(db, req, res, method, user) {
  const url = new URL(req.url, "http://localhost");
  if (method === "GET") {
    const staffId = positiveId(url.searchParams.get("staff_id"));
    const academicYearId = positiveId(url.searchParams.get("academic_year_id"));
    if (!staffId || !academicYearId) throw invalid("Choose a staff member and academic year.");
    await activeStaff(db, user.college_id, staffId);
    await activeAcademicYear(db, user.college_id, academicYearId);
    const [rows] = await db.execute(
      `SELECT ss.semester_id, sm.name AS semester_name, sm.course_id, c.name AS course_name,
              sm.degree_id, d.name AS degree_name, sm.year_id, y.name AS year_name,
              s.id AS subject_id, s.code AS subject_code, s.name AS subject_name,
              r.name AS regulation_name,
              IF(sa.id IS NULL, FALSE, TRUE) AS is_selected
       FROM semester_subjects ss
       JOIN semesters sm ON sm.id = ss.semester_id AND sm.college_id = ss.college_id AND sm.is_active = TRUE
       JOIN courses c ON c.id = sm.course_id AND c.college_id = ss.college_id
       JOIN degrees d ON d.id = sm.degree_id AND d.college_id = ss.college_id
       JOIN course_years y ON y.id = sm.year_id AND y.college_id = ss.college_id
       JOIN subjects s ON s.id = ss.subject_id AND s.college_id = ss.college_id AND s.is_active = TRUE
       LEFT JOIN regulations r ON r.id = s.regulation_id AND r.college_id = ss.college_id
       LEFT JOIN staff_semester_subject_allocations sa
         ON sa.college_id = ss.college_id AND sa.staff_id = ? AND sa.academic_year_id = ss.academic_year_id
        AND sa.semester_id = ss.semester_id AND sa.subject_id = ss.subject_id AND sa.is_active = TRUE
       WHERE ss.college_id = ? AND ss.academic_year_id = ?
       ORDER BY c.name, d.name, y.name, sm.name, s.code, s.name`,
      [staffId, user.college_id, academicYearId],
    );
    return json(res, 200, { subjects: rows });
  }
  if (method !== "POST") return json(res, 405, { error: "Unsupported staff subject operation." });

  const body = await readBody(req);
  const staffId = positiveId(body.staff_id);
  const academicYearId = positiveId(body.academic_year_id);
  if (!staffId || !academicYearId) throw invalid("Choose a staff member and academic year.");
  const subjects = selectedSubjectPairs(body.subjects);

  await saveTransaction(db, async (connection) => {
    await activeStaff(connection, user.college_id, staffId);
    await activeAcademicYear(connection, user.college_id, academicYearId);
    if (subjects.length) {
      const checks = subjects.map(() => "(semester_id = ? AND subject_id = ?)").join(" OR ");
      const values = subjects.flatMap((item) => [item.semester_id, item.subject_id]);
      const [rows] = await connection.execute(
        `SELECT ss.semester_id, ss.subject_id FROM semester_subjects ss
         JOIN semesters sm ON sm.id = ss.semester_id AND sm.college_id = ss.college_id AND sm.is_active = TRUE
         JOIN subjects s ON s.id = ss.subject_id AND s.college_id = ss.college_id AND s.is_active = TRUE
         WHERE ss.college_id = ? AND ss.academic_year_id = ? AND (${checks})`,
        [user.college_id, academicYearId, ...values],
      );
      if (rows.length !== subjects.length) throw invalid("One or more subjects are not allocated to a semester for this academic year.");
    }
    await connection.execute(
      "DELETE FROM staff_semester_subject_allocations WHERE college_id = ? AND staff_id = ? AND academic_year_id = ?",
      [user.college_id, staffId, academicYearId],
    );
    for (const item of subjects) {
      await connection.execute(
        `INSERT INTO staff_semester_subject_allocations
           (college_id, staff_id, academic_year_id, semester_id, subject_id)
         VALUES (?, ?, ?, ?, ?)`,
        [user.college_id, staffId, academicYearId, item.semester_id, item.subject_id],
      );
    }
  });
  return json(res, 200, { ok: true, subject_count: subjects.length });
}

async function semesterStaffRolesRoute(db, req, res, method, user) {
  const url = new URL(req.url, "http://localhost");
  if (method === "GET") {
    const academicYearId = positiveId(url.searchParams.get("academic_year_id"));
    if (!academicYearId) throw invalid("Choose an academic year.");
    await activeAcademicYear(db, user.college_id, academicYearId);
    const [rows] = await db.execute(
      `SELECT sm.id AS semester_id, sm.name AS semester_name,
              c.name AS course_name, d.name AS degree_name, y.name AS year_name,
              roles.incharge_staff_id,
              CONCAT_WS(' ', ic.first_name, ic.last_name) AS incharge_name,
              roles.placement_coordinator_staff_id,
              CONCAT_WS(' ', pc.first_name, pc.last_name) AS placement_coordinator_name
       FROM semesters sm
       JOIN courses c ON c.id = sm.course_id AND c.college_id = sm.college_id
       JOIN degrees d ON d.id = sm.degree_id AND d.college_id = sm.college_id
       JOIN course_years y ON y.id = sm.year_id AND y.college_id = sm.college_id
       LEFT JOIN semester_staff_roles roles
         ON roles.college_id = sm.college_id AND roles.academic_year_id = ?
        AND roles.semester_id = sm.id
       LEFT JOIN staff ic ON ic.id = roles.incharge_staff_id AND ic.college_id = sm.college_id
       LEFT JOIN staff pc ON pc.id = roles.placement_coordinator_staff_id AND pc.college_id = sm.college_id
       WHERE sm.college_id = ? AND sm.is_active = TRUE
       ORDER BY c.name, d.name, y.name, sm.name`,
      [academicYearId, user.college_id],
    );
    return json(res, 200, { semesters: rows });
  }
  if (method !== "POST") return json(res, 405, { error: "Unsupported semester staff operation." });

  const body = await readBody(req);
  const academicYearId = positiveId(body.academic_year_id);
  const semesterId = positiveId(body.semester_id);
  const role = body.role;
  const column = role === "incharge" ? "incharge_staff_id"
    : role === "placement_coordinator" ? "placement_coordinator_staff_id" : null;
  if (!academicYearId || !semesterId || !column) throw invalid("Choose a valid semester responsibility.");
  if (!Object.prototype.hasOwnProperty.call(body, "staff_id")) {
    throw invalid("Provide a staff member or null to clear the assignment.");
  }
  const staffId = body.staff_id === null ? null : positiveId(body.staff_id);
  if (body.staff_id !== null && !staffId) throw invalid("Choose a valid staff member.");

  await saveTransaction(db, async (connection) => {
    await activeAcademicYear(connection, user.college_id, academicYearId);
    await activeSemester(connection, user.college_id, semesterId);
    if (staffId) await activeStaff(connection, user.college_id, staffId);
    await connection.execute(
      `INSERT INTO semester_staff_roles
         (college_id, academic_year_id, semester_id, ${column})
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE ${column} = VALUES(${column})`,
      [user.college_id, academicYearId, semesterId, staffId],
    );
  });
  return json(res, 200, { ok: true });
}

export async function handleAcademicAssignmentRoutes(db, req, res, parts, method) {
  const handlers = {
    "semester-subjects": {
      pages: ["semester", "semester-subject-allocation"],
      run: semesterSubjectsRoute,
    },
    "staff-subjects": {
      pages: ["staffs", "staff-subject-allocation"],
      run: staffSubjectsRoute,
    },
    "semester-staff-roles": {
      pages: ["staff-sem-allocation"],
      run: semesterStaffRolesRoute,
    },
  };
  const config = handlers[parts[0]];
  if (!config) return false;
  const user = await requirePage(req, res, db, config.pages);
  if (!user) return true;
  if (!user.college_id) return json(res, 403, { error: "Academic assignments are available only to college accounts." }), true;
  await config.run(db, req, res, method, user);
  return true;
}
