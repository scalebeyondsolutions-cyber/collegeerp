import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createSession } from "../lib/api.js";
import { handleMessageRoutes } from "../lib/messages.js";

process.env.SESSION_SECRET = "messages-tests-secret-with-at-least-32-characters";

const schema = await readFile(new URL("../database/schema.sql", import.meta.url), "utf8");
const fullSchema = await readFile(new URL("../db.sql", import.meta.url), "utf8");
const migration = await readFile(new URL("../database/upgrade-portal-messages.sql", import.meta.url), "utf8");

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

function studentDb({ contacts = [] } = {}) {
  const calls = [];
  const writes = [];
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql, params = []) {
      writes.push({ sql, params });
      return sql.includes("INSERT INTO student_staff_messages") ? [{ insertId: 99 }] : [{ affectedRows: 1 }];
    },
  };
  const db = {
    calls,
    writes,
    async getConnection() { return connection; },
    async execute(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes("SELECT u.id, u.organization_id")) return [[{
        id: 12, organization_id: 3, college_id: 9, username: "student.demo",
        name: "Student", email: "student@example.test", role_id: 5,
        is_active: 1, must_change_password: 0, role_name: "Student", is_system_admin: 0,
      }]];
      if (sql.includes("FROM roles_pages rp")) return [[{ allowed: 1 }]];
      if (sql.includes("FROM students WHERE")) return [[{
        id: 45, college_id: 9, student_user_id: 12, parent_user_id: null,
        academic_year_id: 21, semester_id: 7, class_name: "A", section: "1",
      }]];
      if (sql.includes("FROM staff st JOIN users recipient")) return [contacts];
      return [[]];
    },
  };
  return db;
}

test("fresh schema and migration provide notification deduplication and private message storage", () => {
  assert.equal(fullSchema, schema);
  assert.match(schema, /event_key VARCHAR\(190\) NULL/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS student_staff_messages \(/);
  assert.match(migration, /CREATE UNIQUE INDEX uq_notifications_event/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS student_staff_messages \(/);
});

test("a student can message a staff member assigned to their class", async () => {
  const db = studentDb({ contacts: [{ contact_id: 33, user_id: 44, name: "Assigned Teacher", employee_no: "T-1" }] });
  const res = response();
  await handleMessageRoutes(
    db,
    request("messages/student/send", "POST", { contact_id: 33, body: "Could you explain the assignment?" }),
    res,
    ["student", "send"],
    "POST",
  );

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.id, 99);
  const contactQuery = db.calls.find(({ sql }) => sql.includes("FROM staff st JOIN users recipient"));
  assert.match(contactQuery.sql, /staff_semester_allocations/);
  assert.match(contactQuery.sql, /staff_subject_allocations/);
  assert.deepEqual(db.writes[0].params, [9, 45, 33, 12, 44, "Could you explain the assignment?"]);
  assert.match(db.writes[1].sql, /INSERT INTO notifications/);
  assert.deepEqual(db.writes[1].params.slice(0, 2), [9, 44]);
});

test("a student cannot message staff outside their assigned class", async () => {
  const db = studentDb();
  const res = response();
  await assert.rejects(
    handleMessageRoutes(
      db,
      request("messages/student/send", "POST", { contact_id: 33, body: "Hello" }),
      res,
      ["student", "send"],
      "POST",
    ),
    (error) => error.status === 403 && /assigned student or staff member/.test(error.message),
  );
  assert.equal(db.writes.length, 0);
});
