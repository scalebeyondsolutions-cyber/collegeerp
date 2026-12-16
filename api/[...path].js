import bcrypt from "bcryptjs";
import {
  cleanText,
  createSession,
  getPool,
  json,
  positiveId,
  publicUser,
  readBody,
  requireAdmin,
  requirePage,
  requireUser,
  sessionCookie,
} from "../lib/api.js";

const routePath = (req) => new URL(req.url, "http://localhost").pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);

function passwordValue(value, required = true) {
  if (typeof value !== "string" || (required && !value.length)) {
    throw Object.assign(new Error("Password is required."), { status: 400 });
  }
  if (value.length > 200) throw Object.assign(new Error("Password must be 200 characters or fewer."), { status: 400 });
  return value;
}

async function setupStatus(db, res) {
  const [rows] = await db.execute("SELECT COUNT(*) AS count FROM users");
  json(res, 200, { needs_setup: Number(rows[0].count) === 0 });
}

async function bootstrap(db, req, res) {
  const body = await readBody(req);
  const name = cleanText(body.name, "Name", 120);
  const email = cleanText(body.email, "Email", 190).toLowerCase();
  const password = passwordValue(body.password);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Object.assign(new Error("Enter a valid email address."), { status: 400 });
  if (password.length < 10) throw Object.assign(new Error("Password must be at least 10 characters."), { status: 400 });

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[role]] = await connection.query(
      "SELECT id, name, is_system_admin FROM roles WHERE is_system_admin = TRUE LIMIT 1 FOR UPDATE",
    );
    if (!role) throw new Error("Administrator role is missing. Import database/schema.sql first.");
    const [[count]] = await connection.query("SELECT COUNT(*) AS count FROM users");
    if (Number(count.count) !== 0) {
      await connection.rollback();
      json(res, 409, { error: "Initial setup is already complete." });
      return;
    }
    const hash = await bcrypt.hash(password, 12);
    const [result] = await connection.execute(
      "INSERT INTO users (name, email, password_hash, role_id) VALUES (?, ?, ?, ?)",
      [name, email, hash, role.id],
    );
    await connection.commit();
    const user = { id: Number(result.insertId), name, email, role_id: Number(role.id), role_name: role.name, is_system_admin: true };
    json(res, 201, { user: publicUser(user) }, { "Set-Cookie": sessionCookie(createSession(user)) });
  } catch (error) {
    await connection.rollback();
    if (error.code === "ER_DUP_ENTRY") throw Object.assign(new Error("An account already uses that email."), { status: 409 });
    throw error;
  } finally {
    connection.release();
  }
}

async function login(db, req, res) {
  const body = await readBody(req);
  const email = cleanText(body.email, "Email", 190).toLowerCase();
  const password = passwordValue(body.password);
  const [rows] = await db.execute(
    `SELECT u.id, u.name, u.email, u.password_hash, u.role_id, u.is_active,
            r.name AS role_name, r.is_system_admin
     FROM users u JOIN roles r ON r.id = u.role_id WHERE u.email = ? LIMIT 1`,
    [email],
  );
  const user = rows[0];
  if (!user || !user.is_active || !(await bcrypt.compare(password, user.password_hash))) {
    json(res, 401, { error: "Email or password is incorrect." });
    return;
  }
  json(res, 200, { user: publicUser(user) }, {
    "Set-Cookie": sessionCookie(createSession(user)),
  });
}

async function listMenu(db, user, res) {
  const [rows] = await db.execute(
    `SELECT m.id AS module_id, m.name AS module_name, m.slug AS module_slug,
            p.id AS page_id, p.name AS page_name, p.slug AS page_slug, p.path AS page_path
     FROM modules m
     LEFT JOIN pages p ON p.module_id = m.id
     LEFT JOIN roles_pages rp ON rp.page_id = p.id AND rp.role_id = ?
     WHERE p.id IS NULL OR ? = TRUE OR rp.page_id IS NOT NULL
     ORDER BY m.sort_order, m.name, p.sort_order, p.name`,
    [user.role_id, Boolean(user.is_system_admin)],
  );
  const modules = new Map();
  for (const row of rows) {
    if (!modules.has(row.module_id)) modules.set(row.module_id, {
      id: Number(row.module_id), name: row.module_name, slug: row.module_slug, pages: [],
    });
    if (row.page_id) modules.get(row.module_id).pages.push({
      id: Number(row.page_id), name: row.page_name, slug: row.page_slug, path: row.page_path,
    });
  }
  json(res, 200, { modules: [...modules.values()].filter((module) => module.pages.length) });
}

async function adminRoutes(db, req, res, parts, method) {
  const admin = await requireAdmin(req, res, db);
  if (!admin) return;
  const [resource, idPart] = parts;
  const id = idPart ? positiveId(idPart) : null;
  if (idPart && !id) return json(res, 400, { error: "Invalid record ID." });
  const body = method === "GET" || method === "DELETE" ? {} : await readBody(req);

  if (resource === "modules") {
    if (method === "GET" && !id) {
      const [rows] = await db.execute("SELECT id, name, slug, sort_order FROM modules ORDER BY sort_order, name");
      return json(res, 200, { modules: rows });
    }
    if (method === "POST") {
      const [result] = await db.execute(
        "INSERT INTO modules (name, slug, sort_order) VALUES (?, ?, ?)",
        [cleanText(body.name, "Name", 100), cleanText(body.slug, "Slug", 120), Number(body.sort_order) || 0],
      );
      return json(res, 201, { id: Number(result.insertId) });
    }
    if (method === "PUT" && id) {
      await db.execute("UPDATE modules SET name = ?, slug = ?, sort_order = ? WHERE id = ?", [
        cleanText(body.name, "Name", 100), cleanText(body.slug, "Slug", 120), Number(body.sort_order) || 0, id,
      ]);
      return json(res, 200, { ok: true });
    }
    if (method === "DELETE" && id) {
      const [result] = await db.execute("DELETE FROM modules WHERE id = ?", [id]);
      return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: "Module not found." });
    }
  }

  if (resource === "pages") {
    if (method === "GET" && !id) {
      const [rows] = await db.execute(
        `SELECT p.id, p.module_id, m.name AS module_name, p.name, p.slug, p.path, p.sort_order
         FROM pages p JOIN modules m ON m.id = p.module_id ORDER BY m.sort_order, p.sort_order, p.name`,
      );
      return json(res, 200, { pages: rows });
    }
    if (method === "POST") {
      const [result] = await db.execute(
        "INSERT INTO pages (module_id, name, slug, path, sort_order) VALUES (?, ?, ?, ?, ?)",
        [
          positiveId(body.module_id) || (() => { throw Object.assign(new Error("Choose a module."), { status: 400 }); })(),
          cleanText(body.name, "Name", 100),
          cleanText(body.slug, "Slug", 120),
          cleanText(body.path, "Path", 180),
          Number(body.sort_order) || 0,
        ],
      );
      return json(res, 201, { id: Number(result.insertId) });
    }
    if (method === "PUT" && id) {
      await db.execute(
        "UPDATE pages SET module_id = ?, name = ?, slug = ?, path = ?, sort_order = ? WHERE id = ?",
        [positiveId(body.module_id), cleanText(body.name, "Name", 100), cleanText(body.slug, "Slug", 120),
          cleanText(body.path, "Path", 180), Number(body.sort_order) || 0, id],
      );
      return json(res, 200, { ok: true });
    }
    if (method === "DELETE" && id) {
      const [result] = await db.execute("DELETE FROM pages WHERE id = ?", [id]);
      return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: "Page not found." });
    }
  }

  if (resource === "roles") {
    if (method === "GET" && !id) {
      const [roles] = await db.execute("SELECT id, name, description, is_system_admin FROM roles ORDER BY name");
      const [assignments] = await db.execute("SELECT role_id, page_id FROM roles_pages");
      return json(res, 200, { roles: roles.map((role) => ({
        ...role,
        id: Number(role.id),
        is_system_admin: Boolean(role.is_system_admin),
        page_ids: assignments.filter((item) => Number(item.role_id) === Number(role.id)).map((item) => Number(item.page_id)),
      })) });
    }
    if (method === "POST" || (method === "PUT" && id)) {
      const name = cleanText(body.name, "Role name", 80);
      const description = cleanText(body.description || "", "Description", 255, false);
      const pageIds = Array.isArray(body.page_ids) ? [...new Set(body.page_ids.map(positiveId).filter(Boolean))] : [];
      const connection = await db.getConnection();
      try {
        await connection.beginTransaction();
        let roleId = id;
        if (method === "POST") {
          const [result] = await connection.execute("INSERT INTO roles (name, description) VALUES (?, ?)", [name, description]);
          roleId = Number(result.insertId);
        } else {
          const [[existing]] = await connection.execute("SELECT is_system_admin FROM roles WHERE id = ?", [id]);
          if (!existing) {
            await connection.rollback();
            return json(res, 404, { error: "Role not found." });
          }
          await connection.execute("UPDATE roles SET name = ?, description = ? WHERE id = ?", [name, description, id]);
          await connection.execute("DELETE FROM roles_pages WHERE role_id = ?", [id]);
        }
        for (const pageId of pageIds) {
          await connection.execute("INSERT INTO roles_pages (role_id, page_id) VALUES (?, ?)", [roleId, pageId]);
        }
        await connection.commit();
        return json(res, method === "POST" ? 201 : 200, { id: roleId });
      } catch (error) {
        await connection.rollback();
        if (error.code === "ER_DUP_ENTRY") throw Object.assign(new Error("A role with that name already exists."), { status: 409 });
        if (error.code === "ER_NO_REFERENCED_ROW_2") throw Object.assign(new Error("One or more selected pages no longer exist."), { status: 400 });
        throw error;
      } finally {
        connection.release();
      }
    }
    if (method === "DELETE" && id) {
      const [[role]] = await db.execute("SELECT is_system_admin FROM roles WHERE id = ?", [id]);
      if (!role) return json(res, 404, { error: "Role not found." });
      if (role.is_system_admin) return json(res, 400, { error: "The system Administrator role cannot be deleted." });
      const [result] = await db.execute("DELETE FROM roles WHERE id = ?", [id]);
      return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: "Role not found." });
    }
  }

  if (resource === "users") {
    if (method === "GET" && !id) {
      const [rows] = await db.execute(
        `SELECT u.id, u.name, u.email, u.role_id, u.is_active, r.name AS role_name
         FROM users u JOIN roles r ON r.id = u.role_id ORDER BY u.name`,
      );
      return json(res, 200, { users: rows.map((row) => ({ ...row, id: Number(row.id), role_id: Number(row.role_id), is_active: Boolean(row.is_active) })) });
    }
    if (method === "POST" || (method === "PUT" && id)) {
      const name = cleanText(body.name, "Name", 120);
      const email = cleanText(body.email, "Email", 190).toLowerCase();
      const roleId = positiveId(body.role_id);
      if (!roleId) throw Object.assign(new Error("Choose a role."), { status: 400 });
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Object.assign(new Error("Enter a valid email address."), { status: 400 });
      const active = body.is_active === false || body.is_active === 0 ? 0 : 1;
      if (method === "POST") {
        const password = passwordValue(body.password);
        if (password.length < 10) throw Object.assign(new Error("Password must be at least 10 characters."), { status: 400 });
        const hash = await bcrypt.hash(password, 12);
        const [result] = await db.execute(
          "INSERT INTO users (name, email, password_hash, role_id, is_active) VALUES (?, ?, ?, ?, ?)",
          [name, email, hash, roleId, active],
        );
        return json(res, 201, { id: Number(result.insertId) });
      }
      const fields = [name, email, roleId, active];
      let sql = "UPDATE users SET name = ?, email = ?, role_id = ?, is_active = ?";
      if (body.password) {
        const password = passwordValue(body.password);
        if (password.length < 10) throw Object.assign(new Error("Password must be at least 10 characters."), { status: 400 });
        sql += ", password_hash = ?";
        fields.push(await bcrypt.hash(password, 12));
      }
      sql += " WHERE id = ?";
      fields.push(id);
      const [result] = await db.execute(sql, fields);
      return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: "User not found." });
    }
    if (method === "DELETE" && id) {
      if (Number(admin.id) === id) return json(res, 400, { error: "You cannot delete your own account." });
      const [result] = await db.execute("DELETE FROM users WHERE id = ?", [id]);
      return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: "User not found." });
    }
  }
  json(res, 405, { error: "Unsupported operation." });
}

async function dataRoutes(db, req, res, parts, method) {
  const resource = parts[0];
  const id = parts[1] ? positiveId(parts[1]) : null;
  if (parts[1] && !id) return json(res, 400, { error: "Invalid record ID." });
  const permissionSlugs = resource === "courses"
    ? method === "GET" ? ["course", "student", "add-student"] : ["course"]
    : method === "POST" && !id ? ["add-student"] : ["student"];
  const user = await requirePage(req, res, db, permissionSlugs);
  if (!user) return;
  const body = method === "GET" || method === "DELETE" ? {} : await readBody(req);

  if (resource === "courses") {
    if (method === "GET") {
      const [rows] = await db.execute("SELECT id, code, name, description FROM courses ORDER BY name");
      return json(res, 200, { courses: rows });
    }
    if (method === "POST") {
      const [result] = await db.execute("INSERT INTO courses (code, name, description) VALUES (?, ?, ?)", [
        cleanText(body.code, "Course code", 30), cleanText(body.name, "Course name", 120),
        cleanText(body.description || "", "Description", 500, false),
      ]);
      return json(res, 201, { id: Number(result.insertId) });
    }
    if (method === "PUT" && id) {
      await db.execute("UPDATE courses SET code = ?, name = ?, description = ? WHERE id = ?", [
        cleanText(body.code, "Course code", 30), cleanText(body.name, "Course name", 120),
        cleanText(body.description || "", "Description", 500, false), id,
      ]);
      return json(res, 200, { ok: true });
    }
    if (method === "DELETE" && id) {
      const [result] = await db.execute("DELETE FROM courses WHERE id = ?", [id]);
      return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: "Course not found." });
    }
  }
  if (resource === "students") {
    if (method === "GET") {
      const [rows] = await db.execute(
        `SELECT s.id, s.student_no, s.name, s.email, s.course_id, c.name AS course_name, s.status
         FROM students s LEFT JOIN courses c ON c.id = s.course_id ORDER BY s.name`,
      );
      return json(res, 200, { students: rows });
    }
    if (method === "POST") {
      const [result] = await db.execute(
        "INSERT INTO students (student_no, name, email, course_id, status) VALUES (?, ?, ?, ?, ?)",
        [cleanText(body.student_no, "Student ID", 40), cleanText(body.name, "Name", 120),
          cleanText(body.email || "", "Email", 190, false), positiveId(body.course_id), body.status === "Inactive" ? "Inactive" : "Active"],
      );
      return json(res, 201, { id: Number(result.insertId) });
    }
    if (method === "PUT" && id) {
      await db.execute(
        "UPDATE students SET student_no = ?, name = ?, email = ?, course_id = ?, status = ? WHERE id = ?",
        [cleanText(body.student_no, "Student ID", 40), cleanText(body.name, "Name", 120),
          cleanText(body.email || "", "Email", 190, false), positiveId(body.course_id), body.status === "Inactive" ? "Inactive" : "Active", id],
      );
      return json(res, 200, { ok: true });
    }
    if (method === "DELETE" && id) {
      const [result] = await db.execute("DELETE FROM students WHERE id = ?", [id]);
      return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: "Student not found." });
    }
  }
  json(res, 405, { error: "Unsupported operation." });
}

export default async function handler(req, res) {
  try {
    const db = getPool();
    const parts = routePath(req);
    const method = req.method || "GET";
    if (parts[0] === "auth" && parts[1] === "setup-status" && method === "GET") return await setupStatus(db, res);
    if (parts[0] === "auth" && parts[1] === "bootstrap" && method === "POST") return await bootstrap(db, req, res);
    if (parts[0] === "auth" && parts[1] === "login" && method === "POST") return await login(db, req, res);
    if (parts[0] === "auth" && parts[1] === "logout" && method === "POST") {
      return json(res, 200, { ok: true }, { "Set-Cookie": sessionCookie("", 0) });
    }
    if (parts[0] === "auth" && parts[1] === "me" && method === "GET") {
      const user = await requireUser(req, res, db);
      if (user) json(res, 200, { user: publicUser(user) });
      return;
    }
    if (parts[0] === "menu" && method === "GET") {
      const user = await requireUser(req, res, db);
      if (user) await listMenu(db, user, res);
      return;
    }
    if (["modules", "pages", "roles", "users"].includes(parts[0])) {
      return await adminRoutes(db, req, res, parts, method);
    }
    if (["courses", "students"].includes(parts[0])) {
      return await dataRoutes(db, req, res, parts, method);
    }
    json(res, 404, { error: "API endpoint not found." });
  } catch (error) {
    console.error("CollegeERP API error:", error);
    const status = error.status
      || (error.code === "ER_DUP_ENTRY" ? 409 : null)
      || (["ER_NO_REFERENCED_ROW_2", "ER_ROW_IS_REFERENCED_2"].includes(error.code) ? 409 : null)
      || 500;
    const message = error.status ? error.message
      : error.code === "ER_DUP_ENTRY" ? "A record with that value already exists."
      : ["ER_NO_REFERENCED_ROW_2", "ER_ROW_IS_REFERENCED_2"].includes(error.code) ? "This record is in use or a related record no longer exists."
      : "The request could not be completed.";
    json(res, status, { error: message });
  }
}
