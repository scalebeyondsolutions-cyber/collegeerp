import { createHmac, timingSafeEqual } from "node:crypto";
import mysql from "mysql2/promise";

let pool = null;

export function getPool() {
  if (!process.env.DB_HOST || !process.env.DB_USER || !process.env.DB_NAME) {
    throw Object.assign(
      new Error("Database configuration is incomplete. Set DB_HOST, DB_USER, and DB_NAME."),
      { status: 500 },
    );
  }
  if (!pool) {
    pool = mysql.createPool({
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT || 4000),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      waitForConnections: true,
      connectionLimit: 5,
      queueLimit: 0,
      dateStrings: ["DATE"],
      ssl: process.env.DB_SSL === "false" ? undefined : { minVersion: "TLSv1.2" },
    });
  }
  return pool;
}

export function json(res, status, data, headers = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  Object.entries(headers).forEach(([key, value]) => res.setHeader(key, value));
  res.end(JSON.stringify(data));
}

export async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  let raw = "";
  for await (const chunk of req) raw += chunk;
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw Object.assign(new Error("Request body must be valid JSON."), { status: 400 });
  }
}

function sessionSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw Object.assign(
      new Error("SESSION_SECRET must be configured with at least 32 characters."),
      { status: 500 },
    );
  }
  return secret;
}

function sign(value) {
  return createHmac("sha256", sessionSecret()).update(value).digest("base64url");
}

export function createSession(user) {
  const payload = Buffer.from(JSON.stringify({
    id: user.id,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 12,
  })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function readSession(req) {
  const authHeader = req.headers.authorization || req.headers.Authorization || "";
  let token = "";
  if (typeof authHeader === "string" && authHeader.toLowerCase().startsWith("bearer ")) {
    token = authHeader.slice(7).trim();
  }
  if (!token) {
    const cookie = (req.headers.cookie || "")
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith("collegeerp_session="));
    if (cookie) token = cookie.slice("collegeerp_session=".length);
  }
  if (!token) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = sign(payload);
  const actualBytes = Buffer.from(signature);
  const expectedBytes = Buffer.from(expected);
  if (actualBytes.length !== expectedBytes.length || !timingSafeEqual(actualBytes, expectedBytes)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!Number.isInteger(data.id) || data.exp <= Math.floor(Date.now() / 1000)) return null;
    return data;
  } catch {
    return null;
  }
}

export function sessionCookie(token, maxAge = 60 * 60 * 12) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `collegeerp_session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export async function getUser(req, db) {
  const session = readSession(req);
  if (!session) return null;
  const [rows] = await db.execute(
    `SELECT u.id, u.organization_id, u.college_id, u.username, u.name, u.email,
            u.role_id, u.is_active, u.must_change_password, r.name AS role_name, r.is_system_admin,
            lp.slug AS landing_page_slug
     FROM users u JOIN roles r ON r.id = u.role_id
     LEFT JOIN pages lp ON lp.id = r.landing_page_id
     LEFT JOIN colleges c ON c.id = u.college_id
     LEFT JOIN organizations o ON o.id = u.organization_id
     WHERE u.id = ? AND (u.college_id IS NULL OR (c.is_active = TRUE AND o.is_active = TRUE))`,
    [session.id],
  );
  return rows[0]?.is_active ? rows[0] : null;
}

export function publicUser(user) {
  return {
    id: Number(user.id),
    organization_id: user.organization_id ? Number(user.organization_id) : null,
    college_id: user.college_id ? Number(user.college_id) : null,
    username: user.username || null,
    name: user.name,
    email: user.email || null,
    role_id: Number(user.role_id),
    role_name: user.role_name,
    is_system_admin: Boolean(user.is_system_admin),
    must_change_password: Boolean(user.must_change_password),
    landing_page_slug: user.landing_page_slug || null,
  };
}

export async function requireUser(req, res, db, allowPasswordChange = false) {
  const user = await getUser(req, db);
  if (!user) {
    json(res, 401, { error: "Please sign in to continue." });
    return null;
  }
  if (user.must_change_password && !allowPasswordChange) {
    json(res, 403, { error: "Change your temporary password before continuing." });
    return null;
  }
  return user;
}

export async function requireAdmin(req, res, db) {
  const user = await requireUser(req, res, db);
  if (!user) return null;
  if (!user.is_system_admin) {
    json(res, 403, { error: "Administrator access is required." });
    return null;
  }
  return user;
}

export async function requirePage(req, res, db, pageSlugs) {
  const user = await requireUser(req, res, db);
  if (!user) return null;
  if (user.is_system_admin) return user;
  const placeholders = pageSlugs.map(() => "?").join(", ");
  const [rows] = await db.execute(
    `SELECT 1 FROM roles_pages rp
     JOIN pages p ON p.id = rp.page_id
     JOIN modules m ON m.id = p.module_id
     WHERE rp.role_id = ? AND p.slug IN (${placeholders})
       AND (? IS NULL OR m.slug = 'system-settings' OR EXISTS (
         SELECT 1 FROM college_modules cm
         WHERE cm.college_id = ? AND cm.module_id = m.id
       ))
     LIMIT 1`,
    [user.role_id, ...pageSlugs, user.college_id, user.college_id],
  );
  if (!rows.length) {
    json(res, 403, { error: "Your role does not have access to this page." });
    return null;
  }
  return user;
}

export function positiveId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function cleanText(value, field, maxLength, required = true) {
  const text = typeof value === "string" ? value.trim() : "";
  if (required && !text) throw Object.assign(new Error(`${field} is required.`), { status: 400 });
  if (text.length > maxLength) throw Object.assign(new Error(`${field} must be ${maxLength} characters or fewer.`), { status: 400 });
  return text;
}
