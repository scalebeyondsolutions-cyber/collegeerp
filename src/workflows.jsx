import { useEffect, useMemo, useState } from "react";
import { api, send } from "./api.js";

function ErrorText({ children }) {
  return children ? <div className="alert" role="alert">{children}</div> : null;
}

function Header({ eyebrow, title, description, action }) {
  return <header className="page-header"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1>{description && <p className="muted">{description}</p>}</div>{action}</header>;
}

function Input({ label, value, onChange, type = "text", ...props }) {
  return <label className="field"><span>{label}</span><input type={type} value={value ?? ""} onChange={(event) => onChange(event.target.value)} {...props} /></label>;
}

function Select({ label, value, onChange, options, placeholder = "Select an option", ...props }) {
  return <label className="field"><span>{label}</span><select value={value ?? ""} onChange={(event) => onChange(event.target.value)} {...props}><option value="">{placeholder}</option>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>;
}

function useData(path, key, enabled = true) {
  const [rows, setRows] = useState([]);
  const [extra, setExtra] = useState({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    if (!enabled) {
      setRows([]);
      setExtra({});
      setError("");
      setLoading(false);
      return () => { active = false; };
    }
    setLoading(true);
    api(path).then((result) => {
      if (!active) return;
      setRows(result[key] || []);
      setExtra(result);
      setError("");
    }).catch((issue) => {
      if (active) setError(issue.message);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [path, key, enabled, revision]);
  return { rows, setRows, extra, error, loading, reload: () => setRevision((value) => value + 1) };
}

function Table({ columns, rows, empty = "No records found." }) {
  if (!rows.length) return <section className="panel"><div className="empty-state"><strong>Nothing to show yet</strong><p>{empty}</p></div></section>;
  return <div className="panel table-wrap"><table><thead><tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={row.id || `${row.student_id || row.staff_id || "row"}-${row.month || row.date || index}`}>{columns.map((column) => <td key={column.key}>{column.render ? column.render(row) : row[column.key] ?? "—"}</td>)}</tr>)}</tbody></table></div>;
}

function Cards({ rows, onSelect, secondary = (row) => row.class_name ? `Class ${row.class_name} · Section ${row.section}` : "" }) {
  if (!rows.length) return <section className="panel"><div className="empty-state"><strong>No classes to show</strong><p>Assign active students to an academic year, semester, class, and section.</p></div></section>;
  return <section className="workflow-card-grid">{rows.map((row) => <button className="workflow-card" key={row.id || `${row.academic_year_id}-${row.semester_id}-${row.class_name}-${row.section}`} onClick={() => onSelect(row)}>
    <strong>{row.label || row.name || row.staff_name}</strong>
    <span>{secondary(row)}</span>
    {row.student_count !== undefined && <small>{row.student_count} students</small>}
    {row.employee_no && <small>{row.employee_no} · {row.department_name || "No department"}</small>}
  </button>)}</section>;
}

function ToggleStatus({ value, onChange }) {
  return <div className="attendance-toggle">{["Present", "Absent", "OD"].map((status) => <button type="button" key={status} className={value === status ? `selected ${status.toLowerCase()}` : ""} onClick={() => onChange(status)}>{status}</button>)}</div>;
}

function selectedGroupQuery(group) {
  return new URLSearchParams({
    academic_year_id: group.academic_year_id,
    semester_id: group.semester_id,
    class_name: group.class_name,
    section: group.section,
  }).toString();
}

function monthsBetween(start, end) {
  if (!start || !end) return [];
  const result = [];
  const date = new Date(`${String(start).slice(0, 7)}-01T00:00:00Z`);
  const last = String(end).slice(0, 7);
  while (date.toISOString().slice(0, 7) <= last) {
    result.push(date.toISOString().slice(0, 7));
    date.setUTCMonth(date.getUTCMonth() + 1);
  }
  return result;
}

function monthLabel(value) {
  return new Date(`${value}-01T00:00:00Z`).toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
}

export function AllocationPage({ type }) {
  const semesterType = type === "semester";
  const resource = `academic/allocations/${type}`;
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ staff_id: "", academic_year_id: "", course_id: "", degree_id: "", year_id: "", semester_id: "", subject_id: "", class_name: "", section: "" });
  const data = useData(resource, "allocations");
  const staff = useData("academic/options/staff", "staff");
  const years = useData("academic/academic-years?options=1", "academic-years");
  const courses = useData("academic/courses?options=1", "courses");
  const degrees = useData(`academic/degrees?options=1${form.course_id ? `&course_id=${form.course_id}` : ""}`, "degrees");
  const courseYears = useData(`academic/years?options=1${form.course_id ? `&course_id=${form.course_id}` : ""}`, "years");
  const semesters = useData(`academic/semesters?options=1${form.course_id ? `&course_id=${form.course_id}` : ""}`, "semesters");
  const subjects = useData("academic/subjects?options=1", "subjects", !semesterType);
  const classes = useData(
    `academic/allocations/options/classes?academic_year_id=${form.academic_year_id}&semester_id=${form.semester_id}`,
    "classes",
    Boolean(form.academic_year_id && form.semester_id),
  );
  const [sectionValue, setSectionValue] = useState("");
  const [classValue, setClassValue] = useState("");
  const classPairs = useMemo(() => [...new Map(classes.rows.map((row) => [`${row.class_name}\u0000${row.section}`, row])).values()], [classes.rows]);
  const visible = data.rows.filter((row) => JSON.stringify(row).toLowerCase().includes(search.toLowerCase()));
  function update(key, value, reset = {}) {
    setForm((current) => ({ ...current, [key]: value, ...reset }));
    if (key === "semester_id" || key === "academic_year_id") {
      setClassValue("");
      setSectionValue("");
    }
  }
  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await send(resource, "POST", {
        ...form, staff_id: Number(form.staff_id), academic_year_id: Number(form.academic_year_id),
        course_id: semesterType ? Number(form.course_id) : undefined,
        degree_id: semesterType ? Number(form.degree_id) : undefined,
        year_id: semesterType ? Number(form.year_id) : undefined,
        semester_id: Number(form.semester_id), subject_id: semesterType ? undefined : Number(form.subject_id),
        class_name: classValue, section: sectionValue,
      });
      setForm({ staff_id: "", academic_year_id: "", course_id: "", degree_id: "", year_id: "", semester_id: "", subject_id: "", class_name: "", section: "" });
      setClassValue("");
      setSectionValue("");
      await data.reload();
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }
  async function remove(row) {
    if (!window.confirm("Remove this staff allocation?")) return;
    try { await send(`${resource}/${row.id}`, "DELETE"); await data.reload(); }
    catch (issue) { setError(issue.message); }
  }
  return <>
    <Header eyebrow="APP SETTINGS" title={semesterType ? "Staff Semester Allocation" : "Staff Subject Allocation"} description={semesterType ? "Assign class and semester responsibilities to a staff member." : "Assign subjects to staff for a class, section, and semester."} />
    <ErrorText>{error || data.error || staff.error || years.error || courses.error || degrees.error || courseYears.error || semesters.error || subjects.error || classes.error}</ErrorText>
    <form className="editor workflow-form" onSubmit={submit}>
      <div className="workflow-fields">
        <Select label="Staff" value={form.staff_id} onChange={(value) => update("staff_id", value)} required options={staff.rows.map((row) => ({ value: row.id, label: `${row.first_name} ${row.last_name} (${row.employee_no})` }))} />
        <Select label="Academic Year" value={form.academic_year_id} onChange={(value) => update("academic_year_id", value)} required options={years.rows.map((row) => ({ value: row.id, label: row.name }))} />
        {semesterType && <>
          <Select label="Course" value={form.course_id} onChange={(value) => update("course_id", value, { degree_id: "", year_id: "", semester_id: "" })} required options={courses.rows.map((row) => ({ value: row.id, label: row.name }))} />
          <Select label="Degree" value={form.degree_id} onChange={(value) => update("degree_id", value, { year_id: "", semester_id: "" })} required options={degrees.rows.filter((row) => Number(row.course_id) === Number(form.course_id)).map((row) => ({ value: row.id, label: row.name }))} />
          <Select label="Year" value={form.year_id} onChange={(value) => update("year_id", value, { semester_id: "" })} required options={courseYears.rows.filter((row) => Number(row.course_id) === Number(form.course_id) && Number(row.degree_id) === Number(form.degree_id)).map((row) => ({ value: row.id, label: row.name }))} />
        </>}
        <Select label="Semester" value={form.semester_id} onChange={(value) => update("semester_id", value)} required options={semesters.rows.filter((row) => !semesterType || (Number(row.course_id) === Number(form.course_id) && Number(row.degree_id) === Number(form.degree_id) && Number(row.year_id) === Number(form.year_id))).map((row) => ({ value: row.id, label: row.name }))} />
        {!semesterType && <Select label="Subject" value={form.subject_id} onChange={(value) => update("subject_id", value)} required options={subjects.rows.map((row) => ({ value: row.id, label: `${row.code} · ${row.name}` }))} />}
        <Select label="Class" value={classValue} onChange={(value) => { setClassValue(value); setSectionValue(""); }} required options={[...new Set(classPairs.map((row) => row.class_name))].map((value) => ({ value, label: value }))} />
        <Select label="Section" value={sectionValue} onChange={setSectionValue} required options={classPairs.filter((row) => row.class_name === classValue).map((row) => ({ value: row.section, label: row.section }))} />
      </div>
      <div className="editor-actions"><button className="button primary" disabled={busy}>{busy ? "Saving…" : "Add Allocation"}</button></div>
    </form>
    <label className="workflow-search"><span>Search allocations</span><input value={search} onChange={(event) => setSearch(event.target.value)} /></label>
    <Table rows={visible} empty="Add staff allocations to define teacher access." columns={semesterType ? [
      { key: "staff_name", label: "Staff" }, { key: "academic_year", label: "Academic Year" },
      { key: "course_name", label: "Course" }, { key: "degree_name", label: "Degree" },
      { key: "year_name", label: "Year" }, { key: "semester_name", label: "Semester" },
      { key: "class_name", label: "Class" }, { key: "section", label: "Section" },
      { key: "actions", label: "Actions", render: (row) => <button className="text-button danger-text" onClick={() => remove(row)}>Remove</button> },
    ] : [
      { key: "staff_name", label: "Staff" }, { key: "academic_year", label: "Academic Year" },
      { key: "semester_name", label: "Semester" }, { key: "subject_name", label: "Subject" },
      { key: "class_name", label: "Class" }, { key: "section", label: "Section" },
      { key: "actions", label: "Actions", render: (row) => <button className="text-button danger-text" onClick={() => remove(row)}>Remove</button> },
    ]} />
  </>;
}

export function StaffSemesterAllocationPage() {
  const [academicYearId, setAcademicYearId] = useState("");
  const [editing, setEditing] = useState(null);
  const [staffId, setStaffId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const years = useData("academic/academic-years?options=1", "academic-years");
  const staff = useData("academic/options/staff", "staff");
  const semesters = useData(
    `academic/semester-staff-roles?academic_year_id=${academicYearId}`,
    "semesters",
    Boolean(academicYearId),
  );
  useEffect(() => {
    if (academicYearId || !years.rows.length) return;
    const activeYear = years.rows.find((row) => row.is_active) || years.rows[0];
    setAcademicYearId(String(activeYear.id));
  }, [academicYearId, years.rows]);

  function manage(row, role) {
    setEditing({ semester: row, role });
    setStaffId(String(role === "incharge" ? row.incharge_staff_id || "" : row.placement_coordinator_staff_id || ""));
    setError("");
  }
  async function save(event) {
    event.preventDefault();
    if (!editing) return;
    setBusy(true);
    setError("");
    try {
      await send("academic/semester-staff-roles", "POST", {
        academic_year_id: Number(academicYearId),
        semester_id: Number(editing.semester.semester_id),
        role: editing.role,
        staff_id: staffId ? Number(staffId) : null,
      });
      setEditing(null);
      await semesters.reload();
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }

  const title = editing?.role === "incharge" ? "Manage Incharge" : "Manage Placement Coordinator";
  const semesterLabel = editing
    ? [editing.semester.course_name, editing.semester.degree_name, editing.semester.year_name, editing.semester.semester_name].join(" · ")
    : "";
  return <>
    <Header eyebrow="APP SETTINGS" title="Staff Semester Allocation" description="Assign one incharge and one placement coordinator to each semester for an academic year." />
    <ErrorText>{error || years.error || staff.error || semesters.error}</ErrorText>
    <div className="workflow-filter">
      <Select label="Academic Year" value={academicYearId} onChange={(value) => { setAcademicYearId(value); setEditing(null); setError(""); }} required options={years.rows.map((row) => ({ value: row.id, label: row.name }))} />
    </div>
    {editing && <form className="editor workflow-form" onSubmit={save}>
      <div className="editor-title"><strong>{title}</strong><button type="button" className="icon-button" aria-label="Close assignment" onClick={() => setEditing(null)}>×</button></div>
      <p className="muted">{semesterLabel}</p>
      <div className="workflow-fields">
        <Select label="Staff" value={staffId} onChange={setStaffId} placeholder="No staff assigned" options={staff.rows.map((row) => ({
          value: row.id,
          label: `${row.first_name} ${row.last_name} (${row.employee_no})`,
        }))} />
      </div>
      <div className="editor-actions"><button type="button" className="button secondary" onClick={() => setEditing(null)}>Cancel</button><button className="button primary" disabled={busy || staff.loading || semesters.loading}>{busy ? "Saving…" : "Save Assignment"}</button></div>
    </form>}
    {semesters.loading ? <section className="panel"><p className="loading">Loading semesters…</p></section> : semesters.error
      ? <section className="panel"><div className="empty-state"><strong>Semester list unavailable</strong><p>Change the academic year to retry.</p></div></section>
      : <Table rows={semesters.rows} empty="No active semesters are configured for this college." columns={[
      { key: "course_name", label: "Course" },
      { key: "degree_name", label: "Degree" },
      { key: "year_name", label: "Year" },
      { key: "semester_name", label: "Semester" },
      { key: "incharge_name", label: "Incharge" },
      { key: "manage_incharge", label: "Manage Incharge", render: (row) => <button className="text-button" onClick={() => manage(row, "incharge")}>Manage Incharge</button> },
      { key: "placement_coordinator_name", label: "Placement Coordinator" },
      { key: "manage_placement_coordinator", label: "Manage Placement Coordinator", render: (row) => <button className="text-button" onClick={() => manage(row, "placement_coordinator")}>Manage Placement Coordinator</button> },
    ]} />}
  </>;
}

export function StudentAttendancePage({ view = "entry" }) {
  const [selected, setSelected] = useState(null);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [attendance, setAttendance] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const groups = useData(`attendance/student-groups?view=${view}`, "groups");
  const query = selected ? selectedGroupQuery(selected) : "";
  const entry = useData(`attendance/student-entry?${query}&date=${date}`, "students", view === "entry" && Boolean(selected));
  const detail = useData(`attendance/student-records?${query}&month=${month}`, "records", view === "view" && Boolean(selected));
  const report = useData(`attendance/student-report?${query}`, "rows", view === "report" && Boolean(selected));
  useEffect(() => {
    if (view === "entry" && selected) setAttendance(Object.fromEntries(entry.rows.map((row) => [row.id, row.attendance_status || "Present"])));
  }, [entry.rows, selected, view]);
  function updateStatus(studentId, status) { setAttendance((current) => ({ ...current, [studentId]: status })); }
  async function save() {
    setBusy(true);
    setError("");
    try {
      await send(`attendance/student-entry?${query}&date=${date}`, "POST", {
        attendance: entry.rows.map((row) => ({ student_id: row.id, status: attendance[row.id] || "Present" })),
      });
      setError("Attendance saved.");
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }
  const title = view === "entry" ? "Student Attendance Entry" : view === "report" ? "Student Attendance Report" : "Student Attendance View";
  const groupsError = groups.error;
  if (selected) {
    if (view === "entry") return <>
      <Header eyebrow="STUDENT ATTENDANCE" title={selected.label} description={`Class ${selected.class_name} · Section ${selected.section}`} action={<button className="button secondary" onClick={() => setSelected(null)}>Back to classes</button>} />
      <div className="workflow-filter"><Input label="Attendance date" type="date" value={date} onChange={setDate} min={String(selected.start_date).slice(0, 10)} max={String(selected.end_date).slice(0, 10)} /></div>
      <ErrorText>{error || entry.error}</ErrorText>
      <div className="panel attendance-list">{entry.rows.map((student) => <article className="attendance-row" key={student.id}>
        <div className="attendance-person">{student.image_data_url ? <img src={student.image_data_url} alt="" /> : <span className="student-card-avatar">{(student.first_name || student.name).slice(0, 1)}</span>}<div><strong>{student.name}</strong><small>Student ID: {student.student_no}</small></div></div>
        <ToggleStatus value={attendance[student.id] || "Present"} onChange={(status) => updateStatus(student.id, status)} />
      </article>)}</div>
      <div className="attendance-submit"><button className="button primary" disabled={busy || !entry.rows.length} onClick={save}>{busy ? "Saving…" : "Submit Attendance"}</button></div>
    </>;
    if (view === "view") return <>
      <Header eyebrow="STUDENT ATTENDANCE" title={selected.label} description={`Monthly attendance · Class ${selected.class_name} · Section ${selected.section}`} action={<button className="button secondary" onClick={() => setSelected(null)}>Back to classes</button>} />
      <div className="workflow-filter"><Input label="Month" type="month" value={month} min={String(selected.start_date).slice(0, 7)} max={String(selected.end_date).slice(0, 7)} onChange={setMonth} /></div>
      <ErrorText>{detail.error}</ErrorText>
      <Table rows={detail.rows} empty="No attendance has been marked for this month." columns={[
        { key: "student_no", label: "Student ID" }, { key: "name", label: "Student" },
        { key: "attendance_date", label: "Date", render: (row) => row.attendance_date ? String(row.attendance_date).slice(0, 10) : "—" },
        { key: "status", label: "Attendance" },
      ]} />
    </>;
    const months = monthsBetween(selected.start_date, selected.end_date);
    const rowsByStudent = new Map();
    for (const row of report.rows) {
      const current = rowsByStudent.get(row.student_id) || { ...row, months: {} };
      current.months[row.month] = row;
      rowsByStudent.set(row.student_id, current);
    }
    return <>
      <Header eyebrow="STUDENT ATTENDANCE" title={selected.label} description={`Marked-day summary · Academic year ${selected.academic_year}`} action={<button className="button secondary" onClick={() => setSelected(null)}>Back to classes</button>} />
      <ErrorText>{report.error}</ErrorText>
      <div className="table-wrap panel attendance-report"><table><thead><tr><th>Student ID</th><th>Student</th>{months.map((value) => <th key={value}>{monthLabel(value)}</th>)}</tr></thead><tbody>
        {[...rowsByStudent.values()].map((row) => <tr key={row.student_id}><td>{row.student_no}</td><td>{row.name}</td>{months.map((value) => {
          const item = row.months[value];
          return <td key={value}>{item ? `Days ${item.total_days} · P ${item.present} · A ${item.absent} · OD ${item.od}` : "Days 0 · P 0 · A 0 · OD 0"}</td>;
        })}</tr>)}
      </tbody></table></div>
    </>;
  }
  return <>
    <Header eyebrow="ATTENDANCE" title={title} description={view === "entry" ? "Choose a semester, class, and section to mark daily attendance." : view === "report" ? "Monthly totals include only days with marked attendance." : "Choose a class to review daily attendance for a month."} />
    <ErrorText>{groupsError}</ErrorText>
    <Cards rows={groups.rows} onSelect={setSelected} />
  </>;
}

export function StaffAttendancePage({ view = "entry" }) {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [yearId, setYearId] = useState("");
  const [selectedStaff, setSelectedStaff] = useState(null);
  const [attendance, setAttendance] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const entry = useData(`attendance/staff-entry?date=${date}`, "staff", view === "entry");
  const staffCards = useData(`attendance/staff-groups?view=${view}`, "staff", view !== "entry");
  const years = useData("academic/academic-years?options=1", "academic-years", view === "report" || view === "view");
  const activeYear = years.rows.find((row) => row.is_active) || years.rows[0];
  useEffect(() => {
    if (view !== "view" || !activeYear) return;
    const minMonth = String(activeYear.start_date).slice(0, 7);
    const maxMonth = String(activeYear.end_date).slice(0, 7);
    if (month < minMonth || month > maxMonth) setMonth(minMonth);
  }, [view, activeYear?.id, activeYear?.start_date, activeYear?.end_date, month]);
  const detail = useData(
    `attendance/staff-records?staff_id=${selectedStaff?.id || ""}&month=${month}&academic_year_id=${activeYear?.id || ""}`,
    "records",
    view === "view" && Boolean(selectedStaff && activeYear),
  );
  const report = useData(
    `attendance/staff-report?academic_year_id=${yearId}&staff_id=${selectedStaff?.id || ""}`,
    "rows",
    view === "report" && Boolean(yearId && selectedStaff),
  );
  useEffect(() => {
    if (view === "entry") setAttendance(Object.fromEntries(entry.rows.map((row) => [row.id, {
      status: row.status || "Present", day_type: row.day_type || "Full Day",
      in_time: row.in_time || "09:00", out_time: row.out_time || "16:00",
    }])));
  }, [entry.rows, view]);
  function update(id, key, value) {
    setAttendance((current) => ({ ...current, [id]: { ...current[id], [key]: value } }));
  }
  async function save() {
    setBusy(true);
    setError("");
    try {
      await send(`attendance/staff-entry?date=${date}`, "POST", {
        attendance: entry.rows.map((row) => ({ staff_id: row.id, ...(attendance[row.id] || {}) })),
      });
      setError("Attendance saved.");
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }
  if (view === "entry") return <>
    <Header eyebrow="STAFF ATTENDANCE" title="Attendance Entry" description="Mark status, day type, and working hours for each active staff member." />
    <div className="workflow-filter"><Input label="Attendance date" type="date" value={date} onChange={setDate} /></div>
    <ErrorText>{error || entry.error}</ErrorText>
    <div className="panel attendance-list">{entry.rows.map((row) => <article className="attendance-row staff-attendance-row" key={row.id}>
      <div className="attendance-person"><div className="student-card-avatar">{row.first_name.slice(0, 1)}</div><div><strong>{row.first_name} {row.last_name}</strong><small>{row.employee_no} · {row.department_name || "No department"} · {row.designation_name || "No designation"}</small></div></div>
      <ToggleStatus value={attendance[row.id]?.status || "Present"} onChange={(status) => update(row.id, "status", status)} />
      <div className="attendance-times"><Input label="In Time" type="time" value={attendance[row.id]?.in_time || "09:00"} disabled={attendance[row.id]?.status !== "Present"} onChange={(value) => update(row.id, "in_time", value)} /><Input label="Out Time" type="time" value={attendance[row.id]?.out_time || "16:00"} disabled={attendance[row.id]?.status !== "Present"} onChange={(value) => update(row.id, "out_time", value)} /><Select label="Day Type" value={attendance[row.id]?.day_type || "Full Day"} disabled={attendance[row.id]?.status !== "Present"} onChange={(value) => update(row.id, "day_type", value)} options={["Full Day", "Half Day"].map((value) => ({ value, label: value }))} /></div>
    </article>)}</div>
    <div className="attendance-submit"><button className="button primary" disabled={busy || !entry.rows.length} onClick={save}>{busy ? "Saving…" : "Submit Attendance"}</button></div>
  </>;
  if (view === "report" && selectedStaff) {
    const months = monthsBetween(report.extra.start_date, report.extra.end_date);
    const map = new Map(report.rows.map((row) => [row.month, row]));
    return <>
      <Header eyebrow="STAFF ATTENDANCE" title={`${selectedStaff.first_name} ${selectedStaff.last_name}`} description={`Attendance report · Academic year ${years.rows.find((row) => Number(row.id) === Number(yearId))?.name || ""}`} action={<button className="button secondary" onClick={() => setSelectedStaff(null)}>Back to staff</button>} />
      <ErrorText>{report.error}</ErrorText>
      <div className="table-wrap panel attendance-report"><table><thead><tr><th>Month</th><th>Present</th><th>Absent</th><th>OD</th><th>Full Day</th><th>Half Day</th><th>Late Attendance</th><th>Early Attendance</th></tr></thead><tbody>{months.map((monthValue) => {
        const row = map.get(monthValue) || {};
        return <tr key={monthValue}><td>{monthLabel(monthValue)}</td><td>{row.present || 0}</td><td>{row.absent || 0}</td><td>{row.od || 0}</td><td>{row.full_days || 0}</td><td>{row.half_days || 0}</td><td>{row.late_attendance || 0}</td><td>{row.early_attendance || 0}</td></tr>;
      })}</tbody></table></div>
    </>;
  }
  if (view === "view" && selectedStaff) return <>
    <Header eyebrow="STAFF ATTENDANCE" title={`${selectedStaff.first_name} ${selectedStaff.last_name}`} description="Monthly attendance details." action={<button className="button secondary" onClick={() => setSelectedStaff(null)}>Back to staff</button>} />
    <div className="workflow-filter"><Input label="Month" type="month" value={month} min={String(activeYear?.start_date || "").slice(0, 7)} max={String(activeYear?.end_date || "").slice(0, 7)} onChange={setMonth} /></div>
    <ErrorText>{detail.error}</ErrorText>
    <Table rows={detail.rows} columns={[
      { key: "attendance_date", label: "Date", render: (row) => String(row.attendance_date).slice(0, 10) },
      { key: "status", label: "Attendance" }, { key: "day_type", label: "Day Type" },
      { key: "in_time", label: "In Time" }, { key: "out_time", label: "Out Time" },
      { key: "is_late", label: "Late", render: (row) => row.is_late ? "Late Attendance" : "—" },
      { key: "is_early", label: "Early", render: (row) => row.is_early ? "Early Attendance" : "—" },
    ]} />
  </>;
  return <>
    <Header eyebrow="STAFF ATTENDANCE" title={view === "report" ? "Attendance Report" : "Attendance View"} description={view === "report" ? "Review marked-day totals for the selected academic year." : "Choose a staff member to review monthly attendance."} />
    {view === "report" && <div className="workflow-filter"><Select label="Academic Year" value={yearId} onChange={(value) => { setYearId(value); setSelectedStaff(null); }} options={years.rows.map((row) => ({ value: row.id, label: row.name }))} /></div>}
    <ErrorText>{staffCards.error || years.error}</ErrorText>
    <Cards rows={staffCards.rows} onSelect={setSelectedStaff} secondary={(row) => `${row.employee_no} · ${row.department_name || "No department"} · ${row.designation_name || "No designation"}`} />
  </>;
}

export function MyAttendancePage({ staff = false }) {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const data = useData(`attendance/my-${staff ? "staff" : "student"}?month=${month}`, "days");
  return <>
    <Header eyebrow={staff ? "STAFF PORTAL" : "STUDENT PORTAL"} title="My Attendance" description="Attendance and holidays for the selected month." />
    <div className="workflow-filter"><Input label="Month" type="month" value={month} onChange={setMonth} /></div>
    <ErrorText>{data.error}</ErrorText>
    <Table rows={data.rows} columns={[
      { key: "date", label: "Date" }, { key: "attendance", label: "Attendance" },
      ...(staff ? [{ key: "remarks", label: "Remarks" }] : [{ key: "description", label: "Holiday" }]),
    ]} />
  </>;
}

export function GradingSystemsPage() {
  const [selected, setSelected] = useState(null);
  const [systemForm, setSystemForm] = useState({ name: "" });
  const [gradeForm, setGradeForm] = useState({ name: "", from_mark: "", to_mark: "", result: "Pass" });
  const [editing, setEditing] = useState(null);
  const [editingSystemId, setEditingSystemId] = useState(null);
  const [error, setError] = useState("");
  const systems = useData("exams/grading-systems", "grading_systems");
  const grades = useData(`exams/grading-systems/${selected?.id || 0}/grades`, "grades", Boolean(selected));
  async function saveSystem(event) {
    event.preventDefault();
    setError("");
    try {
      await send(editingSystemId ? `exams/grading-systems/${editingSystemId}` : "exams/grading-systems", editingSystemId ? "PUT" : "POST", systemForm);
      setEditing(null);
      setEditingSystemId(null);
      await systems.reload();
    } catch (issue) { setError(issue.message); }
  }
  async function saveGrade(event) {
    event.preventDefault();
    setError("");
    try {
      await send(editing === "grade" && gradeForm.id
        ? `exams/grading-systems/${selected.id}/grades/${gradeForm.id}`
        : `exams/grading-systems/${selected.id}/grades`,
      editing === "grade" && gradeForm.id ? "PUT" : "POST", gradeForm);
      setGradeForm({ name: "", from_mark: "", to_mark: "", result: "Pass" });
      setEditing(null);
      await grades.reload();
    } catch (issue) { setError(issue.message); }
  }
  if (selected) return <>
    <Header eyebrow="EXAMS" title={`${selected.name} · Grades`} description="Manage grade bands and pass/fail results." action={<button className="button secondary" onClick={() => setSelected(null)}>Back to grading systems</button>} />
    <ErrorText>{error || grades.error}</ErrorText>
    {editing === "grade" && <form className="editor workflow-form" onSubmit={saveGrade}><div className="workflow-fields">
      <Input label="Grade Name" value={gradeForm.name} onChange={(value) => setGradeForm({ ...gradeForm, name: value })} required />
      <Input label="From Mark" type="number" min="0" max="100" step="0.01" value={gradeForm.from_mark} onChange={(value) => setGradeForm({ ...gradeForm, from_mark: value })} required />
      <Input label="To Mark" type="number" min="0" max="100" step="0.01" value={gradeForm.to_mark} onChange={(value) => setGradeForm({ ...gradeForm, to_mark: value })} required />
      <Select label="Status" value={gradeForm.result} onChange={(value) => setGradeForm({ ...gradeForm, result: value })} options={["Pass", "Fail"].map((value) => ({ value, label: value }))} />
    </div><div className="editor-actions"><button className="button primary">Save Grade</button><button type="button" className="button secondary" onClick={() => setEditing(null)}>Cancel</button></div></form>}
    <div className="workflow-toolbar"><button className="button primary" onClick={() => { setGradeForm({ name: "", from_mark: "", to_mark: "", result: "Pass" }); setEditing("grade"); }}>＋ Add Grade</button></div>
    <Table rows={grades.rows} columns={[
      { key: "name", label: "Grade Name" }, { key: "from_mark", label: "From Mark" },
      { key: "to_mark", label: "To Mark" }, { key: "result", label: "Status" },
      { key: "edit", label: "Edit", render: (row) => <button className="text-button" onClick={() => { setGradeForm({ ...row }); setEditing("grade"); }}>Edit</button> },
    ]} />
  </>;
  return <>
    <Header eyebrow="EXAMS" title="Grading Systems" description="Create grading bands used by grade-based exam schedules." />
    <ErrorText>{error || systems.error}</ErrorText>
    {editing === "system" && <form className="editor workflow-form" onSubmit={saveSystem}><div className="workflow-fields"><Input label="Grading System" value={systemForm.name} onChange={(value) => setSystemForm({ name: value })} required /></div><div className="editor-actions"><button className="button primary">Save</button><button type="button" className="button secondary" onClick={() => { setEditing(null); setEditingSystemId(null); }}>Cancel</button></div></form>}
    <div className="workflow-toolbar"><button className="button primary" onClick={() => { setSystemForm({ name: "" }); setEditing("system"); }}>＋ Add Grading System</button></div>
    <Table rows={systems.rows} columns={[
      { key: "name", label: "Grading System" }, { key: "grade_count", label: "Grades" },
      { key: "grades", label: "Grades Button", render: (row) => <button className="text-button" onClick={() => setSelected(row)}>Grades</button> },
      { key: "edit", label: "Edit", render: (row) => <button className="text-button" onClick={() => { setEditingSystemId(row.id); setEditing("system"); setSystemForm({ name: row.name }); }}>Edit</button> },
    ]} />
  </>;
}

function ExamSchedulePage({ exam, onBack }) {
  const [form, setForm] = useState({ subject_id: "", exam_date: "", session: "", from_time: "", to_time: "", is_grade: false, is_mark: true, grading_system_id: "", total_marks: "", pass_mark: "", sections: [] });
  const [error, setError] = useState("");
  const [published, setPublished] = useState(Boolean(exam.is_published));
  const data = useData(`exams/${exam.id}/schedules`, "schedules", Boolean(exam));
  function toggleSection(section) {
    setForm((current) => ({ ...current, sections: current.sections.includes(section) ? current.sections.filter((value) => value !== section) : [...current.sections, section] }));
  }
  async function submit(event) {
    event.preventDefault();
    setError("");
    try {
      await send(`exams/${exam.id}/schedules`, "POST", { ...form, subject_id: Number(form.subject_id), grading_system_id: form.grading_system_id ? Number(form.grading_system_id) : null, is_grade: Boolean(form.is_grade), is_mark: Boolean(form.is_mark) });
      setForm({ subject_id: "", exam_date: "", session: "", from_time: "", to_time: "", is_grade: false, is_mark: true, grading_system_id: "", total_marks: "", pass_mark: "", sections: [] });
      await data.reload();
    } catch (issue) { setError(issue.message); }
  }
  async function publish() {
    setError("");
    try { await send(`exams/${exam.id}/publish`, "POST", {}); setPublished(true); }
    catch (issue) { setError(issue.message); }
  }
  return <>
    <Header eyebrow="EXAMS" title={`${exam.name} · Schedule`} description={`${exam.class_name} · ${exam.sections.join(", ")}`} action={<button className="button secondary" onClick={onBack}>Back to exams</button>} />
    <ErrorText>{error || data.error}</ErrorText>
    <form className="editor workflow-form" onSubmit={submit}><fieldset className="workflow-fields" disabled={published}>
      <Select label="Subject" value={form.subject_id} onChange={(value) => setForm({ ...form, subject_id: value })} required options={(data.extra.subjects || []).map((row) => ({ value: row.id, label: `${row.code} · ${row.name}` }))} />
      <Input label="Date" type="date" value={form.exam_date} onChange={(value) => setForm({ ...form, exam_date: value })} required />
      <Input label="Session" value={form.session} onChange={(value) => setForm({ ...form, session: value })} required />
      <Input label="Timing From" type="time" value={form.from_time} onChange={(value) => setForm({ ...form, from_time: value })} required />
      <Input label="Timing To" type="time" value={form.to_time} onChange={(value) => setForm({ ...form, to_time: value })} required />
      <div className="workflow-checks"><span>Sections</span>{exam.sections.map((section) => <label className="check-row" key={section}><input type="checkbox" checked={form.sections.includes(section)} onChange={() => toggleSection(section)} /><span>{section}</span></label>)}</div>
      <label className="check-row"><input type="radio" checked={form.is_grade} onChange={() => setForm({ ...form, is_grade: true, is_mark: false })} /><span>Is Grade</span></label>
      <label className="check-row"><input type="radio" checked={form.is_mark} onChange={() => setForm({ ...form, is_grade: false, is_mark: true })} /><span>Is Mark</span></label>
      {form.is_grade
        ? <Select label="Grading System" value={form.grading_system_id} onChange={(value) => setForm({ ...form, grading_system_id: value })} required options={(data.extra.grading_systems || []).map((row) => ({ value: row.id, label: row.name }))} />
        : <><Input label="Total Marks" type="number" min="1" step="0.01" value={form.total_marks} onChange={(value) => setForm({ ...form, total_marks: value })} required /><Input label="Pass Mark" type="number" min="0" step="0.01" value={form.pass_mark} onChange={(value) => setForm({ ...form, pass_mark: value })} required /></>}
    </fieldset><div className="editor-actions"><button className="button primary" disabled={published}>Save Schedule</button></div></form>
    <Table rows={data.rows} columns={[
      { key: "subject_name", label: "Subject" }, { key: "sections", label: "Sections", render: (row) => row.sections.join(", ") },
      { key: "exam_date", label: "Date" }, { key: "session", label: "Session" },
      { key: "from_time", label: "From" }, { key: "to_time", label: "To" },
      { key: "grading_system", label: "Grading System" }, { key: "total_marks", label: "Total Marks" },
    ]} />
    <div className="attendance-submit"><button className="button primary" disabled={published} onClick={publish}>{published ? "Exam Published" : "Publish Exam"}</button></div>
  </>;
}

export function ExamsPage() {
  const [selectedExam, setSelectedExam] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [editingExamId, setEditingExamId] = useState(null);
  const [form, setForm] = useState({ name: "", group: "", sections: [] });
  const [error, setError] = useState("");
  const groups = useData("exams/groups", "groups");
  const exams = useData("exams", "exams");
  const selectedGroup = groups.rows.find((row) => row.id && String(row.id) === form.group) || groups.rows.find((row) => `${row.academic_year_id}-${row.semester_id}-${row.class_name}` === form.group);
  function setGroup(value) {
    setForm({ ...form, group: value, sections: [] });
  }
  function toggleSection(section) {
    setForm((current) => ({ ...current, sections: current.sections.includes(section) ? current.sections.filter((value) => value !== section) : [...current.sections, section] }));
  }
  async function submit(event) {
    event.preventDefault();
    if (!selectedGroup) { setError("Choose a class."); return; }
    try {
      await send(editingExamId ? `exams/${editingExamId}` : "exams", editingExamId ? "PUT" : "POST", {
        name: form.name, academic_year_id: Number(selectedGroup.academic_year_id), course_id: Number(selectedGroup.course_id),
        degree_id: Number(selectedGroup.degree_id), year_id: Number(selectedGroup.year_id), semester_id: Number(selectedGroup.semester_id),
        class_name: selectedGroup.class_name, sections: form.sections,
      });
      setForm({ name: "", group: "", sections: [] });
      setShowForm(false);
      setEditingExamId(null);
      await exams.reload();
    } catch (issue) { setError(issue.message); }
  }
  async function publish(id) {
    try { await send(`exams/${id}/publish`, "POST", {}); await exams.reload(); }
    catch (issue) { setError(issue.message); }
  }
  if (selectedExam) return <ExamSchedulePage exam={selectedExam} onBack={() => setSelectedExam(null)} />;
  return <>
    <Header eyebrow="EXAMS" title="Exams" description="Create exams, add their schedules, and publish the student timetable." action={<button className="button primary" onClick={() => {
      setEditingExamId(null);
      setForm({ name: "", group: "", sections: [] });
      setShowForm(!showForm);
    }}>＋ Add Exam</button>} />
    <ErrorText>{error || exams.error || groups.error}</ErrorText>
    {showForm && <form className="editor workflow-form" onSubmit={submit}><div className="workflow-fields">
      <Input label="Exam Name" value={form.name} onChange={(value) => setForm({ ...form, name: value })} required />
      <Select label="Class" value={form.group} onChange={setGroup} required options={groups.rows.map((row) => ({ value: `${row.academic_year_id}-${row.semester_id}-${row.class_name}`, label: `${row.label} · Class ${row.class_name} · ${row.academic_year}` }))} />
      {selectedGroup && <div className="workflow-checks"><span>Sections</span>{selectedGroup.sections.map((section) => <label className="check-row" key={section}><input type="checkbox" checked={form.sections.includes(section)} onChange={() => toggleSection(section)} /><span>{section}</span></label>)}</div>}
    </div><div className="editor-actions"><button className="button primary">{editingExamId ? "Save Changes" : "Save Exam"}</button><button type="button" className="button secondary" onClick={() => { setShowForm(false); setEditingExamId(null); }}>Cancel</button></div></form>}
    <Table rows={exams.rows} columns={[
      { key: "name", label: "Exam Name" }, { key: "course_name", label: "Course" }, { key: "degree_name", label: "Degree" },
      { key: "year_name", label: "Year" }, { key: "semester_name", label: "Semester" }, { key: "class_name", label: "Class" },
      { key: "sections", label: "Sections", render: (row) => row.sections.join(", ") },
      { key: "schedule", label: "Exam Schedule", render: (row) => <button className="text-button" onClick={() => setSelectedExam(row)}>Schedule</button> },
      { key: "edit", label: "Edit", render: (row) => <button className="text-button" disabled={row.is_published || row.schedule_count > 0} onClick={() => {
        setEditingExamId(row.id);
        setForm({
          name: row.name,
          group: `${row.academic_year_id}-${row.semester_id}-${row.class_name}`,
          sections: row.sections,
        });
        setShowForm(true);
      }}>Edit</button> },
      { key: "publish", label: "Publish", render: (row) => <button className="text-button" disabled={row.is_published} onClick={() => publish(row.id)}>{row.is_published ? "Published" : "Publish"}</button> },
    ]} />
  </>;
}

function MarksEntry({ exam, section, schedule, onBack }) {
  const path = `exams/${exam.id}/marks?section=${encodeURIComponent(section)}&schedule_id=${schedule.id}`;
  const data = useData(path, "students");
  const [marks, setMarks] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setMarks(Object.fromEntries(data.rows.map((row) => [row.id, { score: row.score ?? "", grade_id: row.grade_id ?? "", remarks: row.remarks || "" }])));
  }, [data.rows]);
  function update(studentId, key, value) {
    setMarks((current) => ({ ...current, [studentId]: { ...current[studentId], [key]: value } }));
  }
  async function save() {
    setBusy(true);
    setError("");
    try {
      await send(path, "POST", { marks: data.rows.map((row) => ({ student_id: row.id, ...(marks[row.id] || {}) })) });
      setError("Marks saved.");
      await data.reload();
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }
  return <>
    <Header eyebrow="MARK SHEET" title={`${exam.name} · ${schedule.subject_name}`} description={`${exam.class_name} · Section ${section}`} action={<button className="button secondary" onClick={onBack}>Back</button>} />
    <ErrorText>{error || data.error}</ErrorText>
    <div className="panel table-wrap"><table><thead><tr><th>Student ID</th><th>Name</th><th>{schedule.is_grade ? "Grade" : "Marks"}</th><th>Remarks</th></tr></thead><tbody>{data.rows.map((row) => <tr key={row.id}>
      <td>{row.student_no}</td><td>{row.name}</td><td>{schedule.is_grade
        ? <div className="grade-toggle">{(data.extra.grades || []).map((grade) => <button type="button" key={grade.id} className={String(marks[row.id]?.grade_id) === String(grade.id) ? "selected" : ""} onClick={() => update(row.id, "grade_id", grade.id)}>{grade.name}<small>{grade.result}</small></button>)}</div>
        : <input type="number" min="0" max={schedule.total_marks} step="0.01" value={marks[row.id]?.score ?? ""} onChange={(event) => update(row.id, "score", event.target.value)} />}</td>
      <td><input value={marks[row.id]?.remarks || ""} onChange={(event) => update(row.id, "remarks", event.target.value)} /></td>
    </tr>)}</tbody></table></div>
    <div className="attendance-submit"><button className="button primary" disabled={busy || !data.rows.length} onClick={save}>{busy ? "Saving…" : "Save Marks"}</button></div>
  </>;
}

export function MarkSheetsPage() {
  const [active, setActive] = useState(null);
  const [schedule, setSchedule] = useState(null);
  const [error, setError] = useState("");
  const data = useData("exams/mark-sheets", "mark_sheets");
  const schedules = useData(`exams/${active?.exam_id || 0}/schedules`, "schedules", Boolean(active));
  async function publish(row) {
    setError("");
    try { await send(`exams/${row.exam_id}/marks/publish`, "POST", { section: row.section }); await data.reload(); }
    catch (issue) { setError(issue.message); }
  }
  if (schedule && active) return <MarksEntry exam={{ id: active.exam_id, name: active.exam_name, class_name: active.class_name }} section={active.section} schedule={schedule} onBack={() => setSchedule(null)} />;
  if (active) return <>
    <Header eyebrow="MARK SHEET" title={`${active.exam_name} · ${active.section}`} description={`${active.course_name} · ${active.degree_name} · ${active.year_name} · ${active.semester_name}`} action={<button className="button secondary" onClick={() => setActive(null)}>Back to exams</button>} />
    <ErrorText>{schedules.error}</ErrorText>
    <Table rows={schedules.rows.filter((row) => row.sections.includes(active.section))} columns={[
      { key: "subject_name", label: "Subject" }, { key: "exam_date", label: "Date" },
      { key: "session", label: "Session" }, { key: "from_time", label: "From" },
      { key: "to_time", label: "To" }, { key: "entry", label: "Add Marks", render: (row) => <button className="text-button" onClick={() => setSchedule(row)}>Add Marks</button> },
    ]} />;
  </>;
  return <>
    <Header eyebrow="EXAMS" title="Mark Sheet" description="Open an exam section to enter marks and publish results." />
    <ErrorText>{error || data.error}</ErrorText>
    <div className="workflow-card-grid">{data.rows.map((row) => <article className="workflow-card mark-sheet-card" key={`${row.exam_id}-${row.section}`}>
      <strong>{row.exam_name}</strong><span>{row.course_name} · {row.degree_name} · {row.year_name} · {row.semester_name}</span>
      <small>Class {row.class_name} · Section {row.section} · {row.schedule_count} subjects</small>
      <div className="workflow-card-actions"><button className="button secondary" onClick={() => setActive(row)}>Add Marks</button><button className="button primary" disabled={row.marks_published} onClick={() => publish(row)}>{row.marks_published ? "Published" : "Publish Marks"}</button></div>
    </article>)}</div>
  </>;
}

export function StudentExamsPage() {
  const data = useData("exams/my-exams", "exams");
  return <>
    <Header eyebrow="STUDENT PORTAL" title="My Exams" description="Published examination schedule for the selected student." />
    <ErrorText>{data.error}</ErrorText>
    <Table rows={data.rows} columns={[
      { key: "exam_name", label: "Exam Name" }, { key: "subject_name", label: "Subject" },
      { key: "exam_date", label: "Date" }, { key: "session", label: "Session" },
      { key: "from_time", label: "Time From" }, { key: "to_time", label: "Time To" },
    ]} />
  </>;
}

export function StudentMarksheetPage() {
  const [examId, setExamId] = useState("");
  const data = useData(`exams/my-marksheet${examId ? `?exam_id=${examId}` : ""}`, "results");
  const exams = data.extra.exams || [];
  return <>
    <Header eyebrow="STUDENT PORTAL" title="My Marksheet" description="Published results for the selected student." />
    <div className="workflow-filter"><Select label="Exam" value={examId} onChange={setExamId} options={exams.map((row) => ({ value: row.id, label: row.name }))} placeholder="Select an exam" /></div>
    <ErrorText>{data.error}</ErrorText>
    <Table rows={data.rows} columns={[
      { key: "subject_name", label: "Subject" }, { key: "scored", label: "Mark Scored" },
      { key: "max_mark", label: "Max Mark" }, { key: "result", label: "Pass / Fail" },
      { key: "remarks", label: "Remarks" },
    ]} />
    {examId && <section className="metric-grid"><article className="metric-card"><span>TOTAL</span><strong>{data.extra.total ?? 0}</strong></article><article className="metric-card"><span>MAX MARK</span><strong>{data.extra.max ?? 0}</strong></article><article className="metric-card"><span>PERCENTAGE</span><strong>{data.extra.percentage === null || data.extra.percentage === undefined ? "—" : `${Number(data.extra.percentage).toFixed(2)}%`}</strong></article></section>}
  </>;
}
