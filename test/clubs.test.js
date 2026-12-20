import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createSession } from "../lib/api.js";
import { handleClubRoutes } from "../lib/clubs.js";

process.env.SESSION_SECRET = "club-management-tests-secret-at-least-32-characters";

const schema = await readFile(new URL("../database/schema.sql", import.meta.url), "utf8");
const migration = await readFile(new URL("../database/upgrade-club-management.sql", import.meta.url), "utf8");

function response() {
  return {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    end(value) { this.body = JSON.parse(value); },
  };
}

function request(path, method = "GET", body = {}, userId = 12) {
  const token = createSession({ id: userId });
  return {
    headers: { cookie: `collegeerp_session=${token}` },
    url: `/api/${path}`,
    method,
    body,
  };
}

function user(overrides = {}) {
  return {
    id: 12, organization_id: 3, college_id: 9, username: "club.user",
    name: "Club User", email: "club@example.test", role_id: 5,
    is_active: 1, must_change_password: 0, role_name: "Administration",
    is_system_admin: 0, ...overrides,
  };
}

test("fresh schema and migration define all club records and dedicated portal pages", () => {
  const tables = [
    "clubs", "club_staff_coordinators", "club_memberships", "club_activities",
    "club_activity_registrations", "club_sessions", "club_attendance",
    "club_achievements", "club_achievement_students", "club_activity_attachments",
    "club_achievement_attachments",
  ];
  for (const table of tables) {
    assert.match(schema, new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\(`));
    assert.match(migration, new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\(`));
  }
  assert.match(schema, /UNIQUE KEY uq_club_membership_student \(college_id, club_id, student_id\)/);
  assert.match(schema, /UNIQUE KEY uq_club_activity_registration \(college_id, activity_id, student_id\)/);
  assert.match(schema, /UNIQUE KEY uq_club_attendance_student_session \(session_id, student_id\)/);
  for (const page of [
    "clubs", "club-attendance", "club-activity", "club-achievements",
    "student-my-clubs", "student-my-club-activities", "student-my-club-achievements",
    "staff-my-clubs", "staff-my-club-activities", "staff-club-attendance", "staff-club-achievements",
  ]) {
    assert.ok(schema.includes(`'${page}'`), `fresh schema is missing ${page}`);
    assert.ok(migration.includes(`'${page}'`), `migration is missing ${page}`);
  }
});

test("staff club pages enforce role access before loading the staff profile", async () => {
  const calls = [];
  const db = {
    async execute(sql) {
      calls.push(sql);
      if (sql.includes("FROM users u JOIN roles")) return [[user({ role_name: "Staff", is_system_admin: 0 })]];
      if (sql.includes("FROM roles_pages rp")) return [[]];
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const res = response();
  await handleClubRoutes(db, request("clubs/staff/clubs"), res, ["staff", "clubs"], "GET");
  assert.equal(res.statusCode, 403);
  assert.equal(calls.some((sql) => sql.includes("FROM staff WHERE")), false);
});

test("staff club listings are restricted to clubs assigned to the signed-in staff member", async () => {
  const calls = [];
  const db = {
    async execute(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes("FROM users u JOIN roles")) return [[user({ role_name: "Staff" })]];
      if (sql.includes("FROM roles_pages rp")) return [[{ allowed: 1 }]];
      if (sql.startsWith("SELECT id FROM staff WHERE")) return [[{ id: 34 }]];
      if (sql.includes("COUNT(*) AS total FROM clubs c")) return [[{ total: 1 }]];
      if (sql.includes("FROM clubs c")) return [[{ id: 33, name: "Robotics Club" }]];
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const res = response();
  await handleClubRoutes(db, request("clubs/staff/clubs"), res, ["staff", "clubs"], "GET");
  assert.equal(res.statusCode, 200);
  const count = calls.find(({ sql }) => sql.includes("COUNT(*) AS total FROM clubs c"));
  const list = calls.find(({ sql }) => sql.includes("FROM clubs c") && !sql.includes("COUNT(*)"));
  assert.match(count.sql, /EXISTS \(\s*SELECT 1 FROM club_staff_coordinators/);
  assert.match(list.sql, /EXISTS \(\s*SELECT 1 FROM club_staff_coordinators/);
  assert.match(list.sql, /LIMIT 25 OFFSET 0$/);
  assert.doesNotMatch(list.sql, /LIMIT \?/);
  assert.equal(count.params[1], 34);
  assert.equal(list.params[1], 34);
  assert.deepEqual(list.params, [9, 34]);
});

test("student club membership queries are scoped to the authenticated student", async () => {
  const calls = [];
  const db = {
    async execute(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes("FROM users u JOIN roles")) return [[user({ role_name: "Student" })]];
      if (sql.includes("FROM roles_pages rp")) return [[{ allowed: 1 }]];
      if (sql.includes("FROM students WHERE") && sql.includes("student_user_id = ?")) {
        return [[{ id: 45, college_id: 9, student_user_id: 12, status: "Active" }]];
      }
      if (sql.includes("COUNT(*) AS total FROM clubs c")) return [[{ total: 1 }]];
      if (sql.includes("FROM clubs c LEFT JOIN club_memberships")) return [[{
        id: 33, name: "Robotics Club", code: "ROBO", membership_status: "Requested",
      }]];
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const res = response();
  await handleClubRoutes(db, request("clubs/student/clubs"), res, ["student", "clubs"], "GET");
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.clubs[0].membership_status, "Requested");
  const count = calls.find(({ sql }) => sql.includes("COUNT(*) AS total FROM clubs c"));
  const list = calls.find(({ sql }) => sql.includes("FROM clubs c LEFT JOIN club_memberships"));
  assert.equal(count.params[0], 45);
  assert.equal(list.params[0], 45);
  assert.match(list.sql, /c\.status = 'Active'/);
});

test("student join requests write only the authenticated student's membership", async () => {
  const calls = [];
  const db = {
    async execute(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes("FROM users u JOIN roles")) return [[user({ role_name: "Student" })]];
      if (sql.includes("FROM roles_pages rp")) return [[{ allowed: 1 }]];
      if (sql.includes("FROM students WHERE") && sql.includes("student_user_id = ?")) {
        return [[{ id: 45, college_id: 9, student_user_id: 12, status: "Active" }]];
      }
      if (sql.startsWith("SELECT id FROM clubs")) return [[{ id: 33 }]];
      if (sql.startsWith("SELECT status FROM club_memberships")) return [[]];
      if (sql.startsWith("INSERT INTO club_memberships")) return [{ insertId: 99 }];
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const res = response();
  await handleClubRoutes(db, request("clubs/student/clubs/33/membership", "POST"), res,
    ["student", "clubs", "33", "membership"], "POST");
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.status, "Requested");
  const insert = calls.find(({ sql }) => sql.startsWith("INSERT INTO club_memberships"));
  assert.deepEqual(insert.params, [9, 33, 45]);
});

test("duplicate students in a bulk attendance submission are rejected before writes", async () => {
  const db = {
    async execute(sql) {
      if (sql.includes("FROM users u JOIN roles")) return [[user({ is_system_admin: 1 })]];
      if (sql.startsWith("SELECT cs.id")) return [[{ id: 7, club_id: 4, name: "Weekly meeting", session_date: "2026-10-10" }]];
      if (sql.startsWith("SELECT s.id, s.student_no")) return [[
        { id: 45, student_no: "S-45" }, { id: 46, student_no: "S-46" },
      ]];
      throw new Error(`Unexpected SQL: ${sql}`);
    },
    async getConnection() { throw new Error("Duplicate records must be rejected before starting a transaction."); },
  };
  await assert.rejects(
    handleClubRoutes(db, request("clubs/admin/attendance/sessions/7/records", "PUT", {
      records: [
        { student_id: 45, status: "Present" },
        { student_id: 45, status: "Absent" },
      ],
    }), response(), ["admin", "attendance", "sessions", "7", "records"], "PUT"),
    (error) => error.status === 400 && /duplicate student/.test(error.message),
  );
});
