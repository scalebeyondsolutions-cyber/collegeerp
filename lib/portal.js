import { json, positiveId, requireUser } from "./api.js";

export async function getStudentForUser(db, req, user) {
  const requestedId = positiveId(req.headers["x-active-student-id"]);
  const clauses = ["college_id = ?"];
  const params = [user.college_id];
  if (requestedId) {
    clauses.push("(parent_user_id = ? OR student_user_id = ?)");
    params.push(user.id, user.id);
    clauses.push("id = ?");
    params.push(requestedId);
  } else {
    clauses.push("student_user_id = ?");
    params.push(user.id);
  }
  const [[student]] = await db.execute(
    `SELECT id, college_id, student_user_id, parent_user_id, student_no, name, email,
            class_name, section, academic_year_id, course_id, degree_id, course_year_id, semester_id
     FROM students WHERE ${clauses.join(" AND ")} AND status = 'Active' LIMIT 1`,
    params,
  );
  if (student) return student;
  if (requestedId) {
    throw Object.assign(new Error("That student is not linked to this account."), { status: 403 });
  }
  const [[parent]] = await db.execute(
    "SELECT id FROM students WHERE college_id = ? AND parent_user_id = ? AND status = 'Active' LIMIT 1",
    [user.college_id, user.id],
  );
  if (parent) throw Object.assign(new Error("Choose a student before opening the student portal."), { status: 409 });
  throw Object.assign(new Error("Your student profile is not linked to this account."), { status: 404 });
}

export async function handlePortalRoutes(db, req, res, parts, method) {
  if (parts[0] !== "students" || method !== "GET") return false;
  const user = await requireUser(req, res, db);
  if (!user) return true;
  if (!user.college_id) return json(res, 403, { error: "Student switching is available only to college accounts." }), true;
  const [rows] = await db.execute(
    `SELECT s.id, s.student_no, s.name, s.first_name, s.last_name, s.image_data_url,
            c.name AS course_name, d.name AS degree_name, y.name AS year_name, sm.name AS semester_name
     FROM students s
     LEFT JOIN courses c ON c.id = s.course_id
     LEFT JOIN degrees d ON d.id = s.degree_id
     LEFT JOIN course_years y ON y.id = s.course_year_id
     LEFT JOIN semesters sm ON sm.id = s.semester_id
     WHERE s.college_id = ? AND s.parent_user_id = ? AND s.status = 'Active'
     ORDER BY s.first_name, s.last_name, s.name`,
    [user.college_id, user.id],
  );
  return json(res, 200, { students: rows.map((row) => ({ ...row, id: Number(row.id) })) }), true;
}
