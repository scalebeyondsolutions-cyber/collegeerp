import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createSession } from "../lib/api.js";
import { handleAcademicRoutes } from "../lib/academic.js";
import { handleProfileRoutes } from "../lib/profiles.js";

process.env.SESSION_SECRET = "test-session-secret-with-at-least-32-characters";
const schema = await readFile(new URL("../database/schema.sql", import.meta.url), "utf8");

function response() {
  return {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    end(value) { this.body = JSON.parse(value); },
  };
}

function request(body = {}) {
  const token = createSession({ id: 12 });
  return { headers: { cookie: `collegeerp_session=${token}` }, url: "/api", method: "GET", body };
}

function authorizedDb(execute) {
  return {
    calls: [],
    async execute(sql, params = []) {
      this.calls.push({ sql, params });
      if (sql.includes("SELECT u.id, u.organization_id")) {
        return [[{
          id: 12, organization_id: 3, college_id: 9, username: "admin.demo",
          name: "College Administrator", email: "admin@example.test", role_id: 5,
          is_active: 1, must_change_password: 0, role_name: "Administration",
          is_system_admin: 0,
        }]];
      }
      if (sql.includes("SELECT 1 FROM roles_pages")) return [[{ allowed: 1 }]];
      return execute(sql, params);
    },
  };
}

test("academic catalog lists are college-scoped and return a 25-row page", async () => {
  const db = authorizedDb((sql) => {
    if (sql.includes("COUNT(*) AS total")) return [[{ total: 1 }]];
    if (sql.includes("FROM departments d")) return [[{ id: 2, name: "Science", type: "Academic", is_active: 1 }]];
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  const res = response();

  await handleAcademicRoutes(db, request(), res, ["departments"], "GET");

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.departments[0].name, "Science");
  assert.equal(res.body.page_size, 25);
  const listCall = db.calls.find(({ sql }) => sql.includes("FROM departments d"));
  assert.match(listCall.sql, /d\.college_id = \?/);
  assert.deepEqual(listCall.params, [9]);
});

test("department creation rejects unsupported types before inserting", async () => {
  let inserted = false;
  const db = authorizedDb((sql) => {
    if (sql.startsWith("INSERT INTO departments")) inserted = true;
    return [{ insertId: 1 }];
  });
  await assert.rejects(
    handleAcademicRoutes(
      db,
      { ...request({ name: "Science", type: "Other" }), method: "POST" },
      response(),
      ["departments"],
      "POST",
    ),
    (error) => error.status === 400,
  );
  assert.equal(inserted, false);
});

test("setting an academic year as current is transactional and unsets the prior selection", async () => {
  const operations = [];
  const db = authorizedDb(() => { throw new Error("Academic year update should use its transaction."); });
  db.getConnection = async () => ({
    async beginTransaction() { operations.push("begin"); },
    async execute(sql, params) {
      operations.push({ sql, params });
      return sql.startsWith("INSERT") ? [{ insertId: 18 }] : [{ affectedRows: 1 }];
    },
    async commit() { operations.push("commit"); },
    async rollback() { operations.push("rollback"); },
    release() {},
  });
  const res = response();
  await handleAcademicRoutes(
    db,
    {
      ...request({
        code: "2025-26", name: "2025-26", start_date: "2025-06-01", end_date: "2026-05-31",
        is_active: true, is_current: true,
      }),
      method: "POST",
    },
    res,
    ["academic-years"],
    "POST",
  );
  assert.equal(res.statusCode, 201);
  assert.equal(operations[0], "begin");
  assert.match(operations[1].sql, /UPDATE academic_years SET is_current = FALSE WHERE college_id = \?/);
  assert.match(operations[2].sql, /INSERT INTO academic_years/);
  assert.equal(operations[3], "commit");
});

test("the current academic year cannot be cleared without selecting a replacement", async () => {
  const db = authorizedDb((sql) => {
    if (sql.includes("SELECT is_current FROM academic_years")) return [[{ is_current: 1 }]];
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  await assert.rejects(
    handleAcademicRoutes(
      db,
      {
        ...request({
          code: "2025-26", name: "2025-26", start_date: "2025-06-01", end_date: "2026-05-31",
          is_active: true, is_current: false,
        }),
        method: "PUT",
      },
      response(),
      ["academic-years", "18"],
      "PUT",
    ),
    (error) => error.status === 400,
  );
});

test("master data lists seed all requested dropdown definitions for the college", async () => {
  const inserted = [];
  const db = authorizedDb((sql, params) => {
    if (sql.startsWith("INSERT IGNORE INTO meta_data")) {
      inserted.push(params[1]);
      return [{ affectedRows: 1 }];
    }
    if (sql.includes("FROM meta_data m LEFT JOIN")) return [[], []];
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  const res = response();

  await handleAcademicRoutes(db, request(), res, ["meta-data"], "GET");

  for (const name of [
    "Title", "Gender", "Maritial Status", "Blood Group", "Employee Category",
    "Religion", "Designation", "Department", "Employment Status", "Mode of Employment",
    "Subject Type", "Religion Values", "Admission Status", "Fee Category",
  ]) {
    assert.ok(inserted.includes(name), `Missing default master data: ${name}`);
  }
  assert.ok(db.calls.filter(({ sql }) => sql.startsWith("INSERT IGNORE INTO meta_data")).every(({ params }) => params[0] === 9));
  assert.equal(res.statusCode, 200);
});

test("academic schema contains the requested catalogs, profile tables, and pages", () => {
  for (const table of [
    "departments", "degrees", "course_years", "semesters", "academic_years",
    "academic_batches", "regulations", "holidays", "meta_data_values", "subjects",
    "staff_experience", "staff_education",
  ]) {
    assert.match(schema, new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\(`));
  }
  for (const slug of ["academic-year", "academic-batch", "regulation", "holidays", "subjects"]) {
    assert.match(schema, new RegExp(`'${slug}'`));
  }
});

test("student list search and class/section filters stay tenant-scoped and paginated", async () => {
  const calls = [];
  const token = createSession({ id: 12 });
  const db = {
    async execute(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes("SELECT u.id, u.organization_id")) {
        return [[{
          id: 12, organization_id: 3, college_id: 9, username: "admin.demo",
          name: "College Administrator", email: "admin@example.test", role_id: 5,
          is_active: 1, must_change_password: 0, role_name: "Administration",
          is_system_admin: 0,
        }]];
      }
      if (sql.includes("SELECT 1 FROM roles_pages")) return [[{ allowed: 1 }]];
      if (sql.includes("COUNT(*) AS total")) return [[{ total: 26 }]];
      if (sql.includes("SELECT s.*")) return [[]];
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const res = response();

  await handleProfileRoutes(
    db,
    {
      headers: { cookie: `collegeerp_session=${token}` },
      url: "/api?search=Jane%20Doe&page=2&class_name=Year%201&section=A",
    },
    res,
    ["students"],
    "GET",
  );

  const listCall = calls.find(({ sql }) => sql.includes("SELECT s.*"));
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.page, 2);
  assert.equal(res.body.page_size, 25);
  assert.match(listCall.sql, /s\.college_id = \?/);
  assert.match(listCall.sql, /s\.class_name = \?/);
  assert.match(listCall.sql, /s\.section = \?/);
  assert.match(listCall.sql, /LIMIT 25 OFFSET 25$/);
  assert.deepEqual(listCall.params.slice(-2), ["Year 1", "A"]);
});

test("student list returns course, degree, and year names for the requested columns", async () => {
  let listQuery = "";
  const db = authorizedDb((sql) => {
    if (sql.includes("COUNT(*) AS total")) return [[{ total: 1 }]];
    if (sql.includes("SELECT s.*")) {
      listQuery = sql;
      return [[{
        id: 8, student_no: "STU-08", display_name: "Alex Student", course_name: "Science",
        degree_name: "BSc", year_name: "Year 1", mobile_no: "1234567890",
      }]];
    }
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  const res = response();

  await handleProfileRoutes(
    db,
    { ...request(), url: "/api?search=Alex&page=1" },
    res,
    ["students"],
    "GET",
  );

  assert.equal(res.statusCode, 200);
  assert.match(listQuery, /c\.name AS course_name/);
  assert.match(listQuery, /d\.name AS degree_name/);
  assert.match(listQuery, /cy\.name AS year_name/);
  assert.match(listQuery, /LEFT JOIN courses c/);
  assert.match(listQuery, /LEFT JOIN degrees d/);
  assert.match(listQuery, /LEFT JOIN course_years cy/);
  assert.equal(res.body.students[0].course_name, "Science");
});

test("View Students search and academic filters return 30 tenant-scoped cards", async () => {
  const calls = [];
  const db = authorizedDb((sql, params = []) => {
    calls.push({ sql, params });
    if (sql.includes("COUNT(*) AS total")) return [[{ total: 31 }]];
    if (sql.includes("SELECT s.*")) return [[{ id: 8, student_no: "STU-08" }]];
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  const res = response();

  await handleProfileRoutes(
    db,
    {
      ...request(),
      url: "/api?view=1&page=2&search=parent%20phone&course_id=4&degree_id=5&year_id=6&semester_id=7&academic_year_id=8",
    },
    res,
    ["students"],
    "GET",
  );

  const listCall = calls.find(({ sql }) => sql.includes("SELECT s.*"));
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.page_size, 30);
  assert.match(listCall.sql, /s\.father_mobile_no LIKE \?/);
  assert.match(listCall.sql, /s\.mother_mobile_no LIKE \?/);
  assert.match(listCall.sql, /s\.guardian_mobile_no LIKE \?/);
  assert.match(listCall.sql, /s\.course_id = \?/);
  assert.match(listCall.sql, /s\.degree_id = \?/);
  assert.match(listCall.sql, /s\.course_year_id = \?/);
  assert.match(listCall.sql, /s\.semester_id = \?/);
  assert.match(listCall.sql, /s\.academic_year_id = \?/);
  assert.match(listCall.sql, /LIMIT 30 OFFSET 30$/);
  assert.deepEqual(listCall.params.slice(-5), [4, 5, 6, 7, 8]);
  assert.deepEqual(db.calls.find(({ sql }) => sql.includes("SELECT 1 FROM roles_pages")).params.slice(1, 2), ["view-students"]);
});

test("student dashboard returns tenant-scoped details, published records, and linked siblings", async () => {
  const calls = [];
  const db = authorizedDb((sql, params = []) => {
    calls.push({ sql, params });
    if (sql.includes("FROM students s") && sql.includes("WHERE s.id = ?")) {
      return [[{ id: 8, college_id: 9, parent_user_id: 21, student_no: "STU-08" }]];
    }
    if (sql.includes("COUNT(*) AS total_days")) return [[{ total_days: 2, attended_days: 1 }]];
    if (sql.includes("FROM student_attendance")) return [[{ attendance_date: "2025-01-03", status: "Present" }]];
    if (sql.includes("FROM exam_marks m")) return [[{ exam_name: "Midterm", subject_name: "Maths" }]];
    if (sql.includes("FROM club_activities a")) return [[{ activity_name: "Robotics workshop" }]];
    if (sql.includes("FROM club_achievements a")) return [[{ title: "First prize" }]];
    if (sql.includes("s.parent_user_id = ?")) return [[{ id: 9, student_no: "STU-09" }]];
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  const res = response();

  await handleProfileRoutes(
    db,
    { ...request(), url: "/api/academic/students/8/dashboard" },
    res,
    ["students", "8", "dashboard"],
    "GET",
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.student.student_no, "STU-08");
  assert.equal(res.body.attendance[0].status, "Present");
  assert.equal(res.body.attendance_summary.percentage, 50);
  assert.equal(res.body.marks[0].exam_name, "Midterm");
  assert.equal(res.body.siblings[0].student_no, "STU-09");
  assert.equal(res.body.club_activities.records[0].activity_name, "Robotics workshop");
  assert.equal(res.body.club_achievements.records[0].title, "First prize");
  assert.equal(res.body.fees.configured, false);
  const detailCall = calls.find(({ sql }) => sql.includes("WHERE s.id = ?"));
  assert.deepEqual(detailCall.params, [8, 9]);
  assert.match(calls.find(({ sql }) => sql.includes("FROM exam_marks m")).sql, /section\.marks_published = TRUE/);
  assert.deepEqual(db.calls.find(({ sql }) => sql.includes("SELECT 1 FROM roles_pages")).params.slice(1, 2), ["view-students"]);
});

test("staff profile listing only queries columns present on the staff table", async () => {
  const calls = [];
  const token = createSession({ id: 12 });
  const db = {
    async execute(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes("SELECT u.id, u.organization_id")) {
        return [[{
          id: 12, organization_id: 3, college_id: 9, username: "admin.demo",
          name: "College Administrator", email: "admin@example.test", role_id: 5,
          is_active: 1, must_change_password: 0, role_name: "Administration",
          is_system_admin: 0,
        }]];
      }
      if (sql.includes("SELECT 1 FROM roles_pages")) return [[{ allowed: 1 }]];
      if (sql.includes("COUNT(*) AS total")) return [[{ total: 0 }]];
      if (sql.includes("SELECT s.*")) return [[]];
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const res = response();

  await handleProfileRoutes(
    db,
    { headers: { cookie: `collegeerp_session=${token}` }, url: "/api", method: "GET" },
    res,
    ["staff"],
    "GET",
  );

  const listCall = calls.find(({ sql }) => sql.includes("SELECT s.*"));
  assert.equal(res.statusCode, 200);
  assert.match(listCall.sql, /FROM staff s/);
  assert.doesNotMatch(listCall.sql, /s\.name/);
});

test("student profile can link an existing parent user without creating another login", async () => {
  const calls = [];
  const db = authorizedDb(() => { throw new Error("Unexpected top-level query"); });
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes("SELECT id, name, username, email FROM users")) {
        return [[{ id: 45, name: "Jane Parent", username: "jparent", email: "parent@example.test" }]];
      }
      if (sql.startsWith("INSERT INTO students")) return [{ insertId: 27 }];
      throw new Error(`Unexpected connection SQL: ${sql}`);
    },
  };
  db.getConnection = async () => connection;
  const res = response();

  await handleProfileRoutes(
    db,
    {
      ...request({
        student_no: "STU-27", first_name: "Alex", last_name: "Student",
        is_parent_portal: true, is_student_portal: false,
        link_existing: true, linked_user_id: "45",
      }),
      method: "POST",
    },
    res,
    ["students"],
    "POST",
  );

  const insert = calls.find(({ sql }) => sql.startsWith("INSERT INTO students"));
  const columns = insert.sql.match(/INSERT INTO students \(college_id, ([^)]+)\)/)[1].split(", ");
  assert.equal(res.statusCode, 201);
  assert.equal(calls.some(({ sql }) => sql.startsWith("INSERT INTO users")), false);
  assert.equal(insert.params[columns.indexOf("parent_user_id") + 1], 45);
  assert.equal(insert.params[columns.indexOf("is_parent_portal") + 1], 1);
});

test("editing a student persists status and treats unchanged rows as successful updates", async () => {
  const calls = [];
  const db = authorizedDb(() => []);
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes("SELECT s.*") && sql.includes("FROM students s")) {
        return [[{ id: 7, student_no: "STU-7", first_name: "Alex", last_name: "Student", status: "Active" }]];
      }
      if (sql.startsWith("UPDATE students SET")) return [{ affectedRows: 0 }];
      if (sql === "SELECT id FROM students WHERE id = ? AND college_id = ?") return [[{ id: 7 }]];
      throw new Error(`Unexpected connection SQL: ${sql}`);
    },
  };
  db.getConnection = async () => connection;
  const res = response();

  await handleProfileRoutes(
    db,
    {
      ...request({
        student_no: "STU-7", first_name: "Alex", last_name: "Student", status: "Inactive",
        is_parent_portal: false, is_student_portal: false, is_hostel: false, is_transport: false,
      }),
      method: "PUT",
      url: "/api/academic/students/7",
    },
    res,
    ["students", "7"],
    "PUT",
  );

  const update = calls.find(({ sql }) => sql.startsWith("UPDATE students SET"));
  const assignments = update.sql.slice("UPDATE students SET ".length).split(" WHERE ")[0].split(", ");
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.ok, true);
  assert.equal(update.params[assignments.indexOf("status = ?")], "Inactive");
  assert.ok(calls.some(({ sql }) => sql === "SELECT id FROM students WHERE id = ? AND college_id = ?"));
});

test("duplicate profile IDs return a field-specific conflict instead of a login-account error", async () => {
  const db = authorizedDb(() => []);
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql) {
      if (sql.includes("SELECT s.*") && sql.includes("FROM students s")) {
        return [[{ id: 7, student_no: "STU-7", first_name: "Alex", last_name: "Student", status: "Active" }]];
      }
      if (sql.startsWith("UPDATE students SET")) {
        throw Object.assign(new Error("Duplicate entry 'STU-7' for key 'uq_students_college_student_no'"), {
          code: "ER_DUP_ENTRY",
          sqlMessage: "Duplicate entry for key 'uq_students_college_student_no'",
        });
      }
      throw new Error(`Unexpected connection SQL: ${sql}`);
    },
  };
  db.getConnection = async () => connection;
  const res = response();

  await assert.rejects(
    handleProfileRoutes(
      db,
      {
        ...request({
          student_no: "STU-7", first_name: "Alex", last_name: "Student", status: "Active",
          is_parent_portal: false, is_student_portal: false, is_hostel: false, is_transport: false,
        }),
        method: "PUT",
        url: "/api/academic/students/7",
      },
      res,
      ["students", "7"],
      "PUT",
    ),
    (error) => error.status === 409 && error.message === "Student ID is already assigned to another student.",
  );
});
