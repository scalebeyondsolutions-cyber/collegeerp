import bcrypt from "bcryptjs";
import { cleanText, json, positiveId, readBody, requirePage } from "./api.js";

const META_FIELDS = {
  title_id: "Title",
  gender_id: "Gender",
  religion_id: "Religion",
  category_id: "Category",
  marital_status_id: "Maritial Status",
  blood_group_id: "Blood Group",
  employee_category_id: "Employee Category",
  designation_id: "Designation",
  employment_status_id: "Employment Status",
  mode_of_employment_id: "Mode of Employment",
  admission_category_id: "Admission Category",
  community_id: "Community",
  student_type_id: "Student Type",
  admission_status_id: "Admission Status",
  fee_category_id: "Fee Category",
  father_blood_group_id: "Blood Group",
  mother_blood_group_id: "Blood Group",
};

const STAFF_FIELDS = [
  "employee_no", "title_id", "first_name", "last_name", "gender_id", "date_of_birth",
  "religion_id", "category_id", "marital_status_id", "mobile_no", "email", "blood_group_id",
  "employee_category_id", "joining_date", "department_id", "designation_id",
  "employment_status_id", "mode_of_employment_id", "reporting_to", "aadhaar_no", "pan_code",
  "bank_name", "bank_account", "ifsc_code", "login_id", "role_id", "relieving_date",
  "termination_reason", "is_reporting_person", "is_login_access", "is_active", "image_data_url",
];

const STUDENT_FIELDS = [
  "student_no", "title_id", "first_name", "last_name", "roll_no", "registration_no", "email",
  "mobile_no", "gender_id", "date_of_birth", "admission_category_id", "nationality",
  "aadhaar_no", "religion_id", "community_id", "caste", "student_type_id", "address",
  "country", "state", "district", "city", "blood_group_id", "father_name",
  "father_mobile_no", "father_email", "father_education", "father_profession", "father_blood_group_id",
  "mother_name", "mother_mobile_no", "mother_email", "mother_education", "mother_profession",
  "mother_blood_group_id", "guardian_name", "guardian_mobile_no", "guardian_email", "admission_year_id",
  "academic_batch_id", "regulation_id", "academic_year_id", "department_id", "course_id", "degree_id",
  "course_year_id", "semester_id", "date_of_enrollment", "admission_status_id", "fee_category_id",
  "university_register_no", "college_enrollment_no", "class_name", "section", "student_user_id",
  "parent_user_id", "image_data_url", "is_parent_portal", "is_student_portal", "is_hostel",
  "is_transport", "status",
];

const DATE_FIELDS = new Set([
  "date_of_birth", "joining_date", "relieving_date", "start_date", "end_date", "date_of_enrollment",
]);
const BOOL_FIELDS = new Set([
  "is_reporting_person", "is_login_access", "is_active", "is_parent_portal",
  "is_student_portal", "is_hostel", "is_transport",
]);
const ID_FIELDS = new Set([
  "title_id", "gender_id", "religion_id", "category_id", "marital_status_id", "blood_group_id",
  "employee_category_id", "department_id", "designation_id", "employment_status_id",
  "mode_of_employment_id", "reporting_to", "role_id", "admission_category_id", "community_id",
  "student_type_id", "father_blood_group_id", "mother_blood_group_id", "admission_year_id",
  "academic_batch_id", "regulation_id", "academic_year_id", "course_id", "degree_id", "course_year_id",
  "semester_id", "student_user_id", "parent_user_id",
]);
const FIELD_MAX = {
  employee_no: 40, first_name: 120, last_name: 120, mobile_no: 30, email: 190,
  aadhaar_no: 30, pan_code: 30, bank_name: 120, bank_account: 80, ifsc_code: 20,
  login_id: 120, termination_reason: 4000, student_no: 40, roll_no: 40, registration_no: 60,
  nationality: 100, caste: 100, address: 4000, country: 100, state: 100, district: 100, city: 100,
  father_name: 120, father_mobile_no: 30, father_email: 190, father_education: 120,
  father_profession: 120, mother_name: 120, mother_mobile_no: 30, mother_email: 190,
  mother_education: 120, mother_profession: 120, guardian_name: 120, guardian_mobile_no: 30,
  guardian_email: 190, class_name: 80, section: 80, university_register_no: 60,
  college_enrollment_no: 60, status: 12,
};

function isActive(value) {
  return value === false || value === 0 || value === "0" ? 0 : 1;
}

function dateValue(value, label) {
  if (!value) return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)
    || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) {
    throw Object.assign(new Error(`${label} must be a valid date.`), { status: 400 });
  }
  return value;
}

function imageValue(value) {
  if (!value) return null;
  if (typeof value !== "string" || value.length > 2_800_000
    || !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(value)) {
    throw Object.assign(new Error("Image must be a PNG, JPEG, or WebP file smaller than 2 MB."), { status: 400 });
  }
  return value;
}

function nameValue(body) {
  return [body.first_name, body.last_name].filter((part) => typeof part === "string" && part.trim())
    .map((part) => part.trim()).join(" ");
}

function duplicateProfileError(error) {
  const key = String(error.sqlMessage || error.message || "");
  if (/uq_students_college_student_no|students.*student_no/i.test(key)) {
    return "Student ID is already assigned to another student.";
  }
  if (/uq_staff_college_employee|staff.*employee_no/i.test(key)) {
    return "Employee No is already assigned to another staff member.";
  }
  if (/users.*username|username/i.test(key)) {
    return "Login ID is already assigned to another account.";
  }
  if (/users.*email|email/i.test(key)) {
    return "Email address is already assigned to another account.";
  }
  return "A profile ID, login ID, or email address is already in use.";
}

function fieldValues(body, fields, kind) {
  const values = {};
  for (const field of fields) {
    if (field === "image_data_url") values[field] = imageValue(body[field]);
    else if (BOOL_FIELDS.has(field)) values[field] = isActive(body[field]);
    else if (DATE_FIELDS.has(field)) values[field] = dateValue(body[field], field.replaceAll("_", " "));
    else if (ID_FIELDS.has(field)) {
      const value = body[field];
      values[field] = value === "" || value === null || value === undefined ? null : positiveId(value);
      if (value && !values[field]) throw Object.assign(new Error(`Choose a valid ${field.replace(/_id$/, "").replaceAll("_", " ")}.`), { status: 400 });
    } else {
      const max = FIELD_MAX[field] || 120;
      const required = field === "employee_no" || field === "student_no" || field === "first_name";
      values[field] = cleanText(body[field] || "", field.replaceAll("_", " "), max, required);
    }
  }
  if (kind === "students") {
    values.name = nameValue(body);
    if (!values.name) throw Object.assign(new Error("Enter the student's first name."), { status: 400 });
    values.status = body.status === "Inactive" ? "Inactive" : "Active";
  }
  if (kind === "staff") {
    values.name = nameValue(body);
    if (!values.name) throw Object.assign(new Error("Enter the staff member's first name."), { status: 400 });
  }
  for (const field of ["email", "father_email", "mother_email", "guardian_email"]) {
    if (values[field] && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values[field])) {
      throw Object.assign(new Error(`Enter a valid ${field.replaceAll("_", " ")}.`), { status: 400 });
    }
  }
  if (values.image_data_url === undefined) values.image_data_url = null;
  return values;
}

async function validateMetadata(db, collegeId, fields, values) {
  for (const field of fields) {
    if (!ID_FIELDS.has(field) || !values[field]) continue;
    const metaName = META_FIELDS[field];
    if (!metaName) continue;
    const [[record]] = await db.execute(
      `SELECT v.id FROM meta_data_values v JOIN meta_data m ON m.id = v.meta_data_id
       WHERE v.id = ? AND m.college_id = ? AND m.name = ?`,
      [values[field], collegeId, metaName],
    );
    if (!record) throw Object.assign(new Error(`Choose a value from the ${metaName} metadata.`), { status: 400 });
  }
}

async function validateAcademicRefs(db, collegeId, values) {
  const checks = [
    ["department_id", "departments"],
    ["course_id", "courses"],
    ["degree_id", "degrees"],
    ["course_year_id", "course_years"],
    ["semester_id", "semesters"],
    ["academic_year_id", "academic_years"],
    ["admission_year_id", "academic_years"],
    ["academic_batch_id", "academic_batches"],
    ["regulation_id", "regulations"],
  ];
  for (const [field, table] of checks) {
    if (!values[field]) continue;
    const [[row]] = await db.execute(`SELECT id FROM ${table} WHERE id = ? AND college_id = ?`, [values[field], collegeId]);
    if (!row) throw Object.assign(new Error(`Choose a ${field.replace(/_id$/, "").replaceAll("_", " ")} from this college.`), { status: 400 });
  }
  if (values.department_id && values.course_id) {
    const [[row]] = await db.execute("SELECT id FROM courses WHERE id = ? AND department_id = ? AND college_id = ?", [
      values.course_id, values.department_id, collegeId,
    ]);
    if (!row) throw Object.assign(new Error("The selected course does not belong to the selected department."), { status: 400 });
  }
  if (values.course_id && values.degree_id) {
    const [[row]] = await db.execute("SELECT id FROM degrees WHERE id = ? AND course_id = ? AND college_id = ?", [
      values.degree_id, values.course_id, collegeId,
    ]);
    if (!row) throw Object.assign(new Error("The selected degree does not belong to the selected course."), { status: 400 });
  }
  if (values.degree_id && values.course_year_id) {
    const [[row]] = await db.execute("SELECT id FROM course_years WHERE id = ? AND degree_id = ? AND college_id = ?", [
      values.course_year_id, values.degree_id, collegeId,
    ]);
    if (!row) throw Object.assign(new Error("The selected year does not belong to the selected degree."), { status: 400 });
  }
  if (values.course_year_id && values.semester_id) {
    const [[row]] = await db.execute("SELECT id FROM semesters WHERE id = ? AND year_id = ? AND college_id = ?", [
      values.semester_id, values.course_year_id, collegeId,
    ]);
    if (!row) throw Object.assign(new Error("The selected semester does not belong to the selected year."), { status: 400 });
  }
}

async function validUser(db, userId, collegeId) {
  if (!userId) return null;
  const [[user]] = await db.execute("SELECT id, name, username, email FROM users WHERE id = ? AND college_id = ?", [userId, collegeId]);
  if (!user) throw Object.assign(new Error("Choose an existing user account in this college."), { status: 400 });
  return user;
}

async function validRole(db, roleId, collegeId) {
  if (!roleId) throw Object.assign(new Error("Choose a role for the login account."), { status: 400 });
  const [[role]] = await db.execute("SELECT id FROM roles WHERE id = ? AND college_id = ?", [roleId, collegeId]);
  if (!role) throw Object.assign(new Error("Choose a role in this college."), { status: 400 });
}

async function deactivateIfUnshared(connection, userId, collegeId, { staffId = null, studentId = null } = {}) {
  const [[staffRefs]] = await connection.execute(
    "SELECT COUNT(*) AS total FROM staff WHERE college_id = ? AND user_id = ? AND id <> ?",
    [collegeId, userId, staffId || 0],
  );
  const [[studentRefs]] = await connection.execute(
    `SELECT COUNT(*) AS total FROM students WHERE college_id = ? AND id <> ?
     AND (student_user_id = ? OR parent_user_id = ?)`,
    [collegeId, studentId || 0, userId, userId],
  );
  if (Number(staffRefs.total) === 0 && Number(studentRefs.total) === 0) {
    await connection.execute("UPDATE users SET is_active = FALSE WHERE id = ? AND college_id = ?", [userId, collegeId]);
  }
}

async function saveAccount(connection, { collegeId, organizationId, userId, name, username, email, password, roleId, active }) {
  if (!username && !email) throw Object.assign(new Error("Enter a login ID or email address."), { status: 400 });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Object.assign(new Error("Enter a valid account email."), { status: 400 });
  if (roleId) {
    const [[role]] = await connection.execute("SELECT id FROM roles WHERE id = ? AND college_id = ?", [roleId, collegeId]);
    if (!role) throw Object.assign(new Error("Choose a role in this college."), { status: 400 });
  } else {
    throw Object.assign(new Error("Choose a role for the login account."), { status: 400 });
  }
  if (userId) {
    const fields = [username || null, name, email || null, roleId, isActive(active)];
    let update = "UPDATE users SET username = ?, name = ?, email = ?, role_id = ?, is_active = ?";
    if (password) {
      if (password.length < 10) throw Object.assign(new Error("Account password must be at least 10 characters."), { status: 400 });
      update += ", password_hash = ?";
      fields.push(await bcrypt.hash(password, 12));
    }
    update += " WHERE id = ? AND college_id = ?";
    fields.push(userId, collegeId);
    await connection.execute(update, fields);
    return userId;
  }
  if (!password || password.length < 10) {
    throw Object.assign(new Error("Account password must be at least 10 characters."), { status: 400 });
  }
  const [result] = await connection.execute(
    `INSERT INTO users (organization_id, college_id, username, name, email, password_hash, role_id, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [organizationId, collegeId, username || null, name, email || null, await bcrypt.hash(password, 12), roleId, isActive(active)],
  );
  return Number(result.insertId);
}

function profileSql(kind) {
  if (kind === "staff") {
    return {
      table: "staff", page: "staffs", columns: STAFF_FIELDS,
      select: `s.*, CONCAT_WS(' ', tv.name, s.first_name, s.last_name) AS display_name,
               d.name AS department_name, dv.name AS designation_name, r.name AS role_name`,
      from: `staff s
        LEFT JOIN departments d ON d.id = s.department_id
        LEFT JOIN meta_data_values tv ON tv.id = s.title_id
        LEFT JOIN meta_data_values dv ON dv.id = s.designation_id
        LEFT JOIN roles r ON r.id = s.role_id`,
      order: "s.first_name, s.last_name",
      search: "(s.employee_no LIKE ? OR s.first_name LIKE ? OR s.last_name LIKE ? OR s.email LIKE ? OR s.mobile_no LIKE ?)",
    };
  }
  return {
    table: "students", page: "student", columns: STUDENT_FIELDS,
    select: `s.*, c.name AS course_name, d.name AS degree_name, cy.name AS year_name,
             COALESCE(NULLIF(CONCAT_WS(' ', tv.name, s.first_name, s.last_name), ''), s.name) AS display_name,
             su.username AS student_login_id, su.role_id AS student_role_id,
             pu.username AS parent_login_id, pu.role_id AS parent_role_id,
             pu.name AS parent_user_name, pu.email AS parent_user_email`,
    from: `students s
      LEFT JOIN meta_data_values tv ON tv.id = s.title_id
      LEFT JOIN courses c ON c.id = s.course_id
      LEFT JOIN degrees d ON d.id = s.degree_id
      LEFT JOIN course_years cy ON cy.id = s.course_year_id
      LEFT JOIN users su ON su.id = s.student_user_id
      LEFT JOIN users pu ON pu.id = s.parent_user_id`,
    order: "s.first_name, s.last_name",
    search: `(s.student_no LIKE ? OR s.registration_no LIKE ? OR s.name LIKE ? OR s.first_name LIKE ? OR s.last_name LIKE ? OR s.mobile_no LIKE ? OR s.email LIKE ?)`,
  };
}

async function listProfiles(db, req, res, kind, collegeId) {
  const cfg = profileSql(kind);
  const url = new URL(req.url, "http://localhost");
  const search = (url.searchParams.get("search") || "").trim().slice(0, 100);
  const page = Math.max(1, Math.min(1_000_000, Number.parseInt(url.searchParams.get("page") || "1", 10) || 1));
  const viewMode = kind === "students" && url.searchParams.get("view") === "1";
  const pageSize = viewMode ? 30 : 25;
  const filters = [`s.college_id = ?`];
  const args = [collegeId];
  if (search) {
    const terms = search.split(/\s+/).filter(Boolean);
    const fullName = terms.length > 1 ? terms.map(() => "s.first_name LIKE ?").join(" AND ") : null;
    const searchSql = kind === "students"
      ? `(s.student_no LIKE ? OR s.registration_no LIKE ? OR s.name LIKE ? OR s.first_name LIKE ? OR s.last_name LIKE ? OR s.mobile_no LIKE ? OR s.email LIKE ? OR s.father_mobile_no LIKE ? OR s.mother_mobile_no LIKE ? OR s.guardian_mobile_no LIKE ?)`
      : cfg.search;
    filters.push(fullName ? `(${searchSql} OR ${fullName})` : searchSql);
    args.push(...Array(searchSql.match(/\?/g).length).fill(`%${search}%`));
    if (fullName) args.push(...terms.map((term) => `%${term}%`));
  }
  if (kind === "students") {
    for (const field of ["class_name", "section"]) {
      const value = (url.searchParams.get(field) || "").trim();
      if (value) {
        filters.push(`s.${field} = ?`);
        args.push(value);
      }
    }
    for (const [param, column] of [
      ["course_id", "course_id"],
      ["degree_id", "degree_id"],
      ["year_id", "course_year_id"],
      ["semester_id", "semester_id"],
      ["academic_year_id", "academic_year_id"],
    ]) {
      if (!url.searchParams.has(param) || !url.searchParams.get(param)) continue;
      const filterId = positiveId(url.searchParams.get(param));
      if (!filterId) return json(res, 400, { error: `Invalid ${param.replace("_id", "")}.` });
      filters.push(`s.${column} = ?`);
      args.push(filterId);
    }
  }
  const where = filters.join(" AND ");
  const [[count]] = await db.execute(`SELECT COUNT(*) AS total FROM ${cfg.from} WHERE ${where}`, args);
  const offset = (page - 1) * pageSize;
  const [rows] = await db.execute(
    `SELECT ${cfg.select} FROM ${cfg.from} WHERE ${where} ORDER BY ${cfg.order} LIMIT ${pageSize} OFFSET ${offset}`,
    args,
  );
  json(res, 200, { [kind]: rows, total: Number(count.total), page, page_size: pageSize });
}

async function profileDetail(db, kind, id, collegeId) {
  const cfg = profileSql(kind);
  const [[row]] = await db.execute(
    `SELECT ${cfg.select} FROM ${cfg.from} WHERE s.id = ? AND s.college_id = ?`,
    [id, collegeId],
  );
  return row || null;
}

async function studentViewOptions(db, res, collegeId) {
  const [academicYears] = await db.execute(
    "SELECT id, name FROM academic_years WHERE college_id = ? ORDER BY start_date DESC",
    [collegeId],
  );
  const [courses] = await db.execute(
    `SELECT c.id, c.name, c.department_id, d.name AS department_name
     FROM courses c LEFT JOIN departments d ON d.id = c.department_id
     WHERE c.college_id = ? ORDER BY c.name`,
    [collegeId],
  );
  const [degrees] = await db.execute(
    "SELECT id, course_id, name FROM degrees WHERE college_id = ? ORDER BY name",
    [collegeId],
  );
  const [years] = await db.execute(
    "SELECT id, course_id, degree_id, name FROM course_years WHERE college_id = ? ORDER BY name",
    [collegeId],
  );
  const [semesters] = await db.execute(
    "SELECT id, course_id, degree_id, year_id, name FROM semesters WHERE college_id = ? ORDER BY name",
    [collegeId],
  );
  return json(res, 200, { academic_years: academicYears, courses, degrees, years, semesters });
}

async function studentDashboard(db, res, id, collegeId) {
  const [[student]] = await db.execute(
    `SELECT s.*, c.name AS course_name, d.name AS degree_name, cy.name AS year_name,
            sm.name AS semester_name, ay.name AS academic_year_name, dp.name AS department_name,
            title.name AS title_name, gender.name AS gender_name,
            admission_category.name AS admission_category_name, religion.name AS religion_name,
            community.name AS community_name, student_type.name AS student_type_name,
            blood_group.name AS blood_group_name, father_blood_group.name AS father_blood_group_name,
            mother_blood_group.name AS mother_blood_group_name,
            admission_status.name AS admission_status_name, fee_category.name AS fee_category_name,
            parent.name AS parent_user_name, parent.username AS parent_login_id
     FROM students s
     LEFT JOIN courses c ON c.id = s.course_id
     LEFT JOIN degrees d ON d.id = s.degree_id
     LEFT JOIN course_years cy ON cy.id = s.course_year_id
     LEFT JOIN semesters sm ON sm.id = s.semester_id
     LEFT JOIN academic_years ay ON ay.id = s.academic_year_id
     LEFT JOIN departments dp ON dp.id = s.department_id
     LEFT JOIN meta_data_values title ON title.id = s.title_id
     LEFT JOIN meta_data_values gender ON gender.id = s.gender_id
     LEFT JOIN meta_data_values admission_category ON admission_category.id = s.admission_category_id
     LEFT JOIN meta_data_values religion ON religion.id = s.religion_id
     LEFT JOIN meta_data_values community ON community.id = s.community_id
     LEFT JOIN meta_data_values student_type ON student_type.id = s.student_type_id
     LEFT JOIN meta_data_values blood_group ON blood_group.id = s.blood_group_id
     LEFT JOIN meta_data_values father_blood_group ON father_blood_group.id = s.father_blood_group_id
     LEFT JOIN meta_data_values mother_blood_group ON mother_blood_group.id = s.mother_blood_group_id
     LEFT JOIN meta_data_values admission_status ON admission_status.id = s.admission_status_id
     LEFT JOIN meta_data_values fee_category ON fee_category.id = s.fee_category_id
     LEFT JOIN users parent ON parent.id = s.parent_user_id
     WHERE s.id = ? AND s.college_id = ?`,
    [id, collegeId],
  );
  if (!student) return json(res, 404, { error: "Student record not found." });

  const [attendance] = await db.execute(
    `SELECT id, attendance_date, status FROM student_attendance
     WHERE college_id = ? AND student_id = ? ORDER BY attendance_date DESC LIMIT 30`,
    [collegeId, id],
  );
  const [[attendanceSummary]] = await db.execute(
    `SELECT COUNT(*) AS total_days,
            COALESCE(SUM(status IN ('Present', 'OD')), 0) AS attended_days
     FROM student_attendance WHERE college_id = ? AND student_id = ?`,
    [collegeId, id],
  );
  const [marks] = await db.execute(
    `SELECT m.id, e.name AS exam_name, e.academic_year_id, ay.name AS academic_year_name,
            sb.name AS subject_name, sc.exam_date, sc.total_marks, sc.pass_mark, m.score,
            grade.name AS grade_name, grade.result AS grade_result, m.remarks,
            CASE WHEN sc.is_grade THEN grade.result
                 WHEN m.score >= sc.pass_mark THEN 'Pass' ELSE 'Fail' END AS result
     FROM exam_marks m
     JOIN exam_schedules sc ON sc.id = m.schedule_id
     JOIN exams e ON e.id = sc.exam_id AND e.is_published = TRUE
     JOIN exam_sections section ON section.exam_id = e.id AND section.marks_published = TRUE
     JOIN exam_schedule_sections schedule_section ON schedule_section.schedule_id = sc.id
       AND schedule_section.section = section.section
     JOIN students matched_student ON matched_student.id = m.student_id
       AND matched_student.section = section.section
       AND matched_student.academic_year_id = e.academic_year_id
       AND matched_student.semester_id = e.semester_id
       AND matched_student.class_name = e.class_name
     JOIN subjects sb ON sb.id = sc.subject_id
     JOIN academic_years ay ON ay.id = e.academic_year_id
     LEFT JOIN grades grade ON grade.id = m.grade_id
     WHERE m.student_id = ? AND e.college_id = ?
     ORDER BY sc.exam_date DESC, e.name, sb.name`,
    [id, collegeId],
  );
  const siblings = student.parent_user_id
    ? (await db.execute(
      `SELECT s.id, s.student_no, s.first_name, s.last_name, s.name, s.image_data_url,
              c.name AS course_name, d.name AS degree_name, cy.name AS year_name, sm.name AS semester_name
       FROM students s
       LEFT JOIN courses c ON c.id = s.course_id
       LEFT JOIN degrees d ON d.id = s.degree_id
       LEFT JOIN course_years cy ON cy.id = s.course_year_id
       LEFT JOIN semesters sm ON sm.id = s.semester_id
       WHERE s.college_id = ? AND s.parent_user_id = ? AND s.id <> ? AND s.status = 'Active'
       ORDER BY s.first_name, s.last_name`,
      [collegeId, student.parent_user_id, id],
    ))[0]
    : [];
  const [clubActivities] = await db.execute(
    `SELECT a.id, a.name AS activity_name, a.activity_type, a.activity_date, a.venue,
            c.name AS club_name, car.status AS registration_status
     FROM club_activities a
     JOIN clubs c ON c.id = a.club_id AND c.college_id = a.college_id
     LEFT JOIN club_activity_registrations car
       ON car.activity_id = a.id AND car.college_id = a.college_id AND car.student_id = ?
     WHERE a.college_id = ? AND a.status IN ('Published', 'Ongoing', 'Completed')
       AND (car.student_id IS NOT NULL OR EXISTS (
         SELECT 1 FROM club_memberships cm
         WHERE cm.college_id = a.college_id AND cm.club_id = a.club_id
           AND cm.student_id = ? AND cm.status = 'Approved'
       ))
     ORDER BY a.activity_date DESC, a.id DESC`,
    [id, collegeId, id],
  );
  const [clubAchievements] = await db.execute(
    `SELECT a.id, a.title, a.category, a.competition_name, a.achievement_date,
            a.awarding_organization, a.achievement_level, c.name AS club_name
     FROM club_achievements a
     JOIN clubs c ON c.id = a.club_id AND c.college_id = a.college_id
     WHERE a.college_id = ? AND a.status = 'Published'
       AND (EXISTS (
         SELECT 1 FROM club_achievement_students cas
         WHERE cas.college_id = a.college_id AND cas.achievement_id = a.id AND cas.student_id = ?
       ) OR (NOT EXISTS (
         SELECT 1 FROM club_achievement_students cas
         WHERE cas.college_id = a.college_id AND cas.achievement_id = a.id
       ) AND EXISTS (
         SELECT 1 FROM club_memberships cm
         WHERE cm.college_id = a.college_id AND cm.club_id = a.club_id
           AND cm.student_id = ? AND cm.status = 'Approved'
       )))
     ORDER BY a.achievement_date DESC, a.id DESC`,
    [collegeId, id, id],
  );
  return json(res, 200, {
    student,
    attendance,
    attendance_summary: {
      total_days: Number(attendanceSummary.total_days),
      attended_days: Number(attendanceSummary.attended_days),
      percentage: Number(attendanceSummary.total_days)
        ? Number(((Number(attendanceSummary.attended_days) / Number(attendanceSummary.total_days)) * 100).toFixed(1))
        : 0,
    },
    marks,
    siblings,
    club_activities: { configured: true, records: clubActivities },
    club_achievements: { configured: true, records: clubAchievements },
    fees: { configured: false, records: [] },
  });
}

async function saveProfile(db, req, res, kind, id, user) {
  const cfg = profileSql(kind);
  const body = await readBody(req);
  const fields = cfg.columns;
  const values = fieldValues(body, fields, kind);
  await validateMetadata(db, user.college_id, fields, values);
  await validateAcademicRefs(db, user.college_id, values);

  if (kind === "staff" && values.role_id) await validRole(db, values.role_id, user.college_id);
  if (kind === "staff" && values.reporting_to) {
    const [[reporter]] = await db.execute("SELECT id FROM staff WHERE id = ? AND college_id = ?", [values.reporting_to, user.college_id]);
    if (!reporter) throw Object.assign(new Error("Choose a reporting staff member in this college."), { status: 400 });
  }
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const current = id ? await profileDetail(connection, kind, id, user.college_id) : null;
    if (id && !current) {
      await connection.rollback();
      return json(res, 404, { error: `${kind === "staff" ? "Staff" : "Student"} record not found.` });
    }
    if (kind === "staff" && values.is_login_access) {
      const password = body.password || "";
      const accountId = current?.user_id || null;
      if (!accountId && !password) throw Object.assign(new Error("Enter a password for the staff login."), { status: 400 });
      values.user_id = await saveAccount(connection, {
        collegeId: user.college_id, organizationId: user.organization_id,
        userId: accountId, name: values.name, username: values.login_id, email: values.email,
        password, roleId: values.role_id, active: values.is_active,
      });
    } else if (kind === "staff") {
      values.user_id = current?.user_id || null;
      if (current?.user_id) {
        await deactivateIfUnshared(connection, current.user_id, user.college_id, { staffId: id });
      }
    }
    if (kind === "students") {
      const linkedParentId = body.link_existing ? positiveId(body.linked_user_id) : null;
      if (linkedParentId) {
        await validUser(connection, linkedParentId, user.college_id);
        values.parent_user_id = linkedParentId;
      } else if (values.is_parent_portal) {
        const existing = current?.parent_user_id || null;
        const password = body.parent_password || "";
        if (!existing && !password) throw Object.assign(new Error("Enter a password for the parent portal login."), { status: 400 });
        const parentName = values.father_name || values.mother_name || values.guardian_name || `${values.name} Parent`;
        const parentEmail = values.guardian_email || values.father_email || values.mother_email;
        values.parent_user_id = await saveAccount(connection, {
          collegeId: user.college_id, organizationId: user.organization_id,
          userId: existing, name: parentName, username: body.parent_login_id,
          email: parentEmail, password, roleId: positiveId(body.parent_role_id),
          active: values.is_active,
        });
      } else values.parent_user_id = current?.parent_user_id || null;
      if (current?.parent_user_id && id && Number(current.parent_user_id) !== Number(values.parent_user_id)) {
        await deactivateIfUnshared(connection, current.parent_user_id, user.college_id, { studentId: id });
      }
      if (values.is_student_portal) {
        const existing = current?.student_user_id || null;
        const password = body.student_password || "";
        if (!existing && !password) throw Object.assign(new Error("Enter a password for the student portal login."), { status: 400 });
        values.student_user_id = await saveAccount(connection, {
          collegeId: user.college_id, organizationId: user.organization_id,
          userId: existing, name: values.name, username: body.student_login_id,
          email: values.email, password, roleId: positiveId(body.student_role_id),
          active: values.is_active,
        });
      } else {
        values.student_user_id = current?.student_user_id || null;
        if (current?.student_user_id && id) {
          await deactivateIfUnshared(connection, current.student_user_id, user.college_id, { studentId: id });
        }
      }
      if (!values.is_parent_portal && current?.parent_user_id && id) {
        await deactivateIfUnshared(connection, current.parent_user_id, user.college_id, { studentId: id });
      }
    }
    const columns = [...fields, kind === "staff" ? "user_id" : "name"];
    const data = [...fields.map((field) => values[field] ?? null), kind === "staff" ? values.user_id ?? null : values.name];
    if (!id) {
      const [result] = await connection.execute(
        `INSERT INTO ${cfg.table} (college_id, ${columns.join(", ")})
         VALUES (?, ${columns.map(() => "?").join(", ")})`,
        [user.college_id, ...data],
      );
      await connection.commit();
      return json(res, 201, { id: Number(result.insertId) });
    }
    const assignments = columns.map((field) => `${field} = ?`).join(", ");
    const [result] = await connection.execute(
      `UPDATE ${cfg.table} SET ${assignments} WHERE id = ? AND college_id = ?`,
      [...data, id, user.college_id],
    );
    let updated = result.affectedRows > 0;
    if (!updated) {
      const [[record]] = await connection.execute(
        `SELECT id FROM ${cfg.table} WHERE id = ? AND college_id = ?`,
        [id, user.college_id],
      );
      updated = Boolean(record);
    }
    await connection.commit();
    json(res, updated ? 200 : 404, updated ? { ok: true } : { error: "Profile not found." });
  } catch (error) {
    await connection.rollback();
    if (error.code === "ER_DUP_ENTRY") {
      throw Object.assign(new Error(duplicateProfileError(error)), { status: 409 });
    }
    throw error;
  } finally {
    connection.release();
  }
}

async function staffRelated(db, req, res, parts, method, collegeId) {
  const staffId = positiveId(parts[1]);
  if (!staffId) return json(res, 400, { error: "Invalid staff ID." }), true;
  const [[staffRow]] = await db.execute("SELECT id FROM staff WHERE id = ? AND college_id = ?", [staffId, collegeId]);
  if (!staffRow) return json(res, 404, { error: "Staff record not found." }), true;
  const type = parts[2];
  if (!["experience", "education"].includes(type)) return false;
  const table = type === "experience" ? "staff_experience" : "staff_education";
  const id = parts[3] ? positiveId(parts[3]) : null;
  if (parts[3] && !id) return json(res, 400, { error: "Invalid record ID." }), true;
  if (method === "GET") {
    const [rows] = await db.execute(`SELECT * FROM ${table} WHERE staff_id = ? ORDER BY id`, [staffId]);
    return json(res, 200, { [type]: rows });
  }
  if (method === "DELETE" && id) {
    const [result] = await db.execute(`DELETE FROM ${table} WHERE id = ? AND staff_id = ?`, [id, staffId]);
    return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: "Record not found." }), true;
  }
  if (method !== "POST" && !(method === "PUT" && id)) return json(res, 405, { error: "Unsupported operation." }), true;
  const body = await readBody(req);
  let columns;
  let values;
  if (type === "experience") {
    const totalYears = body.total_experience_year === "" || body.total_experience_year === null || body.total_experience_year === undefined
      ? 0 : Number(body.total_experience_year);
    columns = ["from_date", "to_date", "worked_institution", "total_experience_year", "designation"];
    values = [
      dateValue(body.from_date, "From Date"),
      dateValue(body.to_date, "To Date"),
      cleanText(body.worked_institution, "Worked Institution", 180),
      totalYears,
      cleanText(body.designation, "Designation", 120),
    ];
    if (!values[0]) throw Object.assign(new Error("From Date is required."), { status: 400 });
    if (!Number.isFinite(totalYears) || totalYears < 0 || totalYears > 999.99) {
      throw Object.assign(new Error("Total Experience Year must be a non-negative number."), { status: 400 });
    }
    if (values[1] && values[1] < values[0]) throw Object.assign(new Error("To Date must be on or after From Date."), { status: 400 });
  } else {
    const completionYear = body.year_of_completion === "" || body.year_of_completion === null || body.year_of_completion === undefined
      ? null : Number(body.year_of_completion);
    columns = ["course_degree", "year_of_completion", "percentage", "studied_institution"];
    values = [
      cleanText(body.course_degree, "Course / Degree", 120),
      completionYear,
      body.percentage === "" || body.percentage === null || body.percentage === undefined ? null : Number(body.percentage),
      cleanText(body.studied_institution, "Studied Institution", 180),
    ];
    if (completionYear !== null && (!Number.isInteger(completionYear) || completionYear < 1900 || completionYear > 2200)) {
      throw Object.assign(new Error("Year of Completion must be a valid four-digit year."), { status: 400 });
    }
    if (values[2] !== null && (!Number.isFinite(values[2]) || values[2] < 0 || values[2] > 100)) {
      throw Object.assign(new Error("Percentage must be from 0 to 100."), { status: 400 });
    }
  }
  if (!id) {
    const [result] = await db.execute(
      `INSERT INTO ${table} (staff_id, ${columns.join(", ")}) VALUES (?, ${columns.map(() => "?").join(", ")})`,
      [staffId, ...values],
    );
    return json(res, 201, { id: Number(result.insertId) }), true;
  }
  const [result] = await db.execute(
    `UPDATE ${table} SET ${columns.map((column) => `${column} = ?`).join(", ")} WHERE id = ? AND staff_id = ?`,
    [...values, id, staffId],
  );
  return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: "Record not found." }), true;
}

export async function handleProfileOptions(db, req, res, parts, user) {
  if (parts[0] !== "options") return false;
  const url = new URL(req.url, "http://localhost");
  if (parts[1] === "roles") {
    const [rows] = await db.execute("SELECT id, name FROM roles WHERE college_id = ? ORDER BY name", [user.college_id]);
    return json(res, 200, { roles: rows });
  }
  if (parts[1] === "users") {
    const term = `%${(url.searchParams.get("search") || "").trim().slice(0, 80)}%`;
    const [rows] = await db.execute(
      `SELECT id, username, name, email FROM users
       WHERE college_id = ? AND (name LIKE ? OR username LIKE ? OR email LIKE ?)
       ORDER BY name LIMIT 50`,
      [user.college_id, term, term, term],
    );
    return json(res, 200, { users: rows });
  }
  if (parts[1] === "staff") {
    const [rows] = await db.execute(
      `SELECT id, employee_no, first_name, last_name
       FROM staff WHERE college_id = ? AND is_active = TRUE ORDER BY first_name, last_name LIMIT 1000`,
      [user.college_id],
    );
    return json(res, 200, { staff: rows });
  }
  if (parts[1] === "meta-values") {
    const name = cleanText(url.searchParams.get("name"), "Metadata name", 120);
    const [rows] = await db.execute(
      `SELECT v.id, v.code, v.name FROM meta_data_values v
       JOIN meta_data m ON m.id = v.meta_data_id
       WHERE m.college_id = ? AND m.name = ? AND v.is_active = TRUE
       ORDER BY v.sequence_order, v.name`,
      [user.college_id, name],
    );
    return json(res, 200, { values: rows });
  }
  return false;
}

export async function handleProfileRoutes(db, req, res, parts, method) {
  const kind = parts[0];
  if (!["staff", "students"].includes(kind)) return false;
  const isStudentView = kind === "students" && parts[1] === "view-options";
  const isStudentDashboard = kind === "students" && parts[2] === "dashboard";
  const studentViewList = kind === "students" && method === "GET"
    && new URL(req.url, "http://localhost").searchParams.get("view") === "1";
  const pages = kind === "staff"
    ? method === "POST" ? ["add-staff"]
      : method === "GET" && !parts[1] ? ["staffs", "staff-subject-allocation"]
        : ["staffs"]
    : isStudentView || isStudentDashboard || studentViewList
      ? ["view-students"]
      : method === "POST" ? ["add-student"] : ["student"];
  const user = await requirePage(req, res, db, pages);
  if (!user) return true;
  if (!user.college_id) return json(res, 403, { error: "Profiles are available only to college accounts." }), true;
  if (isStudentView) {
    if (method !== "GET") return json(res, 405, { error: "Unsupported operation." }), true;
    await studentViewOptions(db, res, user.college_id);
    return true;
  }
  if (isStudentDashboard) {
    if (method !== "GET") return json(res, 405, { error: "Unsupported operation." }), true;
    const id = positiveId(parts[1]);
    if (!id) return json(res, 400, { error: "Invalid student ID." }), true;
    await studentDashboard(db, res, id, user.college_id);
    return true;
  }
  if (kind === "staff" && parts.length > 2) {
    return await staffRelated(db, req, res, parts, method, user.college_id);
  }
  const id = parts[1] ? positiveId(parts[1]) : null;
  if (parts[1] && !id) return json(res, 400, { error: "Invalid profile ID." }), true;
  if (method === "GET" && !id) return await listProfiles(db, req, res, kind, user.college_id), true;
  if (method === "GET" && id) {
    const row = await profileDetail(db, kind, id, user.college_id);
    return json(res, row ? 200 : 404, row || { error: "Profile not found." }), true;
  }
  if ((method === "POST" && !id) || (method === "PUT" && id)) {
    await saveProfile(db, req, res, kind, id, user);
    return true;
  }
  if (method === "DELETE" && id) {
    if (kind === "staff") {
      const connection = await db.getConnection();
      try {
        await connection.beginTransaction();
        const [[staff]] = await connection.execute("SELECT user_id FROM staff WHERE id = ? AND college_id = ? FOR UPDATE", [id, user.college_id]);
        if (!staff) {
          await connection.rollback();
          return json(res, 404, { error: "Profile not found." }), true;
        }
        if (staff.user_id) {
          await deactivateIfUnshared(connection, staff.user_id, user.college_id, { staffId: id });
        }
        await connection.execute("DELETE FROM staff WHERE id = ? AND college_id = ?", [id, user.college_id]);
        await connection.commit();
        return json(res, 200, { ok: true }), true;
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    }
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [[student]] = await connection.execute(
        "SELECT student_user_id, parent_user_id FROM students WHERE id = ? AND college_id = ? FOR UPDATE",
        [id, user.college_id],
      );
      if (!student) {
        await connection.rollback();
        return json(res, 404, { error: "Profile not found." }), true;
      }
      for (const linkedId of new Set([student.student_user_id, student.parent_user_id].filter(Boolean).map(Number))) {
        await deactivateIfUnshared(connection, linkedId, user.college_id, { studentId: id });
      }
      await connection.execute("DELETE FROM students WHERE id = ? AND college_id = ?", [id, user.college_id]);
      await connection.commit();
      return json(res, 200, { ok: true }), true;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }
  return json(res, 405, { error: "Unsupported operation." }), true;
}
