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

function request(path, method = "GET", body = {}) {
  const token = createSession({ id: 12 });
  return {
    headers: { cookie: `collegeerp_session=${token}` },
    url: `/api/academic/${path}`,
    method,
    body,
  };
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

test("semester subject options are scoped by college, academic year, and semester", async () => {
  const db = authorizedDb((sql, params) => {
    if (sql.includes("FROM academic_years")) return [[{ id: 21 }]];
    if (sql.includes("FROM semesters")) return [[{ id: 7 }]];
    if (sql.includes("FROM subjects s")) return [[{
      id: 31, code: "BIO101", name: "Biology", regulation_name: "R2025", is_selected: 1,
    }]];
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  const res = response();

  await handleAcademicRoutes(db, request("semester-subjects?semester_id=7&academic_year_id=21"), res, ["semester-subjects"], "GET");

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.subjects[0].is_selected, 1);
  const subjectsQuery = db.calls.find(({ sql }) => sql.includes("FROM subjects s"));
  assert.deepEqual(subjectsQuery.params, [21, 7, 9]);
  assert.match(subjectsQuery.sql, /s\.college_id = \?/);
});

test("semester subject save replaces only that college's selected subjects transactionally", async () => {
  const calls = [];
  let committed = false;
  const connection = {
    async beginTransaction() { calls.push("begin"); },
    async execute(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes("FROM academic_years")) return [[{ id: 21 }]];
      if (sql.includes("FROM semesters")) return [[{ id: 7 }]];
      if (sql.startsWith("SELECT id FROM subjects")) return [[{ id: 31 }, { id: 32 }]];
      return [{ affectedRows: 1 }];
    },
    async commit() { committed = true; },
    async rollback() { calls.push("rollback"); },
    release() { calls.push("release"); },
  };
  const db = authorizedDb(() => { throw new Error("Unexpected pool query"); });
  db.getConnection = async () => connection;
  const res = response();

  await handleAcademicRoutes(db, request(
    "semester-subjects", "POST",
    { academic_year_id: 21, semester_id: 7, subject_ids: [31, 32] },
  ), res, ["semester-subjects"], "POST");

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.subject_count, 2);
  assert.equal(committed, true);
  assert.ok(calls.some((call) => typeof call === "object" && call.sql.startsWith("DELETE FROM semester_subjects")));
  assert.ok(calls.some((call) => typeof call === "object" && call.sql.startsWith("INSERT INTO semester_subjects")));
  assert.ok(calls.includes("release"));
});

test("staff subject assignment rejects subjects not mapped to a semester before replacing data", async () => {
  const calls = [];
  const connection = {
    async beginTransaction() { calls.push("begin"); },
    async execute(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes("FROM staff WHERE")) return [[{ id: 14 }]];
      if (sql.includes("FROM academic_years")) return [[{ id: 21 }]];
      if (sql.includes("FROM semester_subjects ss")) return [[]];
      return [{ affectedRows: 1 }];
    },
    async commit() { calls.push("commit"); },
    async rollback() { calls.push("rollback"); },
    release() { calls.push("release"); },
  };
  const db = authorizedDb(() => { throw new Error("Unexpected pool query"); });
  db.getConnection = async () => connection;

  await assert.rejects(
    handleAcademicRoutes(db, request(
      "staff-subjects", "POST",
      { staff_id: 14, academic_year_id: 21, subjects: [{ semester_id: 7, subject_id: 31 }] },
    ), response(), ["staff-subjects"], "POST"),
    (error) => error.status === 400,
  );
  assert.ok(calls.includes("rollback"));
  assert.equal(calls.some((call) => typeof call === "object" && call.sql.startsWith("DELETE FROM staff_semester_subject_allocations")), false);
  assert.ok(calls.includes("release"));
});

test("staff subject directory access accepts the App Settings allocation permission", async () => {
  const db = authorizedDb((sql) => {
    if (sql.includes("COUNT(*) AS total")) return [[{ total: 0 }]];
    if (sql.includes("FROM staff s")) return [[]];
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  const res = response();

  await handleProfileRoutes(db, request(""), res, ["staff"], "GET");

  const permissionQuery = db.calls.find(({ sql }) => sql.includes("SELECT 1 FROM roles_pages"));
  assert.ok(permissionQuery.params.includes("staff-subject-allocation"));
  assert.equal(res.statusCode, 200);
  for (const table of ["semester_subjects", "staff_semester_subject_allocations", "semester_staff_roles"]) {
    assert.match(schema, new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\(`));
  }
});

test("semester responsibility save updates one role without replacing the other", async () => {
  const writes = [];
  const connection = {
    async beginTransaction() {},
    async execute(sql, params = []) {
      if (sql.includes("FROM academic_years")) return [[{ id: 21 }]];
      if (sql.includes("FROM semesters")) return [[{ id: 7 }]];
      if (sql.includes("FROM staff WHERE")) return [[{ id: 14 }]];
      writes.push({ sql, params });
      return [{ affectedRows: 1 }];
    },
    async commit() {},
    async rollback() {},
    release() {},
  };
  const db = authorizedDb(() => { throw new Error("Unexpected pool query"); });
  db.getConnection = async () => connection;
  const res = response();

  await handleAcademicRoutes(db, request(
    "semester-staff-roles", "POST",
    { academic_year_id: 21, semester_id: 7, role: "placement_coordinator", staff_id: 14 },
  ), res, ["semester-staff-roles"], "POST");

  assert.equal(res.statusCode, 200);
  assert.match(writes[0].sql, /placement_coordinator_staff_id/);
  assert.doesNotMatch(writes[0].sql, /incharge_staff_id/);
  assert.deepEqual(writes[0].params, [9, 21, 7, 14]);
});
