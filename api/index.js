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
import { handlePlatformRoutes } from "../lib/platform.js";
import { handleTimetableRoutes } from "../lib/timetable.js";
import { handleAcademicRoutes } from "../lib/academic.js";
import { handleAllocationRoutes } from "../lib/allocations.js";
import { handleAttendanceRoutes } from "../lib/attendance.js";
import { handleNotificationRoutes } from "../lib/notifications.js";
import { handleExamRoutes } from "../lib/exams.js";
import { handlePortalRoutes } from "../lib/portal.js";
import { handleClassroomRoutes } from "../lib/classroom.js";
import { handleClubRoutes } from "../lib/clubs.js";
import { handleMessageRoutes } from "../lib/messages.js";

export const routePath = (req) => {
  const url = new URL(req.url, "http://localhost");
  const forwardedPath = url.searchParams.get("__path");
  if (forwardedPath !== null) {
    const target = new URL(`/api/${forwardedPath}`, url.origin);
    req.url = `${target.pathname}${target.search}`;
  }
  return new URL(req.url, "http://localhost").pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
};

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
      "SELECT id, name, is_system_admin FROM roles WHERE name = 'Superadmin' AND is_system_admin = TRUE AND college_id IS NULL LIMIT 1 FOR UPDATE",
    );
    if (!role) {
      throw Object.assign(new Error("Superadmin role is missing. Import database/schema.sql first."), { status: 503 });
    }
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
    const user = { id: Number(result.insertId), name, email, role_id: Number(role.id), role_name: role.name, is_system_admin: true };
    const cookie = sessionCookie(createSession(user));
    await connection.commit();
    json(res, 201, { user: publicUser(user) }, { "Set-Cookie": cookie });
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
  const identifier = cleanText(body.identifier || body.email, "Email or username", 190).toLowerCase();
  const password = passwordValue(body.password);
  const [rows] = await db.execute(
    `SELECT u.id, u.organization_id, u.college_id, u.username, u.name, u.email,
            u.password_hash, u.role_id, u.is_active, u.must_change_password,
            r.name AS role_name, r.is_system_admin, lp.slug AS landing_page_slug
     FROM users u JOIN roles r ON r.id = u.role_id
     LEFT JOIN pages lp ON lp.id = r.landing_page_id
    LEFT JOIN colleges c ON c.id = u.college_id
    LEFT JOIN organizations o ON o.id = u.organization_id
     WHERE (LOWER(u.email) = ? OR LOWER(u.username) = ?)
       AND (u.college_id IS NULL OR (c.is_active = TRUE AND o.is_active = TRUE))
     LIMIT 1`,
    [identifier, identifier],
  );
  const user = rows[0];
  if (!user || !user.is_active || !(await bcrypt.compare(password, user.password_hash))) {
    json(res, 401, { error: "Email or password is incorrect." });
    return;
  }
  const token = createSession(user);
  const isMobile = String(req.headers["x-client-type"] || "").toLowerCase() === "mobile";
  json(res, 200, isMobile ? { user: publicUser(user), token } : { user: publicUser(user) }, {
    "Set-Cookie": sessionCookie(token),
  });
}

async function changePassword(db, req, res) {
  const body = await readBody(req);
  const user = await requireUser(req, res, db, true);
  if (!user) return;
  const currentPassword = passwordValue(body.current_password);
  const newPassword = passwordValue(body.new_password);
  if (newPassword.length < 10) throw Object.assign(new Error("New password must be at least 10 characters."), { status: 400 });
  if (currentPassword === newPassword) throw Object.assign(new Error("Choose a password different from your current password."), { status: 400 });
  const [[record]] = await db.execute("SELECT password_hash FROM users WHERE id = ?", [user.id]);
  if (!record || !(await bcrypt.compare(currentPassword, record.password_hash))) {
    return json(res, 400, { error: "Current password is incorrect." });
  }
  await db.execute("UPDATE users SET password_hash = ?, must_change_password = FALSE WHERE id = ?", [
    await bcrypt.hash(newPassword, 12), user.id,
  ]);
  json(res, 200, { ok: true });
}

async function listMenu(db, user, res) {
  const [rows] = await db.execute(
    `SELECT m.id AS module_id, m.name AS module_name, m.slug AS module_slug,
            p.id AS page_id, p.name AS page_name, p.slug AS page_slug, p.path AS page_path
     FROM modules m
     LEFT JOIN pages p ON p.module_id = m.id
     LEFT JOIN roles_pages rp ON rp.page_id = p.id AND rp.role_id = ?
     LEFT JOIN college_modules cm ON cm.module_id = m.id AND cm.college_id = ?
     WHERE rp.page_id IS NOT NULL AND (? IS NULL OR cm.module_id IS NOT NULL OR m.slug = 'system-settings')
     ORDER BY m.sort_order, m.name, p.sort_order, p.name`,
    [user.role_id, user.college_id, user.college_id],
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
  const [resource, idPart] = parts;
  const admin = resource === "modules" || (resource === "pages" && method !== "GET")
    ? await requireAdmin(req, res, db)
    : await requirePage(req, res, db, [resource === "pages" ? "roles" : resource]);
  if (!admin) return;
  const id = idPart ? positiveId(idPart) : null;
  if (idPart && !id) return json(res, 400, { error: "Invalid record ID." });
  const body = method === "GET" || method === "DELETE" ? {} : await readBody(req);

  if (resource === "modules" && parts[2] === "pages" && id) {
    if (method === "GET") {
      const [rows] = await db.execute(
        `SELECT p.id, p.name, p.slug, p.path, p.module_id, m.name AS module_name
         FROM pages p LEFT JOIN modules m ON m.id = p.module_id
         ORDER BY p.name`,
      );
      return json(res, 200, { pages: rows.map((row) => ({
        ...row,
        id: Number(row.id),
        module_id: row.module_id === null ? null : Number(row.module_id),
      })) });
    }
    if (method === "PUT") {
      const pageIds = Array.isArray(body.page_ids) ? [...new Set(body.page_ids.map(positiveId).filter(Boolean))] : [];
      const connection = await db.getConnection();
      try {
        await connection.beginTransaction();
        await connection.execute("UPDATE pages SET module_id = NULL WHERE module_id = ?", [id]);
        if (pageIds.length) {
          const placeholders = pageIds.map(() => "?").join(", ");
          const [result] = await connection.execute(
            `UPDATE pages SET module_id = ? WHERE id IN (${placeholders})`,
            [id, ...pageIds],
          );
          if (result.affectedRows !== pageIds.length) {
            await connection.rollback();
            return json(res, 400, { error: "One or more selected pages no longer exist." });
          }
        }
        await connection.commit();
        return json(res, 200, { ok: true });
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    }
  }

  if (resource === "modules") {
    if (method === "GET" && !id) {
      const [rows] = await db.execute(
        `SELECT m.id, m.name, m.slug, m.sort_order,
                (SELECT COUNT(*) FROM pages p WHERE p.module_id = m.id) AS page_count
         FROM modules m ORDER BY m.sort_order, m.name`,
      );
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
         FROM pages p LEFT JOIN modules m ON m.id = p.module_id
         WHERE m.slug IS NULL OR m.slug <> 'platform-setup'
         ORDER BY m.sort_order, p.sort_order, p.name`,
      );
      return json(res, 200, { pages: rows });
    }
    if (method === "POST") {
      const [result] = await db.execute(
        "INSERT INTO pages (module_id, name, slug, path, sort_order) VALUES (?, ?, ?, ?, ?)",
        [
          positiveId(body.module_id),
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
      const [roles] = await db.execute(
        `SELECT r.id, r.name, r.description, r.is_system_admin, r.landing_page_id,
                p.name AS landing_page_name
         FROM roles r LEFT JOIN pages p ON p.id = r.landing_page_id
         WHERE r.college_id <=> ? ORDER BY r.name`,
        [admin.college_id],
      );
      const [assignments] = await db.execute(
        `SELECT rp.role_id, rp.page_id FROM roles_pages rp
         JOIN roles r ON r.id = rp.role_id WHERE r.college_id <=> ?`,
        [admin.college_id],
      );
      return json(res, 200, { roles: roles.map((role) => ({
        ...role,
        id: Number(role.id),
        is_system_admin: Boolean(role.is_system_admin),
        landing_page_id: role.landing_page_id === null ? null : Number(role.landing_page_id),
        page_ids: assignments.filter((item) => Number(item.role_id) === Number(role.id)).map((item) => Number(item.page_id)),
      })) });
    }
    if (method === "POST" || (method === "PUT" && id)) {
      const name = cleanText(body.name, "Role name", 80);
      const description = cleanText(body.description || "", "Description", 255, false);
      const pageIds = Array.isArray(body.page_ids) ? [...new Set(body.page_ids.map(positiveId).filter(Boolean))] : [];
      const landingPageId = positiveId(body.landing_page_id);
      if (landingPageId && !pageIds.includes(landingPageId)) {
        throw Object.assign(new Error("The landing page must also be selected under Page access."), { status: 400 });
      }
      const connection = await db.getConnection();
      try {
        await connection.beginTransaction();
        let roleId = id;
        if (method === "POST") {
          const [result] = await connection.execute(
            "INSERT INTO roles (college_id, name, description, landing_page_id) VALUES (?, ?, ?, ?)",
            [admin.college_id, name, description, landingPageId],
          );
          roleId = Number(result.insertId);
        } else {
          const [[existing]] = await connection.execute(
            "SELECT is_system_admin FROM roles WHERE id = ? AND college_id <=> ?",
            [id, admin.college_id],
          );
          if (!existing) {
            await connection.rollback();
            return json(res, 404, { error: "Role not found." });
          }
          await connection.execute(
            "UPDATE roles SET name = ?, description = ?, landing_page_id = ? WHERE id = ? AND college_id <=> ?",
            [name, description, landingPageId, id, admin.college_id],
          );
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
      const [[role]] = await db.execute(
        "SELECT is_system_admin FROM roles WHERE id = ? AND college_id <=> ?",
        [id, admin.college_id],
      );
      if (!role) return json(res, 404, { error: "Role not found." });
      if (role.is_system_admin) return json(res, 400, { error: "The system Administrator role cannot be deleted." });
      const [result] = await db.execute("DELETE FROM roles WHERE id = ?", [id]);
      return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: "Role not found." });
    }
  }

  if (resource === "users") {
    if (method === "GET" && !id) {
      const [rows] = await db.execute(
        `SELECT u.id, u.username, u.name, u.email, u.role_id, u.is_active, r.name AS role_name
         FROM users u JOIN roles r ON r.id = u.role_id
         WHERE u.college_id <=> ? ORDER BY u.name`,
        [admin.college_id],
      );
      return json(res, 200, { users: rows.map((row) => ({ ...row, id: Number(row.id), role_id: Number(row.role_id), is_active: Boolean(row.is_active) })) });
    }
    if (method === "POST" || (method === "PUT" && id)) {
      const name = cleanText(body.name, "Name", 120);
      const email = cleanText(body.email || "", "Email", 190, false).toLowerCase();
      const username = cleanText(body.username || "", "Username", 120, false);
      const roleId = positiveId(body.role_id);
      if (!roleId) throw Object.assign(new Error("Choose a role."), { status: 400 });
      if (!email && !username) throw Object.assign(new Error("Enter an email address or username."), { status: 400 });
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Object.assign(new Error("Enter a valid email address."), { status: 400 });
      const identifiers = [...new Set([email, username].filter(Boolean).map((value) => value.toLowerCase()))];
      const identifierPlaceholders = identifiers.map(() => "?").join(", ");
      const identifierArgs = [...identifiers, ...identifiers];
      const excludeSelf = id ? " AND id <> ?" : "";
      if (id) identifierArgs.push(id);
      const [[collision]] = await db.execute(
        `SELECT id FROM users
         WHERE (LOWER(email) IN (${identifierPlaceholders}) OR LOWER(username) IN (${identifierPlaceholders}))${excludeSelf}
         LIMIT 1`,
        identifierArgs,
      );
      if (collision) throw Object.assign(new Error("That email or username is already in use."), { status: 409 });
      const [[validRole]] = await db.execute(
        "SELECT id FROM roles WHERE id = ? AND college_id <=> ?",
        [roleId, admin.college_id],
      );
      if (!validRole) throw Object.assign(new Error("Choose a role in your college."), { status: 400 });
      const active = body.is_active === false || body.is_active === 0 ? 0 : 1;
      if (method === "POST") {
        const password = passwordValue(body.password);
        if (password.length < 10) throw Object.assign(new Error("Password must be at least 10 characters."), { status: 400 });
        const hash = await bcrypt.hash(password, 12);
        const [result] = await db.execute(
          `INSERT INTO users (organization_id, college_id, username, name, email, password_hash, role_id, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [admin.organization_id, admin.college_id, username || null, name, email || null, hash, roleId, active],
        );
        return json(res, 201, { id: Number(result.insertId) });
      }
      const fields = [username || null, name, email || null, roleId, active];
      let sql = "UPDATE users SET username = ?, name = ?, email = ?, role_id = ?, is_active = ?";
      if (body.password) {
        const password = passwordValue(body.password);
        if (password.length < 10) throw Object.assign(new Error("Password must be at least 10 characters."), { status: 400 });
        sql += ", password_hash = ?";
        fields.push(await bcrypt.hash(password, 12));
      }
      sql += " WHERE id = ? AND college_id <=> ?";
      fields.push(id, admin.college_id);
      const [result] = await db.execute(sql, fields);
      return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: "User not found." });
    }
    if (method === "DELETE" && id) {
      if (Number(admin.id) === id) return json(res, 400, { error: "You cannot delete your own account." });
      const [result] = await db.execute(
        "DELETE FROM users WHERE id = ? AND college_id <=> ?",
        [id, admin.college_id],
      );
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
  const courseForCollege = async (value) => {
    if (value === null || value === undefined || value === "") return null;
    const courseId = positiveId(value);
    if (!courseId) throw Object.assign(new Error("Choose a valid course."), { status: 400 });
    const [[course]] = await db.execute(
      "SELECT id FROM courses WHERE id = ? AND college_id <=> ?",
      [courseId, user.college_id],
    );
    if (!course) throw Object.assign(new Error("Choose a course in this college."), { status: 400 });
    return courseId;
  };

  if (resource === "courses") {
    if (method === "GET") {
      const [rows] = await db.execute(
        `SELECT c.id, c.code, c.name, c.department_id, d.name AS department_name, c.description
         FROM courses c LEFT JOIN departments d ON d.id = c.department_id
         WHERE c.college_id <=> ? ORDER BY c.name`,
        [user.college_id],
      );
      return json(res, 200, { courses: rows });
    }
    if (method === "POST") {
      const [result] = await db.execute("INSERT INTO courses (college_id, code, name, description) VALUES (?, ?, ?, ?)", [
        user.college_id, cleanText(body.code, "Course code", 30), cleanText(body.name, "Course name", 120),
        cleanText(body.description || "", "Description", 500, false),
      ]);
      return json(res, 201, { id: Number(result.insertId) });
    }
    if (method === "PUT" && id) {
      await db.execute("UPDATE courses SET code = ?, name = ?, description = ? WHERE id = ? AND college_id <=> ?", [
        cleanText(body.code, "Course code", 30), cleanText(body.name, "Course name", 120),
        cleanText(body.description || "", "Description", 500, false), id, user.college_id,
      ]);
      return json(res, 200, { ok: true });
    }
    if (method === "DELETE" && id) {
      const [result] = await db.execute("DELETE FROM courses WHERE id = ? AND college_id <=> ?", [id, user.college_id]);
      return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: "Course not found." });
    }
  }
  if (resource === "students") {
    if (method === "GET") {
      const [rows] = await db.execute(
        `SELECT s.id, s.student_no, s.name, s.email, s.class_name, s.section,
                s.course_id, c.name AS course_name, s.status
         FROM students s LEFT JOIN courses c ON c.id = s.course_id
         WHERE s.college_id <=> ? ORDER BY s.name`,
        [user.college_id],
      );
      return json(res, 200, { students: rows });
    }
    if (method === "POST") {
      const [result] = await db.execute(
        "INSERT INTO students (college_id, student_no, name, email, class_name, section, course_id, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [user.college_id, cleanText(body.student_no, "Student ID", 40), cleanText(body.name, "Name", 120),
          cleanText(body.email || "", "Email", 190, false), cleanText(body.class_name || "", "Class", 80, false),
          cleanText(body.section || "", "Section", 80, false), await courseForCollege(body.course_id), body.status === "Inactive" ? "Inactive" : "Active"],
      );
      return json(res, 201, { id: Number(result.insertId) });
    }
    if (method === "PUT" && id) {
      await db.execute(
        "UPDATE students SET student_no = ?, name = ?, email = ?, class_name = ?, section = ?, course_id = ?, status = ? WHERE id = ? AND college_id <=> ?",
        [cleanText(body.student_no, "Student ID", 40), cleanText(body.name, "Name", 120),
          cleanText(body.email || "", "Email", 190, false), cleanText(body.class_name || "", "Class", 80, false),
          cleanText(body.section || "", "Section", 80, false), await courseForCollege(body.course_id), body.status === "Inactive" ? "Inactive" : "Active", id, user.college_id],
      );
      return json(res, 200, { ok: true });
    }
    if (method === "DELETE" && id) {
      const [result] = await db.execute("DELETE FROM students WHERE id = ? AND college_id <=> ?", [id, user.college_id]);
      return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: "Student not found." });
    }
  }
  json(res, 405, { error: "Unsupported operation." });
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.setHeader("Access-Control-Allow-Origin", req.headers.origin || "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Active-Student-Id, X-Client-Type");
    res.end();
    return;
  }
  if (String(req.headers["x-client-type"] || "").toLowerCase() === "mobile" || req.headers.origin) {
    res.setHeader("Access-Control-Allow-Origin", req.headers.origin || "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Active-Student-Id, X-Client-Type");
  }
  try {
    const db = getPool();
    const parts = routePath(req);
    const method = req.method || "GET";
    if (parts[0] === "auth" && parts[1] === "setup-status" && method === "GET") return await setupStatus(db, res);
    if (parts[0] === "auth" && parts[1] === "bootstrap" && method === "POST") return await bootstrap(db, req, res);
    if (parts[0] === "auth" && parts[1] === "login" && method === "POST") return await login(db, req, res);
    if (parts[0] === "auth" && parts[1] === "change-password" && method === "POST") return await changePassword(db, req, res);
    if (parts[0] === "auth" && parts[1] === "logout" && method === "POST") {
      return json(res, 200, { ok: true }, { "Set-Cookie": sessionCookie("", 0) });
    }
    if (parts[0] === "auth" && parts[1] === "me" && method === "GET") {
      const user = await requireUser(req, res, db, true);
      if (user) json(res, 200, { user: publicUser(user) });
      return;
    }
    if (parts[0] === "menu" && method === "GET") {
      const user = await requireUser(req, res, db);
      if (user) await listMenu(db, user, res);
      return;
    }
    if (parts[0] === "academic") {
      return await handleAcademicRoutes(db, req, res, parts.slice(1), method);
    }
    if (parts[0] === "attendance") return await handleAttendanceRoutes(db, req, res, parts.slice(1), method);
    if (parts[0] === "notifications") return await handleNotificationRoutes(db, req, res, parts.slice(1), method);
    if (parts[0] === "messages") return await handleMessageRoutes(db, req, res, parts.slice(1), method);
    if (parts[0] === "exams") return await handleExamRoutes(db, req, res, parts.slice(1), method);
    if (parts[0] === "portal") return await handlePortalRoutes(db, req, res, parts.slice(1), method);
    if (parts[0] === "classroom") return await handleClassroomRoutes(db, req, res, parts, method);
    if (parts[0] === "clubs") return await handleClubRoutes(db, req, res, parts.slice(1), method);
    if (parts[0] === "meta-data") {
      return await handleAcademicRoutes(db, req, res, parts, method);
    }
    if (["organizations", "colleges"].includes(parts[0])) {
      return await handlePlatformRoutes(db, req, res, parts, method);
    }
    if (["periods", "timetable"].includes(parts[0])) {
      return await handleTimetableRoutes(db, req, res, parts, method);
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
      : ["ER_NO_SUCH_TABLE", "ER_BAD_FIELD_ERROR"].includes(error.code) ? "The database schema is missing or outdated. Apply the required schema scripts."
      : error.code === "ER_ACCESS_DENIED_ERROR" ? "Database authentication failed. Verify DB_USER and DB_PASSWORD."
      : ["ER_TABLEACCESS_DENIED_ERROR", "ER_COLUMNACCESS_DENIED_ERROR", "ER_SPECIFIC_ACCESS_DENIED_ERROR"].includes(error.code)
        ? "The database account lacks permission to read required CollegeERP data. Grant it SELECT access to the application database."
      : ["ECONNREFUSED", "ETIMEDOUT", "ENOTFOUND", "PROTOCOL_CONNECTION_LOST"].includes(error.code) ? "Could not connect to TiDB. Verify DB_HOST, DB_PORT, and network access."
      : error.code ? `The request could not be completed (${error.code}). Check the Vercel function logs.`
      : "The request could not be completed.";
    json(res, status, { error: message });
  }
}
