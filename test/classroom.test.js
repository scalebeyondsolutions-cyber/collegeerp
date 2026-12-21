import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createSession } from "../lib/api.js";
import { handleClassroomRoutes } from "../lib/classroom.js";

process.env.SESSION_SECRET = "test-session-secret-with-at-least-32-characters";

function request(path, method = "GET", body = {}) {
  const token = createSession({ id: 12 });
  return {
    headers: { cookie: `collegeerp_session=${token}` },
    url: `/api/${path}`,
    method,
    body,
  };
}

function response() {
  return {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    end(value) { this.body = JSON.parse(value); },
  };
}

function staffDb({ pageAccess = true, insert = true } = {}) {
  return {
    calls: [],
    async execute(sql, params = []) {
      this.calls.push({ sql, params });
      if (sql.includes("SELECT u.id, u.organization_id")) {
        return [[{
          id: 12, organization_id: 3, college_id: 9, username: "staff.demo",
          name: "Staff Member", email: "staff@example.test", role_id: 5,
          is_active: 1, must_change_password: 0, role_name: "Teacher", is_system_admin: 0,
        }]];
      }
      if (sql.includes("SELECT 1 FROM roles_pages")) return [pageAccess ? [{ allowed: 1 }] : []];
      if (sql.includes("FROM staff WHERE")) return [[{ id: 34 }]];
      if (sql.includes("FROM staff_semester_subject_allocations ss")) return [[{
        academic_year_id: 21, semester_id: 7, subject_id: 31, class_name: "", section: "",
        subject_name: "Biology", course_name: "Science", degree_name: "BSc",
        year_name: "Year 1", semester_name: "Semester 1",
      }]];
      if (sql.includes("FROM staff_subject_allocations a")) return [[]];
      if (sql.startsWith("INSERT INTO classroom_work_items")) {
        if (!insert) throw new Error("Unexpected item insert.");
        return [{ insertId: 88 }];
      }
      throw new Error(`Unexpected SQL in test: ${sql}`);
    },
  };
}

test("fresh-install schema and upgrade add the classroom work tables and new portal pages", async () => {
  const schema = await readFile(new URL("../database/schema.sql", import.meta.url), "utf8");
  const upgrade = await readFile(new URL("../database/upgrade-classroom-work.sql", import.meta.url), "utf8");
  for (const table of ["classroom_work_items", "classroom_work_submissions"]) {
    assert.match(schema, new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\(`));
    assert.match(upgrade, new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\(`));
  }
  for (const slug of ["student-my-activities", "assign-activities"]) {
    assert.match(schema, new RegExp(`'${slug}'`));
    assert.match(upgrade, new RegExp(`'${slug}'`));
  }
});

test("staff can create an assignment only for an allocated subject scope", async () => {
  const db = staffDb();
  const res = response();
  await handleClassroomRoutes(db, request(
    "classroom/staff/assignment",
    "POST",
    {
      scope_key: "21|7|31||",
      title: "Read chapter one",
      description: "Summarize the chapter.",
      start_date: "2026-09-10",
      due_date: "2026-09-17",
    },
  ), res, ["classroom", "staff", "assignment"], "POST");

  assert.equal(res.statusCode, 201);
  const insert = db.calls.find(({ sql }) => sql.startsWith("INSERT INTO classroom_work_items"));
  assert.deepEqual(insert.params.slice(0, 12), [
    9, 34, 21, 7, 31, "", "", "assignment", "Read chapter one",
    "Summarize the chapter.", "2026-09-10", "2026-09-17",
  ]);
  assert.equal(insert.params[14], true);
});

test("staff cannot create classroom work outside assigned subject scope", async () => {
  const db = staffDb({ insert: false });
  await assert.rejects(
    handleClassroomRoutes(db, request("classroom/staff/assignment", "POST", {
      scope_key: "21|7|99||", title: "Outside scope", description: "",
      start_date: "2026-09-10", due_date: "2026-09-17",
    }), response(), ["classroom", "staff", "assignment"], "POST"),
    (error) => error.status === 403,
  );
  assert.equal(db.calls.some(({ sql }) => sql.startsWith("INSERT INTO classroom_work_items")), false);
});

test("staff classroom pages enforce page permissions before looking up staff profiles", async () => {
  const db = staffDb({ pageAccess: false });
  const res = response();
  await handleClassroomRoutes(db, request("classroom/staff/activity"), res, ["classroom", "staff", "activity"], "GET");

  assert.equal(res.statusCode, 403);
  assert.equal(db.calls.some(({ sql }) => sql.includes("FROM staff WHERE")), false);
});

test("students can resubmit rejected work but cannot submit again while awaiting review", async () => {
  const calls = [];
  const db = {
    async execute(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes("SELECT u.id, u.organization_id")) {
        return [[{
          id: 12, organization_id: 3, college_id: 9, username: "student.demo",
          name: "Student", email: "student@example.test", role_id: 5,
          is_active: 1, must_change_password: 0, role_name: "Student", is_system_admin: 0,
        }]];
      }
      if (sql.includes("SELECT 1 FROM roles_pages")) return [[{ allowed: 1 }]];
      if (sql.includes("FROM students WHERE")) {
        return [[{
          id: 45, college_id: 9, student_user_id: 12, academic_year_id: 21, semester_id: 7,
          class_name: "A", section: "1",
        }]];
      }
      if (sql.startsWith("SELECT id FROM classroom_work_items")) return [[{ id: 88 }]];
      if (sql.startsWith("SELECT status FROM classroom_work_submissions")) return [[{ status: "Rejected" }]];
      if (sql.startsWith("UPDATE classroom_work_submissions")) return [{ affectedRows: 1 }];
      if (sql.startsWith("INSERT INTO notifications")) return [{ affectedRows: 1 }];
      throw new Error(`Unexpected SQL in test: ${sql}`);
    },
  };
  const res = response();
  await handleClassroomRoutes(db, request(
    "classroom/student/assignment/88/submit", "POST",
  ), res, ["classroom", "student", "assignment", "88", "submit"], "POST");

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.status, "Submitted");
  const update = calls.find(({ sql }) => sql.startsWith("UPDATE classroom_work_submissions"));
  assert.match(update.sql, /status = 'Rejected'/);
});

test("student assignment lists default to pending and expose completed items on the completed filter", async () => {
  for (const [filterStatus, submissionStatus, expectedClause] of [
    ["Pending", "Submitted", "sub.status IS NULL OR sub.status <> 'Completed'"],
    ["Completed", "Completed", "sub.status = 'Completed'"],
  ]) {
    const calls = [];
    const db = {
      async execute(sql, params = []) {
        calls.push({ sql, params });
        if (sql.includes("SELECT u.id, u.organization_id")) {
          return [[{
            id: 12, organization_id: 3, college_id: 9, username: "student.demo",
            name: "Student", email: "student@example.test", role_id: 5,
            is_active: 1, must_change_password: 0, role_name: "Student", is_system_admin: 0,
          }]];
        }
        if (sql.includes("SELECT 1 FROM roles_pages")) return [[{ allowed: 1 }]];
        if (sql.includes("FROM students WHERE")) {
          return [[{
            id: 45, college_id: 9, student_user_id: 12, academic_year_id: 21, semester_id: 7,
            class_name: "A", section: "1",
          }]];
        }
        if (sql.startsWith("SELECT COUNT(*) AS total FROM classroom_work_items")) return [[{ total: 1 }]];
        if (sql.includes("FROM classroom_work_items w")) return [[{
          id: 88, type: "assignment", title: "Read chapter one", description: "Summarize it.",
          start_date: "2026-09-10", due_date: "2026-09-17", semester_id: 7, subject_id: 31,
          subject_name: "Biology", course_name: "Science", degree_name: "BSc",
          year_name: "Year 1", semester_name: "Semester 1", submission_status: submissionStatus,
        }]];
        throw new Error(`Unexpected SQL in test: ${sql}`);
      },
    };
    const res = response();
    const query = filterStatus === "Pending" ? "" : "?status=Completed";
    await handleClassroomRoutes(db, request(
      `classroom/student/assignment${query}`,
    ), res, ["classroom", "student", "assignment"], "GET");

    assert.equal(res.body.items[0].status, submissionStatus);
    const listQuery = calls.find(({ sql }) => sql.includes("FROM classroom_work_items w") && !sql.startsWith("SELECT COUNT"));
    assert.match(listQuery.sql, new RegExp(expectedClause.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(listQuery.sql, /LIMIT 25 OFFSET 0$/);
    assert.doesNotMatch(listQuery.sql, /LIMIT \? OFFSET \?/);
    assert.equal((listQuery.sql.match(/\?/g) || []).length, listQuery.params.length);
  }
});
