import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createSession } from "../lib/api.js";
import { getTeacherScope } from "../lib/allocations.js";
import { handleExamRoutes } from "../lib/exams.js";
import { getStudentForUser } from "../lib/portal.js";

process.env.SESSION_SECRET = "test-session-secret-with-at-least-32-characters";
const schema = await readFile(new URL("../database/schema.sql", import.meta.url), "utf8");
const fullSchema = await readFile(new URL("../db.sql", import.meta.url), "utf8");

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
  assert.match(schema, /landing_page_id BIGINT UNSIGNED NULL/);
});

test("root db.sql stays identical to the canonical fresh-install schema", () => {
  assert.equal(fullSchema, schema);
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
