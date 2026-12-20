import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createSession, requirePage, requireUser } from "../lib/api.js";
import { routePath } from "../api/index.js";
import { handlePlatformRoutes } from "../lib/platform.js";

const schema = await readFile(new URL("../database/schema.sql", import.meta.url), "utf8");

function seededPages(sql) {
  const rows = [...sql.matchAll(
    /SELECT '([^']+)' AS module_slug, '([^']+)' AS name, '([^']+)' AS slug, \d+ AS sort_order|UNION ALL SELECT '([^']+)', '([^']+)', '([^']+)', \d+/g,
  )];
  return rows.map((row) => ({
    module: row[1] || row[4],
    name: row[2] || row[5],
    slug: row[3] || row[6],
  }));
}

function sessionRequest() {
  process.env.SESSION_SECRET = "test-session-secret-with-at-least-32-characters";
  const token = createSession({ id: 12 });
  return { headers: { cookie: `collegeerp_session=${token}` } };
}

function response() {
  return {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    end(value) { this.body = JSON.parse(value); },
  };
}

function fakeDatabase(hasPageAccess, mustChangePassword = false) {
  return {
    queries: [],
    async execute(sql) {
      this.queries.push(sql);
      if (sql.includes("SELECT u.id, u.organization_id")) {
        return [[{
          id: 12,
          organization_id: 3,
          college_id: 9,
          username: "admin.demo",
          name: "College Administrator",
          email: null,
          role_id: 5,
          is_active: 1,
          must_change_password: mustChangePassword,
          role_name: "Administration",
          is_system_admin: 0,
        }]];
      }
      if (sql.includes("SELECT 1 FROM roles_pages")) return [hasPageAccess ? [{ allowed: 1 }] : []];
      throw new Error(`Unexpected SQL in test: ${sql}`);
    },
  };
}

test("API entry point restores forwarded route and query parameters", () => {
  const req = {
    url: `/api/index?${new URLSearchParams({
      __path: "organizations?search=North%20College&page=2",
    })}`,
  };

  assert.deepEqual(routePath(req), ["organizations"]);
  assert.equal(req.url, "/api/organizations?search=North%20College&page=2");
});

test("missing session secret reports the required Vercel configuration", () => {
  const originalSecret = process.env.SESSION_SECRET;
  delete process.env.SESSION_SECRET;
  try {
    assert.throws(
      () => createSession({ id: 1 }),
      (error) => error.status === 500 && /SESSION_SECRET/.test(error.message),
    );
  } finally {
    if (originalSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSecret;
  }
});

test("organization and college pagination use validated literal offsets", async () => {
  process.env.SESSION_SECRET = "test-session-secret-with-at-least-32-characters";
  const token = createSession({ id: 1 });
  for (const resource of ["organizations", "colleges"]) {
    const calls = [];
    const db = {
      async execute(sql, params = []) {
        calls.push({ sql, params });
        if (sql.includes("SELECT u.id, u.organization_id")) {
          return [[{
            id: 1, organization_id: null, college_id: null, username: null,
            name: "Platform Admin", email: "root@example.test", role_id: 1,
            is_active: 1, must_change_password: 0, role_name: "Superadmin",
            is_system_admin: 1,
          }]];
        }
        if (sql.includes("SELECT COUNT(*) AS total")) return [[{ total: 0 }]];
        return [[]];
      },
    };
    const res = response();
    await handlePlatformRoutes(
      db,
      { headers: { cookie: `collegeerp_session=${token}` }, url: "/api", method: "GET" },
      res,
      [resource],
      "GET",
    );

    const pageQuery = calls.find(({ sql }) => sql.includes("LIMIT 25 OFFSET"));
    assert.match(pageQuery.sql, /LIMIT 25 OFFSET 0$/);
    assert.equal(pageQuery.params.length, 2);
    assert.equal(res.statusCode, 200);
  }
});

test("seeded page catalog includes platform, academic, attendance, and portal pages without duplicate slugs", () => {
  const pages = seededPages(schema);
  const slugs = pages.map((page) => page.slug);
  assert.ok(pages.length >= 70);
  assert.equal(new Set(slugs).size, slugs.length);
  for (const slug of [
    "organization", "college", "modules", "roles", "users", "master-data",
    "period-timings", "time-table-entry", "view-time-table", "staff-time-table",
    "student-my-time-table", "staff-my-time-table", "student-my-attendance",
    "staff-attendance-to-biometric-record", "student-message", "student-my-assignments",
    "student-my-notes", "student-my-activities", "assign-assignments", "assign-notes",
    "assign-activities", "assignment", "activity", "notes",
  ]) {
    assert.ok(slugs.includes(slug), `Missing seeded page: ${slug}`);
  }
  assert.match(schema, /p\.slug IN \('organization', 'college', 'modules'\)/);
});

test("college page permission succeeds only when the role has that page and its module is enabled", async () => {
  const req = sessionRequest();
  const allowedResponse = response();
  const allowedDb = fakeDatabase(true);
  const allowed = await requirePage(req, allowedResponse, allowedDb, ["course"]);
  assert.equal(allowed.college_id, 9);
  assert.match(allowedDb.queries[1], /college_modules/);

  const deniedResponse = response();
  const denied = await requirePage(req, deniedResponse, fakeDatabase(false), ["course"]);
  assert.equal(denied, null);
  assert.equal(deniedResponse.statusCode, 403);
  assert.match(deniedResponse.body.error, /does not have access/);
});

test("temporary-password accounts cannot access normal routes until password change", async () => {
  const req = sessionRequest();
  const deniedResponse = response();
  const denied = await requireUser(req, deniedResponse, fakeDatabase(true, true));
  assert.equal(denied, null);
  assert.equal(deniedResponse.statusCode, 403);
  const allowed = await requireUser(req, response(), fakeDatabase(true, true), true);
  assert.equal(allowed.username, "admin.demo");
});
