import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createSession } from "../lib/api.js";
import { getTeacherScope } from "../lib/allocations.js";
import { handleExamRoutes } from "../lib/exams.js";
import { handleAttendanceRoutes } from "../lib/attendance.js";
import { handleNotificationRoutes } from "../lib/notifications.js";
import { getStudentForUser } from "../lib/portal.js";

process.env.SESSION_SECRET = "test-session-secret-with-at-least-32-characters";
const schema = await readFile(new URL("../database/schema.sql", import.meta.url), "utf8");
const fullSchema = await readFile(new URL("../db.sql", import.meta.url), "utf8");
const attendanceMigration = await readFile(new URL("../database/upgrade-attendance-notifications.sql", import.meta.url), "utf8");
const examMigration = await readFile(new URL("../database/upgrade-exam-workflow.sql", import.meta.url), "utf8");

function response() {
  return {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    end(value) { this.body = JSON.parse(value); },
  };
}

test("non-administration accounts without a staff profile get no teacher scope", async () => {
  const db = {
    async execute(sql) {
      assert.match(sql, /FROM staff/);
      return [[]];
    },
  };

  assert.deepEqual(await getTeacherScope(db, { id: 21, college_id: 4, role_name: "Teacher" }), {
    staff_id: null,
    has_semester: false,
    has_subject: false,
  });
});

test("administration accounts retain college-wide scope", async () => {
  const db = { async execute() { throw new Error("Administration scope must not query staff allocations."); } };
  assert.equal(await getTeacherScope(db, { college_id: 4, role_name: "Administration" }), null);
});

test("parent-selected student context only returns a linked profile", async () => {
  const calls = [];
  const selectedStudent = { id: 8, parent_user_id: 42, student_user_id: null, status: "Active" };
  const db = {
    async execute(sql, params) {
      calls.push({ sql, params });
      return [[selectedStudent]];
    },
  };

  const student = await getStudentForUser(
    db,
    { headers: { "x-active-student-id": "8" } },
    { id: 42, college_id: 4 },
  );

  assert.equal(student.id, 8);
  assert.deepEqual(calls[0].params, [4, 42, 42, 8]);
  assert.match(calls[0].sql, /parent_user_id = \? OR student_user_id = \?/);
});

test("parent-selected student context rejects profiles not linked to the account", async () => {
  const db = { async execute() { return [[]]; } };
  await assert.rejects(
    getStudentForUser(
      db,
      { headers: { "x-active-student-id": "99" } },
      { id: 42, college_id: 4 },
    ),
    (error) => error.status === 403,
  );
});

test("schema includes the attendance, allocation, exam, and role landing-page tables", () => {
  for (const table of [
    "staff_semester_allocations", "staff_subject_allocations", "student_attendance",
    "staff_attendance", "grading_systems", "grades", "exams", "exam_schedules",
    "exam_marks",
  ]) {
    assert.match(schema, new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\(`));
  }
  assert.match(schema, /is_current BOOLEAN NOT NULL DEFAULT FALSE/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS notifications \(/);
  assert.match(schema, /landing_page_id BIGINT UNSIGNED NULL/);
});

test("root db.sql stays identical to the canonical fresh-install schema", () => {
  assert.equal(fullSchema, schema);
});

test("exam schema supports exam dates, draft mark submission, and grading points", () => {
  assert.match(schema, /exam_type VARCHAR\(80\) NOT NULL DEFAULT 'General'/);
  assert.match(schema, /start_date DATE NULL/);
  assert.match(schema, /end_date DATE NULL/);
  assert.match(schema, /marks_submitted BOOLEAN NOT NULL DEFAULT FALSE/);
  assert.match(schema, /grade_point DECIMAL\(4,2\) NOT NULL DEFAULT 0/);
  assert.match(schema, /description VARCHAR\(255\) NOT NULL DEFAULT ''/);
  assert.match(examMigration, /ADD COLUMN IF NOT EXISTS marks_submitted/);
});

test("attendance migration updates the actual page ordering column and tolerates a partial run", () => {
  assert.match(attendanceMigration, /ADD COLUMN IF NOT EXISTS is_current/);
  assert.match(attendanceMigration, /sort_order = 130/);
  assert.doesNotMatch(attendanceMigration, /sequence_order = 130/);
});

test("mark sheet listings only include published exams with section schedules", async () => {
  const token = createSession({ id: 21 });
  let listQuery = "";
  const db = {
    async execute(sql) {
      if (sql.includes("SELECT u.id, u.organization_id")) {
        return [[{
          id: 21, organization_id: 3, college_id: 4, username: "admin.demo",
          name: "College Administrator", email: "admin@example.test", role_id: 5,
          is_active: 1, must_change_password: 0, role_name: "Administration",
          is_system_admin: 0,
        }]];
      }
      if (sql.includes("SELECT 1 FROM roles_pages")) return [[{ allowed: 1 }]];
      if (sql.includes("SELECT e.id AS exam_id")) {
        listQuery = sql;
        return [[]];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const res = response();

  await handleExamRoutes(
    db,
    { headers: { cookie: `collegeerp_session=${token}` }, url: "/api", method: "GET" },
    res,
    ["mark-sheets"],
    "GET",
  );

  assert.equal(res.statusCode, 200);
  assert.match(listQuery, /e\.is_published = TRUE/);
  assert.match(listQuery, /JOIN exam_schedule_sections scheduled_section/);
});

test("exam academic options come from active academic masters, not student records", async () => {
  const token = createSession({ id: 21 });
  let groupQuery = "";
  const academicGroup = {
    academic_year_id: 7, academic_year: "2025-26", course_id: 2, course_name: "BSc",
    degree_id: 3, degree_name: "Computer Science", year_id: 4, year_name: "Year 1",
    semester_id: 5, semester_name: "Semester 1",
  };
  const db = {
    async execute(sql) {
      if (sql.includes("SELECT u.id, u.organization_id")) {
        return [[{
          id: 21, organization_id: 3, college_id: 4, username: "admin.demo",
          name: "College Administrator", email: "admin@example.test", role_id: 5,
          is_active: 1, must_change_password: 0, role_name: "Administration",
          is_system_admin: 0,
        }]];
      }
      if (sql.includes("SELECT 1 FROM roles_pages")) return [[{ allowed: 1 }]];
      if (sql.includes("FROM academic_years ay")) {
        groupQuery = sql;
        return [[academicGroup]];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const res = response();

  await handleExamRoutes(
    db,
    { headers: { cookie: `collegeerp_session=${token}` }, url: "/api", method: "GET" },
    res,
    ["groups"],
    "GET",
  );

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.groups, [academicGroup]);
  assert.match(groupQuery, /FROM academic_years ay/);
  assert.match(groupQuery, /sm\.is_active = TRUE/);
  assert.match(groupQuery, /c\.is_active = TRUE/);
  assert.doesNotMatch(groupQuery, /FROM students/);
});

test("exam creation stores an all-students scope without requiring class or section input", async () => {
  const token = createSession({ id: 21 });
  const writes = [];
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql, params) {
      writes.push({ sql, params });
      return sql.includes("INSERT INTO exams") ? [{ insertId: 99 }] : [{ affectedRows: 1 }];
    },
  };
  const db = {
    async execute(sql) {
      if (sql.includes("SELECT u.id, u.organization_id")) {
        return [[{
          id: 21, organization_id: 3, college_id: 4, username: "admin.demo",
          name: "College Administrator", email: "admin@example.test", role_id: 5,
          is_active: 1, must_change_password: 0, role_name: "Administration",
          is_system_admin: 0,
        }]];
      }
      if (sql.includes("SELECT 1 FROM roles_pages")) return [[{ allowed: 1 }]];
      if (sql.includes("SELECT s.id FROM semesters")) return [[{ id: 5 }]];
      throw new Error(`Unexpected SQL: ${sql}`);
    },
    async getConnection() { return connection; },
  };
  const res = response();

  await handleExamRoutes(
    db,
    {
      headers: { cookie: `collegeerp_session=${token}` },
      url: "/api/exams",
      method: "POST",
      body: {
        name: "Midterm", exam_type: "Internal", start_date: "2025-08-01", end_date: "2025-08-02",
        academic_year_id: 7, course_id: 2, degree_id: 3, year_id: 4, semester_id: 5,
        class_name: "Class A", section: "A",
      },
    },
    res,
    ["exams"],
    "POST",
  );

  assert.equal(res.statusCode, 201);
  assert.equal(writes.find(({ sql }) => sql.includes("INSERT INTO exams")).params[6], "*");
  const sectionInsert = writes.find(({ sql }) => sql.includes("INSERT INTO exam_sections"));
  assert.match(sectionInsert.sql, /VALUES \(\?, '\*'\)/);
  assert.deepEqual(sectionInsert.params, [99]);
});

test("staff mark sheet queries enforce subject-specific allocation", async () => {
  const token = createSession({ id: 21 });
  let listQuery = "";
  const db = {
    async execute(sql) {
      if (sql.includes("SELECT u.id, u.organization_id")) return [[{
        id: 21, organization_id: 3, college_id: 4, username: "staff.demo",
        name: "Staff", email: "staff@example.test", role_id: 6, is_active: 1,
        must_change_password: 0, role_name: "Teacher", is_system_admin: 0,
      }]];
      if (sql.includes("SELECT 1 FROM roles_pages")) return [[{ allowed: 1 }]];
      if (sql.includes("SELECT id FROM staff WHERE")) return [[{ id: 9 }]];
      if (sql.includes("FROM staff_semester_allocations WHERE")) {
        return [[{ semester_count: 1, subject_count: 1, semester_subject_count: 0 }]];
      }
      if (sql.includes("SELECT e.id AS exam_id")) {
        listQuery = sql;
        return [[]];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const res = response();

  await handleExamRoutes(
    db,
    { headers: { cookie: `collegeerp_session=${token}` }, url: "/api/mark-sheets", method: "GET" },
    res,
    ["mark-sheets"],
    "GET",
  );

  assert.equal(res.statusCode, 200);
  assert.match(listQuery, /assigned_subject\.subject_id = sc\.subject_id/);
  assert.match(listQuery, /staff_semester_subject_allocations assigned_semester_subject/);
  assert.match(listQuery, /scheduled_section\.section/);
});

test("staff mark sheet detail enforces the same allocated subject scope", async () => {
  const token = createSession({ id: 21 });
  let detailQuery = "";
  const db = {
    async execute(sql) {
      if (sql.includes("SELECT u.id, u.organization_id")) return [[{
        id: 21, organization_id: 3, college_id: 4, username: "staff.demo",
        name: "Staff", email: "staff@example.test", role_id: 6, is_active: 1,
        must_change_password: 0, role_name: "Teacher", is_system_admin: 0,
      }]];
      if (sql.includes("SELECT 1 FROM roles_pages")) return [[{ allowed: 1 }]];
      if (sql.includes("SELECT id FROM staff WHERE")) return [[{ id: 9 }]];
      if (sql.includes("FROM staff_semester_allocations WHERE")) {
        return [[{ semester_count: 1, subject_count: 1, semester_subject_count: 0 }]];
      }
      if (sql.includes("SELECT e.* FROM exams e")) return [[{
        id: 12, college_id: 4, name: "Midterm", exam_type: "Mid-Term",
        is_published: 1, academic_year_id: 7, semester_id: 8, class_name: "A",
      }]];
      if (sql.includes("SELECT section FROM exam_sections")) return [[{ section: "A" }]];
      if (sql.includes("SELECT s.id AS student_id")) {
        detailQuery = sql;
        return [[]];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const res = response();

  await handleExamRoutes(
    db,
    {
      headers: { cookie: `collegeerp_session=${token}` },
      url: "/api/exams/12/mark-sheet?section=A",
      method: "GET",
    },
    res,
    ["exams", "12", "mark-sheet"],
    "GET",
  );

  assert.equal(res.statusCode, 200);
  assert.match(detailQuery, /assigned_subject\.subject_id = sc\.subject_id/);
  assert.match(detailQuery, /assigned_semester_subject\.subject_id = sc\.subject_id/);
});

test("staff exam timetable lists published schedules only for assigned subjects", async () => {
  const token = createSession({ id: 21 });
  let timetableQuery = "";
  const db = {
    async execute(sql) {
      if (sql.includes("SELECT u.id, u.organization_id")) return [[{
        id: 21, organization_id: 3, college_id: 4, username: "staff.demo",
        name: "Staff", email: "staff@example.test", role_id: 6, is_active: 1,
        must_change_password: 0, role_name: "Teacher", is_system_admin: 0,
      }]];
      if (sql.includes("SELECT 1 FROM roles_pages")) return [[{ allowed: 1 }]];
      if (sql.includes("SELECT id FROM staff WHERE")) return [[{ id: 9 }]];
      if (sql.includes("FROM staff_semester_allocations WHERE")) {
        return [[{ semester_count: 1, subject_count: 1, semester_subject_count: 0 }]];
      }
      if (sql.includes("SELECT e.name AS exam_name")) {
        timetableQuery = sql;
        return [[]];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const res = response();

  await handleExamRoutes(
    db,
    { headers: { cookie: `collegeerp_session=${token}` }, url: "/api/exams/my-staff-exams", method: "GET" },
    res,
    ["my-staff-exams"],
    "GET",
  );

  assert.equal(res.statusCode, 200);
  assert.match(timetableQuery, /e\.is_published = TRUE/);
  assert.match(timetableQuery, /assigned_subject\.subject_id = sc\.subject_id/);
});

test("notification listings and read updates are scoped to the signed-in user and college", async () => {
  const token = createSession({ id: 21 });
  const calls = [];
  const db = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (sql.includes("SELECT u.id, u.organization_id")) return [[{
        id: 21, organization_id: 3, college_id: 4, username: "parent.demo",
        name: "Parent", email: "parent@example.test", role_id: 5, is_active: 1,
        must_change_password: 0, role_name: "Parent", is_system_admin: 0,
      }]];
      if (sql.startsWith("INSERT IGNORE INTO notifications")) return [{ affectedRows: 0 }];
      if (sql.includes("FROM notifications WHERE") && sql.includes("ORDER BY")) {
        return [[{ id: 7, title: "Student absence", is_read: 0 }]];
      }
      if (sql.includes("COUNT(*) AS unread_count")) return [[{ unread_count: 1 }]];
      if (sql.includes("UPDATE notifications")) return [{ affectedRows: 1 }];
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const getResponse = response();
  await handleNotificationRoutes(
    db,
    { headers: { cookie: `collegeerp_session=${token}` }, url: "/api/notifications", method: "GET" },
    getResponse,
    [],
    "GET",
  );
  assert.equal(getResponse.body.unread_count, 1);
  assert.deepEqual(calls.find((call) => call.sql.includes("FROM notifications WHERE") && call.sql.includes("ORDER BY")).params, [4, 21]);
  const reminderQueries = calls.filter((call) => call.sql.startsWith("INSERT IGNORE INTO notifications"));
  assert.equal(reminderQueries.length, 5);
  assert.ok(reminderQueries.some((call) => call.sql.includes("FROM exam_schedules")));
  assert.ok(reminderQueries.some((call) => call.sql.includes("FROM club_activities")));
  assert.ok(reminderQueries.some((call) => call.sql.includes("s.date_of_birth")));
  assert.ok(reminderQueries.some((call) => call.sql.includes("FROM classroom_work_items")));

  const readResponse = response();
  await handleNotificationRoutes(
    db,
    { headers: { cookie: `collegeerp_session=${token}` }, url: "/api/notifications/read", method: "POST", body: { notification_id: 7 } },
    readResponse,
    ["read"],
    "POST",
  );
  const update = calls.find((call) => call.sql.includes("UPDATE notifications"));
  assert.deepEqual(update.params, [7, 4, 21]);
});

test("student attendance cards group classes by semester and honor the selected academic year", async () => {
  const token = createSession({ id: 21 });
  let groupQuery = "";
  let groupParams = [];
  const db = {
    async execute(sql, params) {
      if (sql.includes("SELECT u.id, u.organization_id")) return [[{
        id: 21, organization_id: 3, college_id: 4, username: "admin.demo",
        name: "College Administrator", email: "admin@example.test", role_id: 5,
        is_active: 1, must_change_password: 0, role_name: "Administration",
        is_system_admin: 0,
      }]];
      if (sql.includes("FROM roles_pages rp")) return [[{ allowed: 1 }]];
      if (sql.includes("SELECT s.academic_year_id, ay.name AS academic_year")) {
        groupQuery = sql;
        groupParams = params;
        return [[{
          academic_year_id: 7, academic_year: "2025-26", start_date: "2025-06-01",
          end_date: "2026-05-31", course_name: "BSc", degree_name: "Computer Science",
          year_name: "Year 1", semester_name: "Semester 1", class_name: "Class A",
          section: "A", student_count: 24,
        }]];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const res = response();
  await handleAttendanceRoutes(
    db,
    { headers: { cookie: `collegeerp_session=${token}` }, url: "/api/attendance/student-groups?academic_year_id=7", method: "GET" },
    res,
    ["student-groups"],
    "GET",
  );
  assert.equal(res.body.groups[0].label, "BSc - Computer Science - Year 1 - Semester 1");
  assert.equal(res.body.groups[0].class_name, "Class A");
  assert.deepEqual(groupParams, [4, 7]);
  assert.match(groupQuery, /s\.academic_year_id = \?/);
  assert.match(groupQuery, /GROUP BY[^]*s\.class_name, s\.section/);
  assert.doesNotMatch(groupQuery, /s\.class_name <> ''|s\.section <> ''/);
});

test("staff attendance semester cards use allocated classes, not subject-only scopes", async () => {
  const token = createSession({ id: 31 });
  let groupQuery = "";
  const db = {
    async execute(sql) {
      if (sql.includes("SELECT u.id, u.organization_id")) return [[{
        id: 31, organization_id: 3, college_id: 4, username: "staff.demo",
        name: "Staff", email: "staff@example.test", role_id: 6,
        is_active: 1, must_change_password: 0, role_name: "Teacher",
        is_system_admin: 0,
      }]];
      if (sql.includes("FROM roles_pages rp")) return [[{ allowed: 1 }]];
      if (sql.includes("SELECT id FROM staff WHERE")) return [[{ id: 15 }]];
      if (sql.includes("SELECT\n       (SELECT COUNT(*) FROM staff_semester_allocations")) {
        return [[{ semester_count: 1, subject_count: 0, semester_subject_count: 0 }]];
      }
      if (sql.includes("SELECT s.academic_year_id, ay.name AS academic_year")) {
        groupQuery = sql;
        return [[{
          academic_year_id: 7, academic_year: "2025-26", start_date: "2025-06-01",
          end_date: "2026-05-31", course_name: "BSc", degree_name: "Computer Science",
          year_name: "Year 1", semester_name: "Semester 1", class_name: "Class A",
          section: "A", student_count: 24,
        }]];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const res = response();
  await handleAttendanceRoutes(
    db,
    { headers: { cookie: `collegeerp_session=${token}` }, url: "/api/attendance/staff-student-groups?academic_year_id=7", method: "GET" },
    res,
    ["staff-student-groups"],
    "GET",
  );
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.groups[0].class_name, "Class A");
  assert.match(groupQuery, /FROM staff_semester_allocations sa/);
  assert.doesNotMatch(groupQuery, /AND 1 = 0/);
});

test("staff attendance month view can list the whole active staff roster without a staff filter", async () => {
  const token = createSession({ id: 21 });
  let rosterQuery = "";
  const db = {
    async execute(sql) {
      if (sql.includes("SELECT u.id, u.organization_id")) return [[{
        id: 21, organization_id: 3, college_id: 4, username: "admin.demo",
        name: "College Administrator", email: "admin@example.test", role_id: 5,
        is_active: 1, must_change_password: 0, role_name: "Administration",
        is_system_admin: 0,
      }]];
      if (sql.includes("FROM roles_pages rp")) return [[{ allowed: 1 }]];
      if (sql.includes("SELECT id, start_date, end_date FROM academic_years")) {
        return [[{ id: 7, start_date: "2025-06-01", end_date: "2026-05-31" }]];
      }
      if (sql.includes("FROM staff st LEFT JOIN staff_attendance")) {
        rosterQuery = sql;
        return [[]];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const res = response();
  await handleAttendanceRoutes(
    db,
    {
      headers: { cookie: `collegeerp_session=${token}` },
      url: "/api/attendance/staff-records?month=2025-08&academic_year_id=7",
      method: "GET",
    },
    res,
    ["staff-records"],
    "GET",
  );
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.records, []);
  assert.match(rosterQuery, /LEFT JOIN staff_attendance/);
  assert.match(rosterQuery, /st\.is_active = TRUE/);
});

test("staff monthly report includes active staff with zero attendance and keeps their totals at zero", async () => {
  const token = createSession({ id: 21 });
  let reportQuery = "";
  const db = {
    async execute(sql) {
      if (sql.includes("SELECT u.id, u.organization_id")) return [[{
        id: 21, organization_id: 3, college_id: 4, username: "admin.demo",
        name: "College Administrator", email: "admin@example.test", role_id: 5,
        is_active: 1, must_change_password: 0, role_name: "Administration",
        is_system_admin: 0,
      }]];
      if (sql.includes("FROM roles_pages rp")) return [[{ allowed: 1 }]];
      if (sql.includes("SELECT id, start_date, end_date FROM academic_years")) {
        return [[{ id: 7, start_date: "2025-06-01", end_date: "2026-05-31" }]];
      }
      if (sql.includes("SELECT st.id AS staff_id")) {
        reportQuery = sql;
        return [[{
          staff_id: 8, month: null, total_days: 0, present: 0, absent: 0, od: 0,
          full_days: 0, half_days: 0, late_attendance: 0, early_attendance: 0,
        }]];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const res = response();
  await handleAttendanceRoutes(
    db,
    {
      headers: { cookie: `collegeerp_session=${token}` },
      url: "/api/attendance/staff-report?academic_year_id=7",
      method: "GET",
    },
    res,
    ["staff-report"],
    "GET",
  );
  assert.equal(res.body.rows[0].total_days, 0);
  assert.match(reportQuery, /LEFT JOIN staff_attendance/);
  assert.match(reportQuery, /COUNT\(a\.id\) AS total_days/);
});
