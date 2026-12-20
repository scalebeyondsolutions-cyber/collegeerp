import { cleanText, json, positiveId, readBody, requirePage } from "./api.js";
import { handleProfileOptions, handleProfileRoutes } from "./profiles.js";
import { handleAllocationRoutes } from "./allocations.js";
import { handleAcademicAssignmentRoutes } from "./academic-assignments.js";

const META_NAMES = [
  "Title", "Gender", "Maritial Status", "Blood Group", "Employee Category",
  "Religion", "Designation", "Department", "Employment Status", "Mode of Employment",
  "Subject Type", "Religion Values", "Admission Status", "Fee Category",
  "Category", "Admission Category", "Community", "Student Type",
];

const CATALOGS = {
  departments: {
    table: "departments", label: "Department", page: "department", search: "name",
    fields: ["name", "type", "is_active"], required: ["name", "type"],
    select: "d.id, d.name, d.type, d.is_active",
    from: "departments d", order: "d.name",
  },
  courses: {
    table: "courses", label: "Course", page: "course", search: "c.name",
    fields: ["code", "name", "department_id", "description", "is_active"], required: ["code", "name", "department_id"],
    select: "c.id, c.code, c.name, c.department_id, d.name AS department_name, c.description, c.is_active",
    from: "courses c LEFT JOIN departments d ON d.id = c.department_id", order: "c.name",
  },
  degrees: {
    table: "degrees", label: "Degree", page: "degree", search: "d.name",
    fields: ["name", "course_id", "is_active"], required: ["name", "course_id"],
    select: "d.id, d.name, d.course_id, c.name AS course_name, d.is_active",
    from: "degrees d JOIN courses c ON c.id = d.course_id", order: "d.name",
  },
  years: {
    table: "course_years", label: "Year", page: "year", search: "y.name",
    fields: ["name", "course_id", "degree_id", "is_active"], required: ["name", "course_id", "degree_id"],
    select: "y.id, y.name, y.course_id, y.degree_id, c.name AS course_name, d.name AS degree_name, y.is_active",
    from: "course_years y JOIN courses c ON c.id = y.course_id JOIN degrees d ON d.id = y.degree_id", order: "y.name",
  },
  semesters: {
    table: "semesters", label: "Semester", page: "semester", search: "s.name",
    fields: ["name", "course_id", "degree_id", "year_id", "is_active"], required: ["name", "course_id", "degree_id", "year_id"],
    select: "s.id, s.name, s.course_id, s.degree_id, s.year_id, c.name AS course_name, d.name AS degree_name, y.name AS year_name, s.is_active",
    from: "semesters s JOIN courses c ON c.id = s.course_id JOIN degrees d ON d.id = s.degree_id JOIN course_years y ON y.id = s.year_id", order: "s.name",
  },
  "academic-years": {
    table: "academic_years", label: "Academic Year", page: "academic-year", search: "a.name",
    fields: ["code", "name", "start_date", "end_date", "is_active", "is_current"], required: ["code", "name", "start_date", "end_date"],
    select: "a.id, a.code, a.name, a.start_date, a.end_date, a.is_active, a.is_current",
    from: "academic_years a", order: "a.name",
  },
  "academic-batches": {
    table: "academic_batches", label: "Academic Batch", page: "academic-batch", search: "a.name",
    fields: ["code", "name", "is_active"], required: ["code", "name"],
    select: "a.id, a.code, a.name, a.is_active",
    from: "academic_batches a", order: "a.name",
  },
  regulations: {
    table: "regulations", label: "Regulation", page: "regulation", search: "r.name",
    fields: ["code", "name", "is_active"], required: ["code", "name"],
    select: "r.id, r.code, r.name, r.is_active",
    from: "regulations r", order: "r.name",
  },
  holidays: {
    table: "holidays", label: "Holiday", page: "holidays", search: "h.name",
    fields: ["code", "name", "holiday_date", "is_active"], required: ["code", "name", "holiday_date"],
    select: "h.id, h.code, h.name, h.holiday_date, h.is_active",
    from: "holidays h", order: "h.holiday_date, h.name",
  },
  subjects: {
    table: "subjects", label: "Subject", page: "subjects", search: "s.name",
    fields: ["code", "name", "subject_type_id", "regulation_id", "syllabus", "is_active"],
    required: ["code", "name", "syllabus"],
    select: "s.id, s.code, s.name, s.subject_type_id, v.name AS subject_type_name, s.regulation_id, r.name AS regulation_name, s.syllabus, s.is_active",
    from: "subjects s LEFT JOIN meta_data_values v ON v.id = s.subject_type_id LEFT JOIN regulations r ON r.id = s.regulation_id",
    order: "s.name",
  },
};

function activeValue(value) {
  return value === false || value === 0 || value === "0" ? 0 : 1;
}

function dateValue(value, label, required = false) {
  if (!value && !required) return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)
    || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) {
    throw Object.assign(new Error(`${label} must be a valid date.`), { status: 400 });
  }
  return value;
}

function catalogValues(config, body) {
  const values = {};
  for (const field of config.fields) {
    if (field === "is_active") {
      values[field] = activeValue(body[field]);
    } else if (field === "is_current") {
      values[field] = activeValue(body[field]);
    } else if (field === "type" && config.table === "departments") {
      if (!["Academic", "Non Academic"].includes(body.type)) {
        throw Object.assign(new Error("Choose Academic or Non Academic for the department type."), { status: 400 });
      }
      values[field] = body.type;
    } else if (field.endsWith("_id")) {
      const id = positiveId(body[field]);
      if (config.required.includes(field) && !id) {
        throw Object.assign(new Error(`Choose a valid ${field.replace(/_id$/, "").replaceAll("_", " ")}.`), { status: 400 });
      }
      values[field] = id;
    } else if (field === "start_date" || field === "end_date" || field === "holiday_date") {
      values[field] = dateValue(body[field], field.replaceAll("_", " "), true);
    } else if (field === "syllabus" || field === "description") {
      values[field] = cleanText(body[field] || "", field, field === "syllabus" ? 20000 : 500, false);
    } else {
      values[field] = cleanText(body[field], field.replaceAll("_", " "), field === "code" ? 40 : 120, config.required.includes(field));
    }
  }
  if (values.start_date && values.end_date && values.end_date < values.start_date) {
    throw Object.assign(new Error("End Date must be on or after Start Date."), { status: 400 });
  }
  return values;
}

async function validateReferences(db, collegeId, resource, values) {
  let query;
  let args;
  if (resource === "courses" && values.department_id) {
    query = "SELECT id FROM departments WHERE id = ? AND college_id = ? AND type = 'Academic'";
    args = [values.department_id, collegeId];
  } else if (resource === "degrees") {
    query = "SELECT id FROM courses WHERE id = ? AND college_id = ?";
    args = [values.course_id, collegeId];
  } else if (resource === "years") {
    query = `SELECT c.id FROM courses c JOIN degrees d ON d.course_id = c.id
             WHERE c.id = ? AND d.id = ? AND c.college_id = ? AND d.college_id = ?`;
    args = [values.course_id, values.degree_id, collegeId, collegeId];
  } else if (resource === "semesters") {
    query = `SELECT y.id FROM course_years y
             WHERE y.id = ? AND y.course_id = ? AND y.degree_id = ? AND y.college_id = ?`;
    args = [values.year_id, values.course_id, values.degree_id, collegeId];
  } else if (resource === "subjects") {
    if (values.regulation_id) {
      const [[regulation]] = await db.execute("SELECT id FROM regulations WHERE id = ? AND college_id = ?", [values.regulation_id, collegeId]);
      if (!regulation) throw Object.assign(new Error("Choose a regulation in this college."), { status: 400 });
    }
    if (values.subject_type_id) {
      const [[type]] = await db.execute(
        `SELECT v.id FROM meta_data_values v JOIN meta_data m ON m.id = v.meta_data_id
         WHERE v.id = ? AND m.college_id = ? AND m.name = 'Subject Type'`,
        [values.subject_type_id, collegeId],
      );
      if (!type) throw Object.assign(new Error("Choose a value from the Subject Type metadata."), { status: 400 });
    }
  }
  if (query) {
    const [[record]] = await db.execute(query, args);
    if (!record) throw Object.assign(new Error("Choose related academic data from this college."), { status: 400 });
  }
}

async function catalogRoute(db, req, res, parts, method, user) {
  const resource = parts[0];
  const config = CATALOGS[resource];
  if (!config) return false;
  const id = parts[1] ? positiveId(parts[1]) : null;
  if (parts[1] && !id) return json(res, 400, { error: "Invalid record ID." }), true;

  if (method === "GET") {
    const url = new URL(req.url, "http://localhost");
    const optionMode = url.searchParams.get("options") === "1";
    const page = Math.max(1, Math.min(1_000_000, Number.parseInt(url.searchParams.get("page") || "1", 10) || 1));
    const search = (url.searchParams.get("search") || "").trim().slice(0, 100);
    const filters = [];
    const args = [];
    if (user.college_id === null) filters.push("1 = 0");
    else {
      const owner = resource === "departments" ? "d.college_id"
        : resource === "courses" ? "c.college_id"
        : resource === "degrees" ? "d.college_id"
        : resource === "years" ? "y.college_id"
        : resource === "semesters" ? "s.college_id"
        : resource === "academic-years" || resource === "academic-batches" ? "a.college_id"
        : resource === "regulations" ? "r.college_id"
        : resource === "holidays" ? "h.college_id" : "s.college_id";
      filters.push(`${owner} = ?`);
      args.push(user.college_id);
    }
    if (search) {
      filters.push(`${config.search} LIKE ?`);
      args.push(`%${search}%`);
    }
    const urlFilters = {
      department_id: ["courses", "students"],
      course_id: ["degrees", "years", "semesters"],
      degree_id: ["years", "semesters"],
      year_id: ["semesters"],
    };
    for (const [param, resources] of Object.entries(urlFilters)) {
      if (!resources.includes(resource) || !url.searchParams.has(param)) continue;
      const filterId = positiveId(url.searchParams.get(param));
      if (!filterId) return json(res, 400, { error: `Invalid ${param.replace("_id", "")}.` }), true;
      const alias = resource === "courses" ? "c" : resource === "degrees" ? "d" : resource === "years" ? "y" : "s";
      filters.push(`${alias}.${param} = ?`);
      args.push(filterId);
    }
    if (optionMode) {
      const activeAlias = resource === "departments" ? "d"
        : resource === "courses" ? "c"
        : resource === "degrees" ? "d"
        : resource === "years" ? "y"
        : resource === "semesters" ? "s"
        : resource === "academic-years" || resource === "academic-batches" ? "a"
        : resource === "regulations" ? "r"
        : resource === "holidays" ? "h" : "s";
      filters.push(`${activeAlias}.is_active = TRUE`);
    }
    const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
    if (!optionMode) {
      const [[count]] = await db.execute(`SELECT COUNT(*) AS total FROM ${config.from} ${where}`, args);
      const offset = (page - 1) * 25;
      const [rows] = await db.execute(
        `SELECT ${config.select} FROM ${config.from} ${where} ORDER BY ${config.order} LIMIT 25 OFFSET ${offset}`,
        args,
      );
      return json(res, 200, { [resource]: rows, total: Number(count.total), page, page_size: 25 });
    }
    const [rows] = await db.execute(
      `SELECT ${config.select} FROM ${config.from} ${where} ORDER BY ${config.order} LIMIT 1000`,
      args,
    );
    return json(res, 200, { [resource]: rows });
  }
  if (method !== "POST" && !(method === "PUT" && id) && !(method === "DELETE" && id)) {
    json(res, 405, { error: "Unsupported operation." });
    return true;
  }
  if (method === "DELETE") {
    if (resource === "academic-years") {
      const [[current]] = await db.execute(
        "SELECT id FROM academic_years WHERE id = ? AND college_id = ? AND is_current = TRUE",
        [id, user.college_id],
      );
      if (current) throw Object.assign(new Error("Select another current academic year before deleting this one."), { status: 400 });
    }
    const [result] = await db.execute(
      `DELETE FROM ${config.table} WHERE id = ? AND college_id = ?`,
      [id, user.college_id],
    );
    return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: `${config.label} not found.` }), true;
  }
  const values = catalogValues(config, await readBody(req));
  await validateReferences(db, user.college_id, resource, values);
  const keys = Object.keys(values);
  if (resource === "academic-years" && !values.is_current) {
    if (method === "POST") {
      const [[current]] = await db.execute(
        "SELECT id FROM academic_years WHERE college_id = ? AND is_current = TRUE LIMIT 1",
        [user.college_id],
      );
      if (!current) values.is_current = 1;
    } else {
      const [[existing]] = await db.execute(
        "SELECT is_current FROM academic_years WHERE id = ? AND college_id = ?",
        [id, user.college_id],
      );
      if (Number(existing?.is_current)) {
        throw Object.assign(new Error("Choose another current academic year before clearing this one."), { status: 400 });
      }
    }
  }
  if (resource === "academic-years" && values.is_current) {
    if (!values.is_active) throw Object.assign(new Error("The current academic year must be active."), { status: 400 });
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute("UPDATE academic_years SET is_current = FALSE WHERE college_id = ?", [user.college_id]);
      if (method === "POST") {
        const [result] = await connection.execute(
          `INSERT INTO academic_years (college_id, ${keys.join(", ")}) VALUES (?, ${keys.map(() => "?").join(", ")})`,
          [user.college_id, ...keys.map((key) => values[key])],
        );
        await connection.commit();
        return json(res, 201, { id: Number(result.insertId) }), true;
      }
      const assignments = keys.map((key) => `${key} = ?`).join(", ");
      const [result] = await connection.execute(
        `UPDATE academic_years SET ${assignments} WHERE id = ? AND college_id = ?`,
        [...keys.map((key) => values[key]), id, user.college_id],
      );
      if (!result.affectedRows) throw Object.assign(new Error("Academic Year not found."), { status: 404 });
      await connection.commit();
      return json(res, 200, { ok: true }), true;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }
  if (method === "POST") {
    const placeholders = keys.map(() => "?").join(", ");
    const [result] = await db.execute(
      `INSERT INTO ${config.table} (college_id, ${keys.join(", ")}) VALUES (?, ${placeholders})`,
      [user.college_id, ...keys.map((key) => values[key])],
    );
    return json(res, 201, { id: Number(result.insertId) }), true;
  }
  const assignments = keys.map((key) => `${key} = ?`).join(", ");
  const [result] = await db.execute(
    `UPDATE ${config.table} SET ${assignments} WHERE id = ? AND college_id = ?`,
    [...keys.map((key) => values[key]), id, user.college_id],
  );
  return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: `${config.label} not found.` }), true;
}

async function metadataRoute(db, req, res, parts, method, user) {
  if (parts[0] !== "meta-data") return false;
  const metaId = parts[1] ? positiveId(parts[1]) : null;
  const valueId = parts[3] ? positiveId(parts[3]) : null;
  if ((parts[1] && !metaId) || (parts[3] && !valueId)) {
    json(res, 400, { error: "Invalid metadata ID." });
    return true;
  }
  if (!parts[1] && method === "GET") {
    for (const name of META_NAMES) {
      await db.execute("INSERT IGNORE INTO meta_data (college_id, name) VALUES (?, ?)", [user.college_id, name]);
    }
    const [rows] = await db.execute(
      `SELECT m.id, m.name, COUNT(v.id) AS value_count
       FROM meta_data m LEFT JOIN meta_data_values v ON v.meta_data_id = m.id
       WHERE m.college_id = ? GROUP BY m.id, m.name ORDER BY m.name`,
      [user.college_id],
    );
    return json(res, 200, { meta_data: rows });
  }
  if (!parts[1] && method === "POST") {
    const body = await readBody(req);
    const name = cleanText(body.name, "Meta Data", 120);
    const [result] = await db.execute("INSERT INTO meta_data (college_id, name) VALUES (?, ?)", [user.college_id, name]);
    return json(res, 201, { id: Number(result.insertId) });
  }
  const [[meta]] = await db.execute("SELECT id, name FROM meta_data WHERE id = ? AND college_id = ?", [metaId, user.college_id]);
  if (!meta) return json(res, 404, { error: "Metadata not found." }), true;
  if (parts[2] === "values" && method === "GET") {
    const [rows] = await db.execute(
      "SELECT id, code, name, sequence_order, is_active FROM meta_data_values WHERE meta_data_id = ? ORDER BY sequence_order, name",
      [metaId],
    );
    return json(res, 200, { meta_data: meta, values: rows });
  }
  if (parts[2] === "values" && (method === "POST" || (method === "PUT" && valueId))) {
    const body = await readBody(req);
    const code = cleanText(body.code, "Value code", 40);
    const name = cleanText(body.name, "Value name", 120);
    const sequence = Number.isSafeInteger(Number(body.sequence_order)) ? Number(body.sequence_order) : 0;
    const active = activeValue(body.is_active);
    if (method === "POST") {
      const [result] = await db.execute(
        "INSERT INTO meta_data_values (meta_data_id, code, name, sequence_order, is_active) VALUES (?, ?, ?, ?, ?)",
        [metaId, code, name, sequence, active],
      );
      return json(res, 201, { id: Number(result.insertId) });
    }
    const [result] = await db.execute(
      "UPDATE meta_data_values SET code = ?, name = ?, sequence_order = ?, is_active = ? WHERE id = ? AND meta_data_id = ?",
      [code, name, sequence, active, valueId, metaId],
    );
    return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: "Metadata value not found." });
  }
  if (parts[2] === "values" && method === "DELETE" && valueId) {
    const [result] = await db.execute("DELETE FROM meta_data_values WHERE id = ? AND meta_data_id = ?", [valueId, metaId]);
    return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: "Metadata value not found." });
  }
  if (parts[2] === "values") return json(res, 405, { error: "Unsupported metadata operation." }), true;
  if (method === "PUT") {
    const body = await readBody(req);
    const name = cleanText(body.name, "Meta Data", 120);
    await db.execute("UPDATE meta_data SET name = ? WHERE id = ? AND college_id = ?", [name, metaId, user.college_id]);
    return json(res, 200, { ok: true });
  }
  if (method === "DELETE") {
    const [result] = await db.execute("DELETE FROM meta_data WHERE id = ? AND college_id = ?", [metaId, user.college_id]);
    return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: "Metadata not found." });
  }
  return json(res, 405, { error: "Unsupported metadata operation." }), true;
}

export async function handleAcademicRoutes(db, req, res, parts, method) {
  const resource = parts[0];
  if (resource === "allocations") return handleAllocationRoutes(db, req, res, parts, method);
  if (await handleAcademicAssignmentRoutes(db, req, res, parts, method)) return true;
  if (["staff", "students"].includes(resource)) return handleProfileRoutes(db, req, res, parts, method);
  const catalog = resource === "meta-data" ? "master-data" : resource;
  const config = CATALOGS[catalog];
  if (resource !== "meta-data" && !config && resource !== "options") return false;
  const url = new URL(req.url, "http://localhost");
  const isOptions = resource !== "meta-data" && url.searchParams.get("options") === "1";
  const permissions = resource === "options"
    ? ["staffs", "add-staff", "student", "add-student", "subjects", "master-data", "staff-subject-allocation", "staff-sem-allocation", "semester-subject-allocation"]
    : isOptions
      ? [
        config?.page, "student", "add-student", "staffs", "add-staff", "subjects",
        "course", "degree", "year", "semester", "academic-year", "academic-batch",
        "regulation", "holidays", "staff-subject-allocation", "staff-sem-allocation", "semester-subject-allocation",
        "student-attendance-entry", "student-attendance-view", "student-attendance-report",
        "student-attendance-monthly-view", "staff-attendance-entry", "staff-attendance-view", "staff-attendance-report",
        "staff-attendance-monthly-view", "staff-student-attendance",
      ].filter(Boolean)
    : config?.page === "semester" ? ["semester", "semester-subject-allocation"] : [config?.page || "master-data"];
  const user = await requirePage(req, res, db, permissions);
  if (!user) return true;
  if (!user.college_id) {
    json(res, 403, { error: "Academic records are available only to college accounts." });
    return true;
  }
  if (resource === "options") return handleProfileOptions(db, req, res, parts, user);
  if (resource === "meta-data") return metadataRoute(db, req, res, parts, method, user);
  return catalogRoute(db, req, res, parts, method, user);
}
