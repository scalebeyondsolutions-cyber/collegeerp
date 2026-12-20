import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createSession } from "../lib/api.js";
import { handleTimetableRoutes } from "../lib/timetable.js";
import { normalizeWorkingDays } from "../lib/timetable-workflow.js";

process.env.SESSION_SECRET = "timetable-test-secret-with-at-least-32-characters";
const schema = await readFile(new URL("../database/schema.sql", import.meta.url), "utf8");
const migration = await readFile(new URL("../database/upgrade-timetable-workflow.sql", import.meta.url), "utf8");

function response() {
  return {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    end(value) { this.body = JSON.parse(value); },
  };
}

function authenticatedRequest(body, overrides = {}) {
  const user = {
    id: 8,
    college_id: 3,
    role_id: 1,
    role_name: "Administration",
    username: "admin",
    name: "College Admin",
    email: "",
    is_active: true,
    is_system_admin: true,
    must_change_password: false,
    ...overrides,
  };
  return {
    body,
    url: "/api/periods",
    method: "POST",
    headers: { cookie: `collegeerp_session=${createSession(user)}` },
    user,
  };
}

test("timetable schema supports period sessions, drafts, publishing, and conflict keys", () => {
  assert.match(schema, /academic_year_id BIGINT UNSIGNED NULL,\s+name VARCHAR\(80\) NOT NULL/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS timetable_schedules \(/);
  assert.match(schema, /status ENUM\('Draft', 'Published'\)/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS timetable_slots \(/);
  assert.match(schema, /uq_timetable_staff_slot/);
  assert.match(schema, /uq_timetable_room_slot/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS is_break BOOLEAN NOT NULL DEFAULT FALSE AFTER sort_order;\s+ALTER TABLE period_timings\s+ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE AFTER is_break;/);
  assert.ok(migration.indexOf("ADD KEY ix_periods_college_fk") < migration.indexOf("DROP INDEX uq_periods_college_name"));
  assert.ok(migration.indexOf("DROP INDEX uq_periods_college_name") < migration.indexOf("ADD CONSTRAINT fk_periods_academic_year"));
  assert.match(migration, /CREATE TABLE IF NOT EXISTS timetable_slots/);
});

test("working day validation allows Monday through Saturday and rejects Sunday", () => {
  assert.deepEqual(normalizeWorkingDays(["Saturday", "Monday"]), ["Monday", "Saturday"]);
  assert.throws(() => normalizeWorkingDays(["Sunday"]), /Monday to Saturday/);
  assert.throws(() => normalizeWorkingDays([]), /one or more valid working days/);
});

test("period timing rejects an overlap before inserting", async () => {
  const calls = [];
  const db = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (sql.includes("FROM users u JOIN roles")) return [[authenticatedRequest({}).user]];
      if (sql.includes("FROM period_timings") && sql.includes("period_number = ?")) {
        return [[{ id: 4, name: "Period 2", period_number: 2 }]];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const res = response();
  await assert.rejects(
    handleTimetableRoutes(db, authenticatedRequest({
      name: "Period 1",
      period_number: 1,
      from_time: "09:00",
      to_time: "10:00",
    }), res, ["periods"], "POST"),
    (error) => error.status === 409 && /overlaps/.test(error.message),
  );
  assert.equal(calls.some((call) => call.sql.includes("INSERT INTO period_timings")), false);
});

test("period timing saves when its active interval does not overlap", async () => {
  let inserted = false;
  const db = {
    async execute(sql) {
      if (sql.includes("FROM users u JOIN roles")) return [[authenticatedRequest({}).user]];
      if (sql.includes("FROM period_timings") && sql.includes("period_number = ?")) return [[]];
      if (sql.includes("INSERT INTO period_timings")) {
        inserted = true;
        return [{ insertId: 17 }];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const res = response();
  await handleTimetableRoutes(db, authenticatedRequest({
    name: "Period 1",
    period_number: 1,
    from_time: "09:00",
    to_time: "10:00",
    is_active: true,
  }), res, ["periods"], "POST");
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.id, 17);
  assert.equal(inserted, true);
});

test("timetable list route awaits its query and returns 25-record pagination metadata", async () => {
  const user = authenticatedRequest({}).user;
  const db = {
    async execute(sql) {
      if (sql.includes("FROM users u JOIN roles")) return [[user]];
      if (sql.includes("COUNT(*) AS total")) return [[{ total: 0 }]];
      if (sql.includes("COUNT(sl.id) AS slot_count")) return [[]];
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const res = response();
  await handleTimetableRoutes(db, authenticatedRequest({}, user), res, ["timetable", "plans"], "GET");
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.page_size, 25);
  assert.deepEqual(res.body.schedules, []);
});

test("saving a timetable draft validates its hierarchy, semester subject, and active staff", async () => {
  const user = authenticatedRequest({}).user;
  const calls = [];
  let committed = false;
  const connection = {
    async beginTransaction() {},
    async commit() { committed = true; },
    async rollback() { throw new Error("A valid draft should not roll back."); },
    release() {},
    async execute(sql, params) {
      calls.push({ sql, params });
      if (sql.includes("FROM academic_years ay")) return [[{ academic_year_name: "2025-2026" }]];
      if (sql.includes("FROM students")) return [[{ id: 2 }]];
      if (sql.includes("SELECT id FROM timetable_schedules")) return [[]];
      if (sql.includes("INSERT INTO timetable_schedules")) return [{ insertId: 33 }];
      if (sql.includes("SELECT id FROM period_timings")) return [[]];
      if (sql.includes("SELECT p.id")) return [[{
        id: 7, name: "Period 1", period_number: 1, sort_order: 1,
        from_time: "09:00", to_time: "10:00", is_break: false,
        is_active: true, academic_year_id: null,
      }]];
      if (sql.includes("SELECT sub.id FROM semester_subjects")) return [[{ id: 12 }]];
      if (sql.includes("SELECT id FROM staff")) return [[{ id: 15 }]];
      if (sql.includes("SELECT tt.id")) return [[]];
      if (sql.includes("INSERT INTO timetable_slots")) return [{ insertId: 44 }];
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const db = {
    async execute(sql, params) {
      if (sql.includes("FROM users u JOIN roles")) return [[user]];
      return connection.execute(sql, params);
    },
    async getConnection() { return connection; },
  };
  const req = authenticatedRequest({
    academic_year_id: 4,
    course_id: 5,
    degree_id: 6,
    year_id: 7,
    semester_id: 8,
    class_name: "BSc",
    section: "A",
    working_days: ["Monday", "Tuesday"],
    slots: [{ day: "Monday", period_id: 7, subject_id: 12, staff_id: 15, room_name: "Room 1" }],
  });
  const res = response();
  await handleTimetableRoutes(db, req, res, ["timetable", "plans"], "POST");
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.id, 33);
  assert.equal(committed, true);
  assert.equal(calls.some((call) => call.sql.includes("INSERT INTO timetable_slots")), true);
  assert.equal(calls.some((call) => call.sql.includes("semester_subjects")), true);
});

test("student timetable permission cannot query another class's published schedule", async () => {
  const student = authenticatedRequest({}, {
    role_id: 2,
    is_system_admin: false,
    role_name: "Student",
  }).user;
  const db = {
    async execute(sql) {
      if (sql.includes("FROM users u JOIN roles")) return [[student]];
      if (sql.includes("FROM roles_pages rp")) return [[]];
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const res = response();
  await handleTimetableRoutes(db, authenticatedRequest({}, student), res, ["timetable", "published"], "GET");
  assert.equal(res.statusCode, 403);
  assert.match(res.body.error, /does not have access/);
});
