import bcrypt from "bcryptjs";
import { cleanText, json, positiveId, readBody, requireAdmin } from "./api.js";

const logoPattern = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;

function optionalText(value, field, maxLength) {
  return cleanText(value || "", field, maxLength, false);
}

function logoValue(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || value.length > 2_500_000 || !logoPattern.test(value)) {
    throw Object.assign(new Error("Logo must be a PNG, JPEG, or WebP image smaller than 2 MB."), { status: 400 });
  }
  return value;
}

function moduleIds(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map(positiveId).filter(Boolean))];
}

async function validateModuleIds(db, ids, allowedIds = null) {
  if (!ids.length) return [];
  const placeholders = ids.map(() => "?").join(", ");
  const [rows] = await db.execute(
    `SELECT id FROM modules WHERE id IN (${placeholders}) AND slug NOT IN ('platform-setup', 'system-settings')`,
    ids,
  );
  const validIds = rows.map((row) => Number(row.id));
  if (validIds.length !== ids.length) {
    throw Object.assign(new Error("Choose valid application modules."), { status: 400 });
  }
  if (allowedIds && validIds.some((id) => !allowedIds.includes(id))) {
    throw Object.assign(new Error("A college can only use modules assigned to its organization."), { status: 400 });
  }
  return validIds;
}

function organizationValues(body) {
  const code = cleanText(body.code, "Code", 40);
  if (!/^[a-zA-Z0-9._-]+$/.test(code)) throw Object.assign(new Error("Code may contain letters, numbers, dots, underscores, and hyphens only."), { status: 400 });
  const name = cleanText(body.name, "Name", 120);
  const email = cleanText(body.email_id, "Email Id", 190).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw Object.assign(new Error("Enter a valid Email Id."), { status: 400 });
  }
  return [
    code, name, optionalText(body.organisation || name, "Organisation", 180),
    optionalText(body.address_line_1, "Address Line 1", 180), optionalText(body.address_line_2, "Address Line 2", 180),
    optionalText(body.location, "Location", 120), optionalText(body.country, "Country", 100),
    optionalText(body.state, "State", 100), optionalText(body.district, "District", 100),
    optionalText(body.pincode, "PinCode", 20), optionalText(body.mobile_no, "Mobile No", 30),
    email, optionalText(body.contact_person, "Contact Person", 120),
    optionalText(body.contact_no, "Contact No", 30), optionalText(body.gst, "GST", 40),
    optionalText(body.pan, "PAN", 20), optionalText(body.msme, "MSME", 80),
    logoValue(body.logo_data_url), body.is_active === false || body.is_active === 0 ? 0 : 1,
  ];
}

function collegeValues(body) {
  const code = cleanText(body.code, "Code", 40);
  if (!/^[a-zA-Z0-9._-]+$/.test(code)) throw Object.assign(new Error("Code may contain letters, numbers, dots, underscores, and hyphens only."), { status: 400 });
  const organizationId = positiveId(body.organization_id);
  if (!organizationId) throw Object.assign(new Error("Choose an organization."), { status: 400 });
  const name = cleanText(body.name, "Name", 120);
  const email = cleanText(body.email_id, "Email Id", 190).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw Object.assign(new Error("Enter a valid Email Id."), { status: 400 });
  }
  const licenseFrom = optionalDate(body.license_valid_from, "License Valid From");
  const licenseTo = optionalDate(body.license_valid_to, "License Valid To");
  if (licenseFrom && licenseTo && licenseFrom > licenseTo) {
    throw Object.assign(new Error("License Valid To must be on or after License Valid From."), { status: 400 });
  }
  return [
    organizationId, code, name, optionalText(body.company || name, "Company", 180),
    optionalText(body.address_line_1, "Address Line 1", 180), optionalText(body.address_line_2, "Address Line 2", 180),
    optionalText(body.location, "Location", 120), optionalText(body.country, "Country", 100),
    optionalText(body.state, "State", 100), optionalText(body.district, "District", 100),
    optionalText(body.pincode, "PinCode", 20), optionalText(body.mobile_no, "Mobile No", 30),
    email, optionalText(body.contact_person, "Contact Person", 120),
    optionalText(body.contact_no, "Contact No", 30), optionalText(body.gst, "GST", 40),
    optionalText(body.pan, "PAN", 20), optionalText(body.msme, "MSME", 80),
    licenseFrom, licenseTo,
    logoValue(body.logo_data_url), body.is_active === false || body.is_active === 0 ? 0 : 1,
  ];
}

function optionalDate(value, field) {
  if (!value) return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)
    || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) {
    throw Object.assign(new Error(`${field} must be a valid date.`), { status: 400 });
  }
  return value;
}

async function getOrganizationModuleIds(db, organizationId) {
  const [rows] = await db.execute("SELECT module_id FROM organization_modules WHERE organization_id = ?", [organizationId]);
  return rows.map((row) => Number(row.module_id));
}

async function replaceAssignments(db, table, ownerColumn, ownerId, ids) {
  await db.execute(`DELETE FROM ${table} WHERE ${ownerColumn} = ?`, [ownerId]);
  for (const id of ids) await db.execute(`INSERT INTO ${table} (${ownerColumn}, module_id) VALUES (?, ?)`, [ownerId, id]);
}

async function getDetail(db, resource, id) {
  if (resource === "organizations") {
    const [rows] = await db.execute("SELECT * FROM organizations WHERE id = ?", [id]);
    if (!rows[0]) return null;
    return { ...rows[0], module_ids: await getOrganizationModuleIds(db, id) };
  }
  const [rows] = await db.execute("SELECT * FROM colleges WHERE id = ?", [id]);
  if (!rows[0]) return null;
  const [modules] = await db.execute("SELECT module_id FROM college_modules WHERE college_id = ?", [id]);
  return { ...rows[0], module_ids: modules.map((row) => Number(row.module_id)) };
}

async function listRows(db, resource, req, res) {
  const url = new URL(req.url, "http://localhost");
  const search = (url.searchParams.get("search") || "").trim().slice(0, 100);
  const page = Math.min(1_000_000, Math.max(1, Number.parseInt(url.searchParams.get("page") || "1", 10) || 1));
  const offset = (page - 1) * 25;
  const term = `%${search}%`;
  if (resource === "organizations") {
    const [count] = await db.execute("SELECT COUNT(*) AS total FROM organizations WHERE name LIKE ? OR code LIKE ?", [term, term]);
    const [rows] = await db.execute(
      `SELECT o.id, o.code, o.name, o.organisation, o.email_id, o.is_active
       FROM organizations o WHERE o.name LIKE ? OR o.code LIKE ?
       ORDER BY o.name LIMIT 25 OFFSET ${offset}`,
      [term, term],
    );
    return json(res, 200, { organizations: rows, total: Number(count[0].total), page, page_size: 25 });
  }
  const [count] = await db.execute(
    `SELECT COUNT(*) AS total FROM colleges c
     JOIN organizations o ON o.id = c.organization_id
     WHERE c.name LIKE ? OR c.code LIKE ?`,
    [term, term],
  );
  const [rows] = await db.execute(
    `SELECT c.id, c.code, c.name, c.company, c.email_id, c.is_active,
            c.organization_id, o.name AS organization_name
     FROM colleges c JOIN organizations o ON o.id = c.organization_id
     WHERE c.name LIKE ? OR c.code LIKE ?
     ORDER BY c.name LIMIT 25 OFFSET ${offset}`,
    [term, term],
  );
  return json(res, 200, { colleges: rows, total: Number(count[0].total), page, page_size: 25 });
}

async function saveOrganization(db, req, res, id) {
  const body = await readBody(req);
  const values = organizationValues(body);
  const ids = await validateModuleIds(db, moduleIds(body.module_ids));
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    let organizationId = id;
    if (id) {
      const [[existing]] = await connection.execute("SELECT id FROM organizations WHERE id = ? FOR UPDATE", [id]);
      if (!existing) {
        await connection.rollback();
        return json(res, 404, { error: "Organization not found." });
      }
      const [result] = await connection.execute(
        `UPDATE organizations SET code=?, name=?, organisation=?, address_line_1=?, address_line_2=?,
         location=?, country=?, state=?, district=?, pincode=?, mobile_no=?, email_id=?, contact_person=?,
         contact_no=?, gst=?, pan=?, msme=?, logo_data_url=?, is_active=? WHERE id=?`,
        [...values, id],
      );
      if (!result) throw new Error("Organization update failed.");
    } else {
      const [result] = await connection.execute(
        `INSERT INTO organizations (code, name, organisation, address_line_1, address_line_2,
         location, country, state, district, pincode, mobile_no, email_id, contact_person,
         contact_no, gst, pan, msme, logo_data_url, is_active)
         VALUES (${values.map(() => "?").join(", ")})`,
        values,
      );
      organizationId = Number(result.insertId);
    }
    await replaceAssignments(connection, "organization_modules", "organization_id", organizationId, ids);
    await connection.execute(
      `DELETE FROM college_modules
       WHERE college_id IN (SELECT id FROM colleges WHERE organization_id = ?)
         AND module_id NOT IN (
           SELECT module_id FROM organization_modules WHERE organization_id = ?
         )`,
      [organizationId, organizationId],
    );
    await connection.commit();
    json(res, id ? 200 : 201, { id: organizationId });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function saveCollege(db, req, res, id) {
  const body = await readBody(req);
  const values = collegeValues(body);
  const organizationId = values[0];
  const [[organization]] = await db.execute("SELECT id, is_active FROM organizations WHERE id = ?", [organizationId]);
  if (!organization || (!id && !organization.is_active)) throw Object.assign(new Error("Choose an active organization."), { status: 400 });
  const organizationModuleIds = await getOrganizationModuleIds(db, organizationId);
  const ids = await validateModuleIds(db, moduleIds(body.module_ids), organizationModuleIds);
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    let collegeId = id;
    let roleId;
    if (id) {
      const [[existing]] = await connection.execute("SELECT id FROM colleges WHERE id = ? FOR UPDATE", [id]);
      if (!existing) {
        await connection.rollback();
        return json(res, 404, { error: "College not found." });
      }
      const [result] = await connection.execute(
        `UPDATE colleges SET organization_id=?, code=?, name=?, company=?, address_line_1=?, address_line_2=?,
         location=?, country=?, state=?, district=?, pincode=?, mobile_no=?, email_id=?, contact_person=?,
         contact_no=?, gst=?, pan=?, msme=?, license_valid_from=?, license_valid_to=?, logo_data_url=?,
         is_active=? WHERE id=?`,
        [...values, id],
      );
      if (!result) throw new Error("College update failed.");
      const [roles] = await connection.execute(
        "SELECT id FROM roles WHERE college_id = ? AND name = 'Administration' LIMIT 1",
        [id],
      );
      roleId = roles[0]?.id;
      if (roleId) {
        await connection.execute(
          `UPDATE users SET organization_id = ?, username = ?
           WHERE college_id = ? AND role_id = ? AND username LIKE 'admin.%'`,
          [organizationId, `admin.${String(values[1]).toLowerCase()}`, id, roleId],
        );
      }
    } else {
      const [result] = await connection.execute(
        `INSERT INTO colleges (organization_id, code, name, company, address_line_1, address_line_2,
         location, country, state, district, pincode, mobile_no, email_id, contact_person,
         contact_no, gst, pan, msme, license_valid_from, license_valid_to, logo_data_url, is_active)
         VALUES (${values.map(() => "?").join(", ")})`,
        values,
      );
      collegeId = Number(result.insertId);
      const username = `admin.${String(values[1]).toLowerCase()}`;
      const passwordHash = await bcrypt.hash("admin@123", 12);
      const [roleResult] = await connection.execute(
        "INSERT INTO roles (college_id, name, description) VALUES (?, 'Administration', 'Default college administrator role.')",
        [collegeId],
      );
      roleId = Number(roleResult.insertId);
      const [userResult] = await connection.execute(
        `INSERT INTO users (organization_id, college_id, username, name, email, password_hash, role_id, is_active, must_change_password)
         VALUES (?, ?, ?, ?, NULL, ?, ?, ?, TRUE)`,
        [organizationId, collegeId, username, `${values[2]} Administrator`, passwordHash, roleId, values[21]],
      );
      if (!userResult.insertId) throw new Error("College administrator account could not be created.");
    }
    const [systemModule] = await connection.execute("SELECT id FROM modules WHERE slug = 'system-settings' LIMIT 1");
    const selectedModuleIds = [...new Set([...ids, ...systemModule.map((item) => Number(item.id))])];
    await replaceAssignments(connection, "college_modules", "college_id", collegeId, ids);
    if (roleId) {
      await connection.execute("DELETE FROM roles_pages WHERE role_id = ?", [roleId]);
      if (selectedModuleIds.length) {
        const placeholders = selectedModuleIds.map(() => "?").join(", ");
        await connection.execute(
          `INSERT INTO roles_pages (role_id, page_id)
           SELECT ?, id FROM pages WHERE module_id IN (${placeholders})`,
          [roleId, ...selectedModuleIds],
        );
      }
    }
    await connection.execute("UPDATE users SET is_active = ? WHERE college_id = ?", [values[21], collegeId]);
    await connection.commit();
    const response = { id: collegeId };
    if (!id) response.admin_credentials = { username: `admin.${String(values[1]).toLowerCase()}`, password: "admin@123", must_change_password: true };
    json(res, id ? 200 : 201, response);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function handlePlatformRoutes(db, req, res, parts, method) {
  const resource = parts[0];
  if (!["organizations", "colleges"].includes(resource)) return false;
  const admin = await requireAdmin(req, res, db);
  if (!admin) return true;
  const id = parts[1] ? positiveId(parts[1]) : null;
  if (parts[1] === "organizations" && resource === "colleges" && method === "GET") {
    const [rows] = await db.execute("SELECT id, name, is_active FROM organizations ORDER BY name");
    json(res, 200, { organizations: rows });
    return true;
  }
  if (parts[1] && !id) {
    return json(res, 400, { error: "Invalid record ID." }), true;
  }
  if (method === "GET" && !id) {
    await listRows(db, resource, req, res);
    return true;
  }
  if (method === "GET" && id) {
    const row = await getDetail(db, resource, id);
    json(res, row ? 200 : 404, row || { error: `${resource === "organizations" ? "Organization" : "College"} not found.` });
    return true;
  }
  if ((method === "POST" && !id) || (method === "PUT" && id)) {
    await saveResource(db, req, res, resource, id);
    return true;
  }
  json(res, 405, { error: "Unsupported operation." });
  return true;
}

async function saveResource(db, req, res, resource, id) {
  if (resource === "organizations") return saveOrganization(db, req, res, id);
  return saveCollege(db, req, res, id);
}
