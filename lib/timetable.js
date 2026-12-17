import { cleanText, json, positiveId, readBody, requirePage } from "./api.js";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const TIMETABLE_PAGES = [
  "time-table-entry", "view-time-table", "staff-time-table",
  "student-my-time-table", "staff-my-time-table",
];
const PERIOD_PAGES = ["period-timings", ...TIMETABLE_PAGES];

function collegeId(user, res) {
  if (!user.college_id) {
    json(res, 403, { error: "Timetables are available only to college accounts." });
    return null;
  }
  return user.college_id;
}

function timeValue(value, label) {
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw Object.assign(new Error(`${label} must use 24-hour HH:MM format.`), { status: 400 });
  }
  return `${value}:00`;
}

async function getPeriods(db, college, res) {
  const [rows] = await db.execute(
    `SELECT id, name, TIME_FORMAT(from_time, '%H:%i') AS from_time,
            TIME_FORMAT(to_time, '%H:%i') AS to_time, sort_order
     FROM period_timings WHERE college_id = ? ORDER BY sort_order, from_time, name`,
    [college],
  );
  json(res, 200, { periods: rows.map((row) => ({ ...row, id: Number(row.id) })) });
}

async function periodRoute(db, req, res, parts, method) {
  const permission = await requirePage(req, res, db, method === "GET" ? PERIOD_PAGES : ["period-timings"]);
  if (!permission) return;
  const college = collegeId(permission, res);
  if (!college) return;
  const id = parts[1] ? positiveId(parts[1]) : null;
  if (parts[1] && !id) return json(res, 400, { error: "Invalid period ID." });
  if (method === "GET" && !id) return getPeriods(db, college, res);
  const body = await readBody(req);
  if (method === "POST" || (method === "PUT" && id)) {
    const name = cleanText(body.name, "Period name", 80);
    const from = timeValue(body.from_time, "From Time");
    const to = timeValue(body.to_time, "To Time");
    if (from >= to) throw Object.assign(new Error("To Time must be later than From Time."), { status: 400 });
    if (method === "POST") {
      const [result] = await db.execute(
        "INSERT INTO period_timings (college_id, name, from_time, to_time, sort_order) VALUES (?, ?, ?, ?, ?)",
        [college, name, from, to, Number(body.sort_order) || 0],
      );
      return json(res, 201, { id: Number(result.insertId) });
    }
    const [result] = await db.execute(
      `UPDATE period_timings SET name=?, from_time=?, to_time=?, sort_order=?
       WHERE id=? AND college_id=?`,
      [name, from, to, Number(body.sort_order) || 0, id, college],
    );
    return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: "Period not found." });
  }
  if (method === "DELETE" && id) {
    const [result] = await db.execute("DELETE FROM period_timings WHERE id=? AND college_id=?", [id, college]);
    return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: "Period not found." });
  }
  json(res, 405, { error: "Unsupported operation." });
}

function timetableValues(body) {
  const day = cleanText(body.day, "Day", 12);
  if (!DAYS.includes(day)) throw Object.assign(new Error("Choose a valid day of the week."), { status: 400 });
  const periodId = positiveId(body.period_id);
  if (!periodId) throw Object.assign(new Error("Choose a period."), { status: 400 });
  return [
    cleanText(body.academic_year, "Academic year", 20),
    cleanText(body.class_name, "Class", 80),
    cleanText(body.section, "Section", 80),
    day,
    periodId,
    cleanText(body.subject_name, "Subject", 120),
    cleanText(body.teacher_name, "Teacher", 120),
  ];
}

async function checkPeriod(db, college, periodId) {
  const [[period]] = await db.execute(
    "SELECT id FROM period_timings WHERE id = ? AND college_id = ?",
    [periodId, college],
  );
  if (!period) throw Object.assign(new Error("Choose a period from this college."), { status: 400 });
}

async function entryRows(db, college, filters = {}) {
  const clauses = ["t.college_id = ?"];
  const args = [college];
  for (const [field, value] of Object.entries(filters)) {
    if (!value) continue;
    clauses.push(`t.${field} = ?`);
    args.push(value);
  }
  const [rows] = await db.execute(
    `SELECT t.id, t.academic_year, t.class_name, t.section, t.day,
            t.period_id, p.name AS period_name, p.sort_order AS period_order,
            t.subject_name, t.teacher_name,
            TIME_FORMAT(p.from_time, '%H:%i') AS from_time,
            TIME_FORMAT(p.to_time, '%H:%i') AS to_time
     FROM timetable_entries t JOIN period_timings p ON p.id = t.period_id
     WHERE ${clauses.join(" AND ")}
     ORDER BY FIELD(t.day, 'Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'),
              p.sort_order, p.from_time`,
    args,
  );
  return rows.map((row) => ({ ...row, id: Number(row.id), period_id: Number(row.period_id) }));
}

async function entryRoute(db, req, res, parts, method) {
  const isView = parts[1] === "view";
  const isStaffView = parts[1] === "staff-view";
  const permissionSlugs = method !== "GET"
    ? ["time-table-entry"]
    : isView
      ? ["view-time-table", "student-my-time-table"]
      : isStaffView
        ? ["staff-time-table", "staff-my-time-table"]
        : TIMETABLE_PAGES;
  const user = await requirePage(req, res, db, permissionSlugs);
  if (!user) return;
  const college = collegeId(user, res);
  if (!college) return;

  if (method === "GET" && isView) {
    const url = new URL(req.url, "http://localhost");
    const academicYear = cleanText(url.searchParams.get("academic_year") || "", "Academic year", 20);
    const className = cleanText(url.searchParams.get("class_name") || "", "Class", 80);
    const section = cleanText(url.searchParams.get("section") || "", "Section", 80);
    if (!academicYear || !className || !section) throw Object.assign(new Error("Choose academic year, class, and section."), { status: 400 });
    return json(res, 200, {
      entries: await entryRows(db, college, { academic_year: academicYear, class_name: className, section }),
      periods: (await periodList(db, college)).periods,
    });
  }
  if (method === "GET" && isStaffView) {
    const url = new URL(req.url, "http://localhost");
    const teacher = cleanText(url.searchParams.get("teacher") || "", "Teacher", 120);
    if (!teacher) throw Object.assign(new Error("Choose a teacher."), { status: 400 });
    return json(res, 200, {
      entries: await entryRows(db, college, { teacher_name: teacher }),
      periods: (await periodList(db, college)).periods,
    });
  }
  if (method === "GET") return json(res, 200, { entries: await entryRows(db, college) });
  const id = parts[1] ? positiveId(parts[1]) : null;
  if (parts[1] && !id) return json(res, 400, { error: "Invalid timetable ID." });
  const body = await readBody(req);
  if (method === "POST" || (method === "PUT" && id)) {
    const values = timetableValues(body);
    await checkPeriod(db, college, values[4]);
    if (method === "POST") {
      const [result] = await db.execute(
        `INSERT INTO timetable_entries (college_id, academic_year, class_name, section, day, period_id, subject_name, teacher_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [college, ...values],
      );
      return json(res, 201, { id: Number(result.insertId) });
    }
    const [result] = await db.execute(
      `UPDATE timetable_entries SET academic_year=?, class_name=?, section=?, day=?, period_id=?,
       subject_name=?, teacher_name=? WHERE id=? AND college_id=?`,
      [...values, id, college],
    );
    return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: "Timetable entry not found." });
  }
  if (method === "DELETE" && id) {
    const [result] = await db.execute("DELETE FROM timetable_entries WHERE id=? AND college_id=?", [id, college]);
    return json(res, result.affectedRows ? 200 : 404, result.affectedRows ? { ok: true } : { error: "Timetable entry not found." });
  }
  json(res, 405, { error: "Unsupported operation." });
}

async function periodList(db, college) {
  const [rows] = await db.execute(
    `SELECT id, name, TIME_FORMAT(from_time, '%H:%i') AS from_time,
            TIME_FORMAT(to_time, '%H:%i') AS to_time, sort_order
     FROM period_timings WHERE college_id = ? ORDER BY sort_order, from_time, name`,
    [college],
  );
  return { periods: rows.map((row) => ({ ...row, id: Number(row.id) })) };
}

async function ownTimetable(db, req, res, kind) {
  const pageSlug = kind === "student" ? "student-my-time-table" : "staff-my-time-table";
  const user = await requirePage(req, res, db, [pageSlug]);
  if (!user) return;
  const college = collegeId(user, res);
  if (!college) return;
  if (kind === "staff") {
    const entries = await entryRows(db, college, { teacher_name: user.name });
    return json(res, 200, { entries, periods: (await periodList(db, college)).periods, teacher: user.name });
  }
  const [[student]] = await db.execute(
    `SELECT class_name, section FROM students
     WHERE college_id = ? AND email <> '' AND LOWER(email) = LOWER(?) LIMIT 1`,
    [college, user.email || ""],
  );
  if (!student?.class_name || !student.section) {
    return json(res, 404, { error: "Your student profile is not linked to a class and section yet." });
  }
  const [years] = await db.execute(
    `SELECT academic_year FROM timetable_entries
     WHERE college_id = ? AND class_name = ? AND section = ?
     GROUP BY academic_year ORDER BY academic_year DESC LIMIT 1`,
    [college, student.class_name, student.section],
  );
  const academicYear = years[0]?.academic_year;
  if (!academicYear) return json(res, 200, { entries: [], periods: (await periodList(db, college)).periods, student });
  return json(res, 200, {
    entries: await entryRows(db, college, {
      academic_year: academicYear, class_name: student.class_name, section: student.section,
    }),
    periods: (await periodList(db, college)).periods,
    student,
  });
}

export async function handleTimetableRoutes(db, req, res, parts, method) {
  if (parts[0] === "periods") return periodRoute(db, req, res, parts, method);
  if (parts[0] !== "timetable") return false;
  if (parts[1] === "my-student" && method === "GET") return ownTimetable(db, req, res, "student");
  if (parts[1] === "my-staff" && method === "GET") return ownTimetable(db, req, res, "staff");
  return entryRoute(db, req, res, parts, method);
}
