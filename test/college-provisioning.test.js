import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import test from "node:test";
import { createSession } from "../lib/api.js";
import { handlePlatformRoutes } from "../lib/platform.js";

test("creating a college provisions its Administration role and a forced-reset admin login", async () => {
  process.env.SESSION_SECRET = "test-session-secret-with-at-least-32-characters";
  const token = createSession({ id: 1 });
  const statements = [];
  const db = {
    async execute(sql, params = []) {
      statements.push({ sql, params });
      if (sql.includes("SELECT u.id, u.organization_id")) {
        return [[{
          id: 1, organization_id: null, college_id: null, username: null,
          name: "Platform Admin", email: "root@example.test", role_id: 1,
          is_active: 1, must_change_password: 0, role_name: "Superadmin",
          is_system_admin: 1,
        }]];
      }
      if (sql.includes("SELECT id, is_active FROM organizations")) return [[{ id: 2, is_active: 1 }]];
      if (sql.includes("SELECT module_id FROM organization_modules")) return [[{ module_id: 5 }]];
      if (sql.includes("SELECT id FROM modules WHERE id IN")) return [[{ id: 5 }]];
      throw new Error(`Unexpected pool query: ${sql}`);
    },
    async getConnection() {
      return {
        async beginTransaction() {},
        async commit() {},
        async rollback() {},
        release() {},
        async execute(sql, params = []) {
          statements.push({ sql, params });
          if (sql.startsWith("INSERT INTO colleges")) return [{ insertId: 20 }];
          if (sql.startsWith("INSERT INTO roles")) return [{ insertId: 30 }];
          if (sql.startsWith("INSERT INTO users")) return [{ insertId: 40 }];
          if (sql.includes("SELECT id FROM modules WHERE slug")) return [[{ id: 1 }]];
          return [{ affectedRows: 1 }];
        },
      };
    },
  };
  const req = {
    headers: { cookie: `collegeerp_session=${token}` },
    body: {
      organization_id: 2,
      code: "NORTH01",
      name: "North College",
      email_id: "office@north.example",
      module_ids: [5],
      is_active: true,
    },
  };
  const res = {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    end(value) { this.body = JSON.parse(value); },
  };

  await handlePlatformRoutes(db, req, res, ["colleges"], "POST");

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.admin_credentials.username, "admin.north01");
  assert.equal(res.body.admin_credentials.password, "admin@123");
  assert.equal(res.body.admin_credentials.must_change_password, true);
  assert.ok(statements.some(({ sql }) => sql.includes("INSERT INTO roles (college_id, name, description)")));
  const userInsert = statements.find(({ sql }) => sql.startsWith("INSERT INTO users"));
  assert.equal(userInsert.params[2], "admin.north01");
  assert.equal(userInsert.params[5], 30);
  assert.equal(userInsert.params[6], 1);
  assert.equal(await bcrypt.compare("admin@123", userInsert.params[4]), true);
  assert.ok(statements.some(({ sql }) => sql.includes("INSERT INTO roles_pages")));
});
