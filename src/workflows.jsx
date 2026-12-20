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

function PageControls({ page, count, onChange }) {
  const pages = Math.ceil(count / 25);
  if (pages <= 1) return null;
  return <div className="workflow-toolbar">
    <span className="muted">Page {page} of {pages} · {count} records</span>
    <div className="editor-actions">
      <button className="button secondary" disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</button>
      <button className="button secondary" disabled={page >= pages} onClick={() => onChange(page + 1)}>Next</button>
    </div>
  </div>;
}

function downloadCsv(fileName, rows, columns) {
  const escape = (value) => {
    let text = String(value ?? "");
    if (/^[\t\r=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  const content = [
    columns.map((column) => escape(column.label)).join(","),
    ...rows.map((row) => columns.map((column) => escape(column.value(row))).join(",")),
  ].join("\r\n");
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function Cards({
  rows,
  onSelect,
  secondary = (row) => row.class_name ? `Class ${row.class_name} · Section ${row.section}` : "",
  emptyTitle = "No records to show",
  emptyText = "There are no records available for the selected filters.",
}) {
  if (!rows.length) return <section className="panel"><div className="empty-state"><strong>{emptyTitle}</strong><p>{emptyText}</p></div></section>;
  return <section className="workflow-card-grid">{rows.map((row) => <button className="workflow-card" key={row.id || `${row.academic_year_id}-${row.semester_id}-${row.class_name}-${row.section}`} onClick={() => onSelect(row)}>
    {row.employee_no && (row.image_data_url
      ? <img className="workflow-card-avatar" src={row.image_data_url} alt="" />
      : <span className="workflow-card-avatar">{(row.first_name || row.staff_name || "?").slice(0, 1).toUpperCase()}</span>)}
    <strong>{row.label || row.name || row.staff_name || [row.first_name, row.last_name].filter(Boolean).join(" ")}</strong>
    <span>{secondary(row)}</span>
    {row.student_count !== undefined && <small>{row.student_count} students</small>}
    {row.employee_no && <small>{row.employee_no} · {row.department_name || "No department"}</small>}
  </button>)}</section>;
}

function ToggleStatus({ value, onChange }) {
  return <div className="attendance-toggle">{["Present", "Absent", "OD"].map((status) => <button type="button" key={status} className={value === status ? `selected ${status.toLowerCase()}` : ""} onClick={() => onChange(status)}>{status}</button>)}</div>;
}

function selectedGroupQuery(group) {
  const params = new URLSearchParams({
    academic_year_id: group.academic_year_id,
    semester_id: group.semester_id,
  });
  if (group.class_name && group.section) {
    params.set("class_name", group.class_name);
    params.set("section", group.section);
  }
  return params.toString();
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

function daysInMonth(value) {
  const [year, month] = value.split("-").map(Number);
  return Array.from({ length: new Date(Date.UTC(year, month, 0)).getUTCDate() }, (_, index) => `${value}-${String(index + 1).padStart(2, "0")}`);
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
  useEffect(() => {
    if (!form.academic_year_id && years.rows.length) {
      const current = years.rows.find((row) => row.is_current) || years.rows.find((row) => row.is_active) || years.rows[0];
      setForm((value) => ({ ...value, academic_year_id: String(current.id) }));
    }
  }, [form.academic_year_id, years.rows]);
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
      setForm((current) => ({ ...current, staff_id: "", course_id: "", degree_id: "", year_id: "", semester_id: "", subject_id: "", class_name: "", section: "" }));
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
        <Select label="Academic Year" value={form.academic_year_id} onChange={(value) => update("academic_year_id", value)} required options={years.rows.map((row) => ({ value: row.id, label: `${row.name}${row.is_current ? " (Current)" : ""}` }))} />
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
    const activeYear = years.rows.find((row) => row.is_current) || years.rows.find((row) => row.is_active) || years.rows[0];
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
      <Select label="Academic Year" value={academicYearId} onChange={(value) => { setAcademicYearId(value); setEditing(null); setError(""); }} required options={years.rows.map((row) => ({ value: row.id, label: `${row.name}${row.is_current ? " (Current)" : ""}` }))} />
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

export function StudentAttendancePage({ view = "entry", staff = false }) {
  const [selected, setSelected] = useState(null);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [academicYearId, setAcademicYearId] = useState("");
  const [attendance, setAttendance] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const years = useData("academic/academic-years?options=1", "academic-years");
  useEffect(() => {
    if (!academicYearId && years.rows.length) {
      const current = years.rows.find((row) => row.is_current) || years.rows.find((row) => row.is_active) || years.rows[0];
      setAcademicYearId(String(current.id));
    }
  }, [academicYearId, years.rows]);
  const groupPath = staff ? "attendance/staff-student-groups" : "attendance/student-groups";
  const entryPath = staff ? "attendance/staff-student-entry" : "attendance/student-entry";
  const groups = useData(`${groupPath}?view=${view}&academic_year_id=${academicYearId}`, "groups", Boolean(academicYearId));
  const query = selected ? selectedGroupQuery(selected) : "";
  const entry = useData(`${entryPath}?${query}&date=${date}`, "students", view === "entry" && Boolean(selected));
  const detail = useData(`attendance/student-records?${query}&month=${month}`, "records", view === "view" && Boolean(selected));
  const report = useData(`attendance/student-report?${query}`, "rows", view === "report" && Boolean(selected));
  useEffect(() => {
    if (!selected) return;
    const start = String(selected.start_date).slice(0, 10);
    const end = String(selected.end_date).slice(0, 10);
    if (date < start || date > end) setDate(start);
    const minMonth = start.slice(0, 7);
    const maxMonth = end.slice(0, 7);
    if (month < minMonth || month > maxMonth) setMonth(minMonth);
  }, [selected?.academic_year_id, selected?.semester_id, selected?.start_date, selected?.end_date]);
  useEffect(() => {
    if (view === "entry" && selected) setAttendance(Object.fromEntries(entry.rows.map((row) => [row.id, row.attendance_status || "Present"])));
  }, [entry.rows, selected, view]);
  function updateStatus(studentId, status) { setAttendance((current) => ({ ...current, [studentId]: status })); }
  async function save() {
    setBusy(true);
    setError("");
    try {
      await send(`${entryPath}?${query}&date=${date}`, "POST", {
        attendance: entry.rows.map((row) => ({ student_id: row.id, status: attendance[row.id] || "Present" })),
      });
      setError("Attendance saved.");
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }
  const title = staff ? "Student Attendance" : view === "entry" ? "Student Attendance Entry" : view === "report" ? "Student Attendance Report" : "Student Attendance View";
  const groupsError = groups.error;
  if (selected) {
    if (view === "entry") return <>
      <Header eyebrow="STUDENT ATTENDANCE" title={selected.label} description="Attendance for all active students in this semester." action={<button className="button secondary" onClick={() => setSelected(null)}>Back to semesters</button>} />
      <div className="workflow-filter"><Input label="Attendance date" type="date" value={date} onChange={setDate} min={String(selected.start_date).slice(0, 10)} max={String(selected.end_date).slice(0, 10)} /></div>
      <ErrorText>{error || entry.error || years.error}</ErrorText>
      <div className="panel attendance-list">{entry.rows.map((student) => <article className="attendance-row" key={student.id}>
        <div className="attendance-person">{student.image_data_url ? <img src={student.image_data_url} alt="" /> : <span className="student-card-avatar">{(student.first_name || student.name).slice(0, 1)}</span>}<div><strong>{student.name}</strong><small>Student ID: {student.student_no}</small></div></div>
        <ToggleStatus value={attendance[student.id] || "Present"} onChange={(status) => updateStatus(student.id, status)} />
      </article>)}</div>
      <div className="attendance-submit"><button className="button primary" disabled={busy || !entry.rows.length} onClick={save}>{busy ? "Saving…" : "Submit Attendance"}</button></div>
    </>;
    if (view === "view") return <>
      <Header eyebrow="STUDENT ATTENDANCE" title={selected.label} description={`Monthly attendance · Academic year ${selected.academic_year}`} action={<button className="button secondary" onClick={() => setSelected(null)}>Back to semesters</button>} />
      <div className="workflow-filter"><Input label="Month" type="month" value={month} min={String(selected.start_date).slice(0, 7)} max={String(selected.end_date).slice(0, 7)} onChange={setMonth} /></div>
      <ErrorText>{detail.error}</ErrorText>
      {(() => {
        const byStudent = new Map();
        for (const record of detail.rows) {
          const student = byStudent.get(record.student_id) || { ...record, present: 0, absent: 0, od: 0 };
          if (record.status) student[record.status.toLowerCase()] += 1;
          byStudent.set(record.student_id, student);
        }
        return <Table rows={[...byStudent.values()]} empty="No attendance has been marked for this month." columns={[
          { key: "student_no", label: "Student ID" }, { key: "name", label: "Student" },
          { key: "total_days", label: "Total Days", render: (row) => row.present + row.absent + row.od },
          { key: "present", label: "Present" }, { key: "absent", label: "Absent" }, { key: "od", label: "OD" },
          { key: "percentage", label: "Attendance %", render: (row) => `${(((row.present + row.od) / (row.present + row.absent + row.od)) * 100 || 0).toFixed(1)}%` },
        ]} />;
      })()}
    </>;
    const months = monthsBetween(selected.start_date, selected.end_date);
    const rowsByStudent = new Map();
    for (const row of report.rows) {
      const current = rowsByStudent.get(row.student_id) || { ...row, months: {} };
      current.months[row.month] = row;
      rowsByStudent.set(row.student_id, current);
    }
    return <>
      <Header eyebrow="STUDENT ATTENDANCE" title={selected.label} description={`Annual monthly summary · Academic year ${selected.academic_year}`} action={<button className="button secondary" onClick={() => setSelected(null)}>Back to semesters</button>} />
      <ErrorText>{report.error}</ErrorText>
      <div className="table-wrap panel attendance-report"><table><thead><tr><th>Student ID</th><th>Student</th>{months.map((value) => <th key={value}>{monthLabel(value)}</th>)}<th>Total Days</th><th>Present</th><th>Absent</th><th>OD</th><th>Percentage</th></tr></thead><tbody>
        {[...rowsByStudent.values()].map((row) => {
          const total = months.reduce((sum, value) => {
            const item = row.months[value];
            return { days: sum.days + Number(item?.total_days || 0), present: sum.present + Number(item?.present || 0), absent: sum.absent + Number(item?.absent || 0), od: sum.od + Number(item?.od || 0) };
          }, { days: 0, present: 0, absent: 0, od: 0 });
          return <tr key={row.student_id}><td>{row.student_no}</td><td>{row.name}</td>{months.map((value) => {
          const item = row.months[value];
          return <td key={value}>{item ? `Days ${item.total_days} · P ${item.present} · A ${item.absent} · OD ${item.od}` : "Days 0 · P 0 · A 0 · OD 0"}</td>;
          })}<td>{total.days}</td><td>{total.present}</td><td>{total.absent}</td><td>{total.od}</td><td>{total.days ? `${(((total.present + total.od) / total.days) * 100).toFixed(1)}%` : "0.0%"}</td></tr>;
        })}
      </tbody></table></div>
    </>;
  }
  return <>
    <Header eyebrow="ATTENDANCE" title={title} description={view === "entry" ? "Choose a semester to mark daily attendance." : view === "report" ? "Review monthly totals for the selected academic year." : "Choose a semester to review attendance for a month."} />
    <div className="workflow-filter"><Select label="Academic Year" value={academicYearId} onChange={(value) => { setSelected(null); setAcademicYearId(value); }} options={years.rows.map((row) => ({ value: row.id, label: `${row.name}${row.is_current ? " (Current)" : ""}` }))} /></div>
    <ErrorText>{groupsError || years.error}</ErrorText>
    <Cards
      rows={groups.rows}
      onSelect={setSelected}
      secondary={(row) => `${row.student_count} students`}
      emptyTitle="No semesters to show"
      emptyText="Assign active students to an academic year and semester to enable attendance."
    />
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
  const defaultYear = years.rows.find((row) => row.is_current) || years.rows.find((row) => row.is_active) || years.rows[0];
  useEffect(() => {
    if (view !== "entry" && !yearId && defaultYear) setYearId(String(defaultYear.id));
  }, [view, yearId, defaultYear?.id]);
  const activeYear = years.rows.find((row) => String(row.id) === yearId) || defaultYear;
  useEffect(() => {
    if (!activeYear) return;
    const minMonth = String(activeYear.start_date).slice(0, 7);
    const maxMonth = String(activeYear.end_date).slice(0, 7);
    if (month < minMonth || month > maxMonth) setMonth(minMonth);
  }, [activeYear?.id, activeYear?.start_date, activeYear?.end_date, month]);
  const detail = useData(
    `attendance/staff-records?month=${month}&academic_year_id=${activeYear?.id || ""}`,
    "records",
    view === "view" && Boolean(activeYear),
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
    const annual = months.reduce((sum, monthValue) => {
      const row = map.get(monthValue) || {};
      for (const field of ["total_days", "present", "absent", "od", "full_days", "half_days", "late_attendance", "early_attendance"]) {
        sum[field] += Number(row[field] || 0);
      }
      return sum;
    }, { total_days: 0, present: 0, absent: 0, od: 0, full_days: 0, half_days: 0, late_attendance: 0, early_attendance: 0 });
    return <>
      <Header eyebrow="STAFF ATTENDANCE" title={`${selectedStaff.first_name} ${selectedStaff.last_name}`} description={`Attendance report · Academic year ${years.rows.find((row) => Number(row.id) === Number(yearId))?.name || ""}`} action={<button className="button secondary" onClick={() => setSelectedStaff(null)}>Back to staff</button>} />
      <ErrorText>{report.error}</ErrorText>
      <div className="table-wrap panel attendance-report"><table><thead><tr><th>Month</th><th>Total Days</th><th>Present</th><th>Absent</th><th>OD</th><th>Percentage</th><th>Full Day</th><th>Half Day</th><th>Late Attendance</th><th>Early Attendance</th></tr></thead><tbody>{months.map((monthValue) => {
        const row = map.get(monthValue) || {};
        const total = Number(row.total_days || 0);
        return <tr key={monthValue}><td>{monthLabel(monthValue)}</td><td>{total}</td><td>{row.present || 0}</td><td>{row.absent || 0}</td><td>{row.od || 0}</td><td>{total ? `${(((Number(row.present || 0) + Number(row.od || 0)) / total) * 100).toFixed(1)}%` : "0.0%"}</td><td>{row.full_days || 0}</td><td>{row.half_days || 0}</td><td>{row.late_attendance || 0}</td><td>{row.early_attendance || 0}</td></tr>;
      })}<tr><th>Academic Year Total</th><th>{annual.total_days}</th><th>{annual.present}</th><th>{annual.absent}</th><th>{annual.od}</th><th>{annual.total_days ? `${(((annual.present + annual.od) / annual.total_days) * 100).toFixed(1)}%` : "0.0%"}</th><th>{annual.full_days}</th><th>{annual.half_days}</th><th>{annual.late_attendance}</th><th>{annual.early_attendance}</th></tr></tbody></table></div>
    </>;
  }
  if (view === "view") {
    const days = daysInMonth(month);
    const recordsByStaff = new Map();
    for (const record of detail.rows) {
      if (!record.attendance_date) continue;
      const key = Number(record.id);
      const existing = recordsByStaff.get(key) || { ...record, days: {}, present: 0, absent: 0, od: 0 };
      existing.days[String(record.attendance_date).slice(0, 10)] = record.status;
      if (record.status) existing[record.status.toLowerCase()] += 1;
      recordsByStaff.set(key, existing);
    }
    const rows = staffCards.rows.map((staffMember) => {
      const attendanceRow = recordsByStaff.get(Number(staffMember.id)) || { days: {}, present: 0, absent: 0, od: 0 };
      return { ...staffMember, ...attendanceRow };
    });
    return <>
      <Header eyebrow="STAFF ATTENDANCE" title="Attendance View" description="Daily attendance status and monthly totals for all active staff." />
      <div className="workflow-filter"><Select label="Academic Year" value={String(activeYear?.id || "")} onChange={(value) => { const selectedYear = years.rows.find((row) => String(row.id) === value); if (selectedYear) setMonth(String(selectedYear.start_date).slice(0, 7)); setYearId(value); }} options={years.rows.map((row) => ({ value: row.id, label: `${row.name}${row.is_current ? " (Current)" : ""}` }))} /><Input label="Month" type="month" value={month} min={String(activeYear?.start_date || "").slice(0, 7)} max={String(activeYear?.end_date || "").slice(0, 7)} onChange={setMonth} /></div>
      <ErrorText>{detail.error || staffCards.error || years.error}</ErrorText>
      <div className="table-wrap panel attendance-report"><table><thead><tr><th>Staff ID</th><th>Staff Name</th>{days.map((day) => <th key={day}>{Number(day.slice(-2))}</th>)}<th>Total</th><th>Present</th><th>Absent</th><th>OD</th></tr></thead><tbody>
        {rows.map((row) => <tr key={row.id}><td>{row.employee_no}</td><td>{row.first_name} {row.last_name}</td>{days.map((day) => <td key={day}>{row.days[day] || "—"}</td>)}<td>{row.present + row.absent + row.od}</td><td>{row.present}</td><td>{row.absent}</td><td>{row.od}</td></tr>)}
      </tbody></table></div>
    </>;
  }
  return <>
    <Header eyebrow="STAFF ATTENDANCE" title="Attendance Report" description="Review monthly totals and yearly attendance percentage for the selected academic year." />
    {view === "report" && <div className="workflow-filter"><Select label="Academic Year" value={yearId} onChange={(value) => { setYearId(value); setSelectedStaff(null); }} options={years.rows.map((row) => ({ value: row.id, label: `${row.name}${row.is_current ? " (Current)" : ""}` }))} /></div>}
    <ErrorText>{staffCards.error || years.error}</ErrorText>
    <Cards
      rows={staffCards.rows}
      onSelect={setSelectedStaff}
      secondary={(row) => `${row.employee_no} · ${row.department_name || "No department"} · ${row.designation_name || "No designation"}`}
      emptyTitle="No active staff to show"
      emptyText="Add or activate staff profiles to view attendance reports."
    />
  </>;
}

export function MyAttendancePage({ staff = false }) {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const data = useData(`attendance/my-${staff ? "staff" : "student"}?month=${month}`, "days");
  const daysByDate = new Map(data.rows.map((row) => [row.date, row]));
  const [year, monthNumber] = month.split("-").map(Number);
  const offset = new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay();
  const dayCount = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const calendarDays = [...Array(offset).fill(null), ...Array.from({ length: dayCount }, (_, index) => {
    const date = `${month}-${String(index + 1).padStart(2, "0")}`;
    return { day: index + 1, ...(daysByDate.get(date) || { date, attendance: "-" }) };
  })];
  return <>
    <Header eyebrow={staff ? "STAFF PORTAL" : "STUDENT PORTAL"} title="My Attendance" description="Attendance and holidays for the selected month." />
    <div className="workflow-filter"><Input label="Month" type="month" value={month} onChange={setMonth} /></div>
    <ErrorText>{data.error}</ErrorText>
    <section className="panel attendance-calendar">
      {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <strong className="calendar-weekday" key={day}>{day}</strong>)}
      {calendarDays.map((item, index) => item ? <article className={`calendar-day ${item.attendance.toLowerCase().replaceAll(" ", "-")}`} key={item.date}>
        <strong>{item.day}</strong><span>{item.attendance}</span>
        {(item.remarks || item.description) && <small>{item.remarks || item.description}</small>}
      </article> : <div className="calendar-day empty" key={`empty-${index}`} />)}
    </section>
  </>;
}

export function GradingSystemsPage() {
  const [selected, setSelected] = useState(null);
  const [systemForm, setSystemForm] = useState({ name: "" });
  const [gradeForm, setGradeForm] = useState({ name: "", from_mark: "", to_mark: "", grade_point: "", description: "", result: "Pass" });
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
      setGradeForm({ name: "", from_mark: "", to_mark: "", grade_point: "", description: "", result: "Pass" });
      setEditing(null);
      await grades.reload();
    } catch (issue) { setError(issue.message); }
  }
  if (selected) return <>
    <Header eyebrow="EXAMS" title={`${selected.name} · Grades`} description="Configure non-overlapping grade ranges, grade points, and descriptions." action={<button className="button secondary" onClick={() => setSelected(null)}>Back to grading systems</button>} />
    <ErrorText>{error || grades.error}</ErrorText>
    {editing === "grade" && <form className="editor workflow-form" onSubmit={saveGrade}><div className="workflow-fields">
      <Input label="Grade Name" value={gradeForm.name} onChange={(value) => setGradeForm({ ...gradeForm, name: value })} required />
      <Input label="From Mark" type="number" min="0" max="100" step="0.01" value={gradeForm.from_mark} onChange={(value) => setGradeForm({ ...gradeForm, from_mark: value })} required />
      <Input label="To Mark" type="number" min="0" max="100" step="0.01" value={gradeForm.to_mark} onChange={(value) => setGradeForm({ ...gradeForm, to_mark: value })} required />
      <Input label="Grade Point (0–10)" type="number" min="0" max="10" step="0.01" value={gradeForm.grade_point} onChange={(value) => setGradeForm({ ...gradeForm, grade_point: value })} required />
      <Input label="Description" value={gradeForm.description} onChange={(value) => setGradeForm({ ...gradeForm, description: value })} />
      <Select label="Status" value={gradeForm.result} onChange={(value) => setGradeForm({ ...gradeForm, result: value })} options={["Pass", "Fail"].map((value) => ({ value, label: value }))} />
    </div><div className="editor-actions"><button className="button primary">Save Grade</button><button type="button" className="button secondary" onClick={() => setEditing(null)}>Cancel</button></div></form>}
    <div className="workflow-toolbar"><button className="button primary" onClick={() => { setGradeForm({ name: "", from_mark: "", to_mark: "", grade_point: "", description: "", result: "Pass" }); setEditing("grade"); }}>＋ Add Grade</button></div>
    <Table rows={grades.rows} columns={[
      { key: "name", label: "Grade Name" }, { key: "from_mark", label: "From Mark" },
      { key: "to_mark", label: "To Mark" }, { key: "grade_point", label: "Grade Point" },
      { key: "description", label: "Description" }, { key: "result", label: "Status" },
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
  const emptyForm = { subject_id: "", exam_date: "", session: "", from_time: "", to_time: "", is_grade: false, is_mark: true, grading_system_id: "", total_marks: "", pass_mark: "", sections: [] };
  const [form, setForm] = useState(emptyForm);
  const [editingScheduleId, setEditingScheduleId] = useState(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [academicYearFilter, setAcademicYearFilter] = useState("");
  const [startDateFilter, setStartDateFilter] = useState("");
  const [endDateFilter, setEndDateFilter] = useState("");
  const [page, setPage] = useState(1);
  const [published, setPublished] = useState(Boolean(exam.is_published));
  const data = useData(`exams/${exam.id}/schedules`, "schedules", Boolean(exam));
  const filteredSchedules = data.rows.filter((row) => [row.subject_name, row.session, row.exam_date]
    .some((value) => String(value || "").toLowerCase().includes(search.toLowerCase())));
  function toggleSection(section) {
    setForm((current) => ({ ...current, sections: current.sections.includes(section) ? current.sections.filter((value) => value !== section) : [...current.sections, section] }));
  }
  async function submit(event) {
    event.preventDefault();
    setError("");
    try {
      await send(`exams/${exam.id}/schedules${editingScheduleId ? `/${editingScheduleId}` : ""}`, editingScheduleId ? "PUT" : "POST", {
        ...form, subject_id: Number(form.subject_id),
        grading_system_id: form.grading_system_id ? Number(form.grading_system_id) : null,
        is_grade: Boolean(form.is_grade), is_mark: Boolean(form.is_mark),
      });
      setForm(emptyForm);
      setEditingScheduleId(null);
      await data.reload();
    } catch (issue) { setError(issue.message); }
  }
  function editSchedule(row) {
    setEditingScheduleId(row.id);
    setForm({
      subject_id: String(row.subject_id), exam_date: String(row.exam_date).slice(0, 10), session: row.session,
      from_time: row.from_time, to_time: row.to_time, is_grade: Boolean(row.is_grade), is_mark: Boolean(row.is_mark),
      grading_system_id: row.grading_system_id ? String(row.grading_system_id) : "",
      total_marks: row.total_marks ?? "", pass_mark: row.pass_mark ?? "", sections: row.sections,
    });
  }
  async function deleteSchedule(row) {
    setError("");
    try {
      await send(`exams/${exam.id}/schedules/${row.id}`, "DELETE");
      if (editingScheduleId === row.id) { setEditingScheduleId(null); setForm(emptyForm); }
      await data.reload();
    } catch (issue) { setError(issue.message); }
  }
  async function publish() {
    setError("");
    try { await send(`exams/${exam.id}/publish`, "POST", {}); setPublished(true); }
    catch (issue) { setError(issue.message); }
  }
  return <>
    <Header eyebrow="EXAMS" title={`${exam.name} · Schedule`} description={`${exam.course_name} · ${exam.degree_name} · ${exam.year_name} · ${exam.semester_name} · Class ${exam.class_name} · ${exam.sections.join(", ")}`} action={<button className="button secondary" onClick={onBack}>Back to exams</button>} />
    <ErrorText>{error || data.error}</ErrorText>
    {!published && <form className="editor workflow-form" onSubmit={submit}><fieldset className="workflow-fields">
      <Select label="Subject" value={form.subject_id} onChange={(value) => setForm({ ...form, subject_id: value })} required options={(data.extra.subjects || []).map((row) => ({ value: row.id, label: `${row.code} · ${row.name}` }))} />
      <Input label="Date" type="date" min={exam.start_date ? String(exam.start_date).slice(0, 10) : undefined} max={exam.end_date ? String(exam.end_date).slice(0, 10) : undefined} value={form.exam_date} onChange={(value) => setForm({ ...form, exam_date: value })} required />
      <Input label="Session" value={form.session} onChange={(value) => setForm({ ...form, session: value })} required />
      <Input label="Timing From" type="time" value={form.from_time} onChange={(value) => setForm({ ...form, from_time: value })} required />
      <Input label="Timing To" type="time" value={form.to_time} onChange={(value) => setForm({ ...form, to_time: value })} required />
      <div className="workflow-checks"><span>Sections</span>{exam.sections.map((section) => <label className="check-row" key={section}><input type="checkbox" checked={form.sections.includes(section)} onChange={() => toggleSection(section)} /><span>{section}</span></label>)}</div>
      <label className="check-row"><input type="radio" checked={form.is_grade} onChange={() => setForm({ ...form, is_grade: true, is_mark: false })} /><span>Is Grade</span></label>
      <label className="check-row"><input type="radio" checked={form.is_mark} onChange={() => setForm({ ...form, is_grade: false, is_mark: true })} /><span>Is Mark</span></label>
      {form.is_grade
        ? <Select label="Grading System" value={form.grading_system_id} onChange={(value) => setForm({ ...form, grading_system_id: value })} required options={(data.extra.grading_systems || []).map((row) => ({ value: row.id, label: row.name }))} />
        : <><Input label="Total Marks" type="number" min="1" step="0.01" value={form.total_marks} onChange={(value) => setForm({ ...form, total_marks: value })} required /><Input label="Pass Mark" type="number" min="0" step="0.01" value={form.pass_mark} onChange={(value) => setForm({ ...form, pass_mark: value })} required /></>}
    </fieldset><div className="editor-actions"><button className="button primary">{editingScheduleId ? "Save Schedule Changes" : "Add Schedule"}</button>{editingScheduleId && <button type="button" className="button secondary" onClick={() => { setEditingScheduleId(null); setForm(emptyForm); }}>Cancel</button>}</div></form>}
    <div className="workflow-filter"><Input label="Search Schedules" value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Subject, date, or session" /></div>
    <Table rows={filteredSchedules.slice((page - 1) * 25, page * 25)} columns={[
      { key: "subject_name", label: "Subject" }, { key: "sections", label: "Sections", render: (row) => row.sections.join(", ") },
      { key: "exam_date", label: "Date" }, { key: "session", label: "Session" },
      { key: "from_time", label: "From" }, { key: "to_time", label: "To" },
      { key: "grading_system", label: "Grading System" }, { key: "total_marks", label: "Total Marks" },
      ...(!published ? [{ key: "manage", label: "Manage", render: (row) => <><button className="text-button" onClick={() => editSchedule(row)}>Edit</button><button className="text-button" onClick={() => deleteSchedule(row)}>Delete</button></> }] : []),
    ]} />
    <PageControls page={page} count={filteredSchedules.length} onChange={setPage} />
    <div className="attendance-submit"><button className="button primary" disabled={published} onClick={publish}>{published ? "Exam Published" : "Publish Exam"}</button></div>
  </>;
}

export function ExamsPage() {
  const [selectedExam, setSelectedExam] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [editingExamId, setEditingExamId] = useState(null);
  const [form, setForm] = useState({ name: "", exam_type: "End-Semester", start_date: "", end_date: "", academic_year_id: "", course_id: "", degree_id: "", year_id: "", semester_id: "", class_name: "", sections: [] });
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [academicYearFilter, setAcademicYearFilter] = useState("");
  const [startDateFilter, setStartDateFilter] = useState("");
  const [endDateFilter, setEndDateFilter] = useState("");
  const [page, setPage] = useState(1);
  const groups = useData("exams/groups", "groups");
  const exams = useData("exams", "exams");
  const academicYears = [...new Map(groups.rows.map((row) => [String(row.academic_year_id), { value: String(row.academic_year_id), label: row.academic_year }])).values()];
  const courses = [...new Map(groups.rows.filter((row) => !form.academic_year_id || String(row.academic_year_id) === form.academic_year_id).map((row) => [String(row.course_id), { value: String(row.course_id), label: row.course_name }])).values()];
  const degrees = [...new Map(groups.rows.filter((row) => (!form.academic_year_id || String(row.academic_year_id) === form.academic_year_id) && (!form.course_id || String(row.course_id) === form.course_id)).map((row) => [String(row.degree_id), { value: String(row.degree_id), label: row.degree_name }])).values()];
  const years = [...new Map(groups.rows.filter((row) => (!form.academic_year_id || String(row.academic_year_id) === form.academic_year_id) && (!form.course_id || String(row.course_id) === form.course_id) && (!form.degree_id || String(row.degree_id) === form.degree_id)).map((row) => [String(row.year_id), { value: String(row.year_id), label: row.year_name }])).values()];
  const semesters = [...new Map(groups.rows.filter((row) => (!form.academic_year_id || String(row.academic_year_id) === form.academic_year_id) && (!form.course_id || String(row.course_id) === form.course_id) && (!form.degree_id || String(row.degree_id) === form.degree_id) && (!form.year_id || String(row.year_id) === form.year_id)).map((row) => [String(row.semester_id), { value: String(row.semester_id), label: row.semester_name }])).values()];
  const classRows = groups.rows.filter((row) => (!form.academic_year_id || String(row.academic_year_id) === form.academic_year_id)
    && (!form.course_id || String(row.course_id) === form.course_id) && (!form.degree_id || String(row.degree_id) === form.degree_id)
    && (!form.year_id || String(row.year_id) === form.year_id) && (!form.semester_id || String(row.semester_id) === form.semester_id));
  const classes = [...new Map(classRows.map((row) => [row.class_name, { value: row.class_name, label: row.class_name }])).values()];
  const selectedGroup = classRows.find((row) => row.class_name === form.class_name);
  const updateHierarchy = (key, value) => {
    const reset = {
      academic_year_id: ["course_id", "degree_id", "year_id", "semester_id", "class_name"],
      course_id: ["degree_id", "year_id", "semester_id", "class_name"],
      degree_id: ["year_id", "semester_id", "class_name"],
      year_id: ["semester_id", "class_name"],
      semester_id: ["class_name"],
      class_name: [],
    }[key] || [];
    setForm((current) => ({ ...current, [key]: value, sections: [], ...Object.fromEntries(reset.map((field) => [field, ""])) }));
  };
  function toggleSection(section) {
    setForm((current) => ({ ...current, sections: current.sections.includes(section) ? current.sections.filter((value) => value !== section) : [...current.sections, section] }));
  }
  async function submit(event) {
    event.preventDefault();
    if (!selectedGroup) { setError("Choose a class."); return; }
    setError("");
    try {
      await send(editingExamId ? `exams/${editingExamId}` : "exams", editingExamId ? "PUT" : "POST", {
        name: form.name, exam_type: form.exam_type, start_date: form.start_date, end_date: form.end_date,
        academic_year_id: Number(selectedGroup.academic_year_id), course_id: Number(selectedGroup.course_id),
        degree_id: Number(selectedGroup.degree_id), year_id: Number(selectedGroup.year_id), semester_id: Number(selectedGroup.semester_id),
        class_name: selectedGroup.class_name, sections: form.sections,
      });
      setForm({ name: "", exam_type: "End-Semester", start_date: "", end_date: "", academic_year_id: "", course_id: "", degree_id: "", year_id: "", semester_id: "", class_name: "", sections: [] });
      setShowForm(false);
      setEditingExamId(null);
      await exams.reload();
    } catch (issue) { setError(issue.message); }
  }
  async function publish(id) {
    try { await send(`exams/${id}/publish`, "POST", {}); await exams.reload(); }
    catch (issue) { setError(issue.message); }
  }
  async function deleteExam(row) {
    setError("");
    try { await send(`exams/${row.id}`, "DELETE"); await exams.reload(); }
    catch (issue) { setError(issue.message); }
  }
  const filteredExams = exams.rows.filter((row) => (!academicYearFilter || String(row.academic_year_id) === academicYearFilter)
    && (!startDateFilter || String(row.start_date).slice(0, 10) >= startDateFilter)
    && (!endDateFilter || String(row.end_date).slice(0, 10) <= endDateFilter)
    && [row.name, row.exam_type, row.course_name, row.degree_name, row.year_name, row.semester_name, row.class_name]
      .some((value) => String(value || "").toLowerCase().includes(search.toLowerCase())));
  const pageRows = filteredExams.slice((page - 1) * 25, page * 25);
  if (selectedExam) return <ExamSchedulePage exam={selectedExam} onBack={() => setSelectedExam(null)} />;
  return <>
    <Header eyebrow="EXAMS" title="Exams" description="Create exams, add their schedules, and publish the student timetable." action={<button className="button primary" onClick={() => {
      setEditingExamId(null);
      setForm({ name: "", exam_type: "End-Semester", start_date: "", end_date: "", academic_year_id: "", course_id: "", degree_id: "", year_id: "", semester_id: "", class_name: "", sections: [] });
      setShowForm(!showForm);
    }}>＋ Add Exam</button>} />
    <ErrorText>{error || exams.error || groups.error}</ErrorText>
    {showForm && <form className="editor workflow-form" onSubmit={submit}><div className="workflow-fields">
      <Input label="Exam Name" value={form.name} onChange={(value) => setForm({ ...form, name: value })} required />
      <Input label="Exam Type" value={form.exam_type} onChange={(value) => setForm({ ...form, exam_type: value })} required />
      <Input label="Exam Start Date" type="date" value={form.start_date} onChange={(value) => setForm({ ...form, start_date: value })} required />
      <Input label="Exam End Date" type="date" min={form.start_date || undefined} value={form.end_date} onChange={(value) => setForm({ ...form, end_date: value })} required />
      <Select label="Academic Year" value={form.academic_year_id} onChange={(value) => updateHierarchy("academic_year_id", value)} required options={academicYears} />
      <Select label="Course" value={form.course_id} onChange={(value) => updateHierarchy("course_id", value)} required options={courses} />
      <Select label="Degree" value={form.degree_id} onChange={(value) => updateHierarchy("degree_id", value)} required options={degrees} />
      <Select label="Year" value={form.year_id} onChange={(value) => updateHierarchy("year_id", value)} required options={years} />
      <Select label="Semester" value={form.semester_id} onChange={(value) => updateHierarchy("semester_id", value)} required options={semesters} />
      <Select label="Class" value={form.class_name} onChange={(value) => updateHierarchy("class_name", value)} required options={classes} />
      {selectedGroup && <div className="workflow-checks"><span>Sections</span>{selectedGroup.sections.map((section) => <label className="check-row" key={section}><input type="checkbox" checked={form.sections.includes(section)} onChange={() => toggleSection(section)} /><span>{section}</span></label>)}</div>}
    </div><div className="editor-actions"><button className="button primary">{editingExamId ? "Save Changes" : "Save Draft"}</button><button type="button" className="button secondary" onClick={() => { setShowForm(false); setEditingExamId(null); }}>Cancel</button></div></form>}
    <div className="workflow-filter">
      <Input label="Search Exams" value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Search title, type, or class" />
      <Select label="Academic Year" value={academicYearFilter} onChange={(value) => { setAcademicYearFilter(value); setPage(1); }} options={academicYears} placeholder="All academic years" />
      <Input label="Start Date" type="date" value={startDateFilter} onChange={(value) => { setStartDateFilter(value); setPage(1); }} />
      <Input label="End Date" type="date" min={startDateFilter || undefined} value={endDateFilter} onChange={(value) => { setEndDateFilter(value); setPage(1); }} />
    </div>
    <Table rows={pageRows} columns={[
      { key: "name", label: "Exam Name" }, { key: "exam_type", label: "Type" },
      { key: "course_name", label: "Course" }, { key: "degree_name", label: "Degree" },
      { key: "year_name", label: "Year" }, { key: "semester_name", label: "Semester" }, { key: "class_name", label: "Class" },
      { key: "start_date", label: "Start Date" }, { key: "end_date", label: "End Date" },
      { key: "status", label: "Status", render: (row) => row.is_published ? "Published" : "Draft" },
      { key: "sections", label: "Sections", render: (row) => row.sections.join(", ") },
      { key: "schedule", label: "Exam Schedule", render: (row) => <button className="text-button" onClick={() => setSelectedExam(row)}>Schedule</button> },
      { key: "edit", label: "Edit", render: (row) => <button className="text-button" disabled={row.is_published || row.schedule_count > 0} onClick={() => {
        setEditingExamId(row.id);
        setForm({
          name: row.name, exam_type: row.exam_type, start_date: row.start_date ? String(row.start_date).slice(0, 10) : "",
          end_date: row.end_date ? String(row.end_date).slice(0, 10) : "", academic_year_id: String(row.academic_year_id),
          course_id: String(row.course_id), degree_id: String(row.degree_id), year_id: String(row.year_id),
          semester_id: String(row.semester_id), class_name: row.class_name,
          sections: row.sections,
        });
        setShowForm(true);
      }}>Edit</button> },
      { key: "publish", label: "Publish", render: (row) => <button className="text-button" disabled={row.is_published} onClick={() => publish(row.id)}>{row.is_published ? "Published" : "Publish"}</button> },
      { key: "delete", label: "Delete", render: (row) => <button className="text-button" disabled={row.is_published} onClick={() => deleteExam(row)}>Delete</button> },
    ]} />
    <PageControls page={page} count={filteredExams.length} onChange={setPage} />
  </>;
}

function MarksEntry({ exam, section, schedule, onBack }) {
  const path = `exams/${exam.id}/marks?section=${encodeURIComponent(section)}&schedule_id=${schedule.id}`;
  const data = useData(path, "students");
  const [marks, setMarks] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => {
    setMarks(Object.fromEntries(data.rows.map((row) => [row.id, { score: row.score ?? "", grade_id: row.grade_id ?? "", remarks: row.remarks || "" }])));
  }, [data.rows]);
  function update(studentId, key, value) {
    setMarks((current) => ({ ...current, [studentId]: { ...current[studentId], [key]: value } }));
  }
  async function save(action) {
    setBusy(true);
    setError("");
    try {
      const result = await send(path, "POST", {
        action,
        marks: data.rows.map((row) => ({ student_id: row.id, ...(marks[row.id] || {}) })),
      });
      setError(result.submitted ? "Marks submitted for review." : "Draft marks saved.");
      await data.reload();
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }
  const locked = Boolean(data.extra.schedule?.marks_submitted || data.extra.schedule?.marks_published);
  const csvColumns = [
    { label: "Register Number", value: (row) => row.registration_no || row.university_register_no || row.student_no },
    { label: "Roll Number", value: (row) => row.roll_no },
    { label: "Student Name", value: (row) => row.name },
    { label: schedule.is_grade ? "Grade" : "Obtained Marks", value: (row) => schedule.is_grade
      ? data.extra.grades?.find((grade) => String(grade.id) === String(marks[row.id]?.grade_id))?.name || ""
      : marks[row.id]?.score },
    { label: "Remarks", value: (row) => marks[row.id]?.remarks },
  ];
  const visibleRows = data.rows.filter((row) => [
    row.registration_no, row.university_register_no, row.student_no, row.roll_no, row.name,
  ].some((value) => String(value || "").toLowerCase().includes(search.toLowerCase())));
  const pageRows = visibleRows.slice((page - 1) * 25, page * 25);
  return <>
    <Header eyebrow="MARK ENTRY" title={`${exam.name} · ${schedule.subject_name}`} description={`${exam.class_name} · Section ${section} · ${schedule.is_grade ? "Grade-based" : `Maximum ${schedule.total_marks} · Pass ${schedule.pass_mark}`}`} action={<div className="editor-actions"><button className="button secondary" onClick={() => downloadCsv(`${schedule.subject_name}-marks.csv`, data.rows, csvColumns)}>Export CSV</button><button className="button secondary" onClick={onBack}>Back</button></div>} />
    <ErrorText>{error || data.error}</ErrorText>
    {locked && <div className="alert" role="status">{data.extra.schedule?.marks_published ? "Marks have been published." : "Marks submitted and locked for review."}</div>}
    <div className="workflow-filter"><Input label="Search Students" value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Register number, roll number, or name" /></div>
    <div className="panel table-wrap"><table><thead><tr><th>Register Number</th><th>Roll Number</th><th>Student Name</th><th>{schedule.is_grade ? "Grade" : "Obtained Marks"}</th><th>Remarks</th></tr></thead><tbody>{pageRows.map((row) => <tr key={row.id}>
      <td>{row.registration_no || row.university_register_no || row.student_no}</td><td>{row.roll_no || "—"}</td><td>{row.name}</td><td>{schedule.is_grade
        ? <div className="grade-toggle">{(data.extra.grades || []).map((grade) => <button type="button" disabled={locked} key={grade.id} className={String(marks[row.id]?.grade_id) === String(grade.id) ? "selected" : ""} onClick={() => update(row.id, "grade_id", grade.id)}>{grade.name}<small>{grade.result} · {grade.grade_point}{grade.description ? ` · ${grade.description}` : ""}</small></button>)}</div>
        : <input type="number" min="0" max={schedule.total_marks} step="0.01" disabled={locked} value={marks[row.id]?.score ?? ""} onChange={(event) => update(row.id, "score", event.target.value)} />}</td>
      <td><input disabled={locked} value={marks[row.id]?.remarks || ""} onChange={(event) => update(row.id, "remarks", event.target.value)} /></td>
    </tr>)}</tbody></table></div>
    <PageControls page={page} count={visibleRows.length} onChange={setPage} />
    {!locked && <div className="attendance-submit">
      <button className="button secondary" disabled={busy || !data.rows.length} onClick={() => save("draft")}>{busy ? "Saving…" : "Save Draft"}</button>
      <button className="button primary" disabled={busy || !data.rows.length} onClick={() => save("submit")}>{busy ? "Submitting…" : "Submit Marks"}</button>
    </div>}
  </>;
}

export function MarkSheetsPage() {
  const [active, setActive] = useState(null);
  const [schedule, setSchedule] = useState(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [detailSearch, setDetailSearch] = useState("");
  const [detailPage, setDetailPage] = useState(1);
  const data = useData("exams/mark-sheets", "mark_sheets");
  const schedules = useData(`exams/${active?.exam_id || 0}/schedules`, "schedules", Boolean(active));
  const detail = useData(
    `exams/${active?.exam_id || 0}/mark-sheet?section=${encodeURIComponent(active?.section || "")}`,
    "mark_sheet",
    Boolean(active),
  );
  async function publish(row) {
    setError("");
    try { await send(`exams/${row.exam_id}/marks/publish`, "POST", { section: row.section }); await data.reload(); }
    catch (issue) { setError(issue.message); }
  }
  if (schedule && active) return <MarksEntry exam={{ id: active.exam_id, name: active.exam_name, class_name: active.class_name }} section={active.section} schedule={schedule} onBack={() => setSchedule(null)} />;
  if (active) {
    const detailColumns = [
      { label: "Register Number", value: (row) => row.registration_no || row.university_register_no || row.student_no },
      { label: "Roll Number", value: (row) => row.roll_no },
      { label: "Student Name", value: (row) => row.name },
      { label: "Subject", value: (row) => row.subject_name },
      { label: "Obtained", value: (row) => row.obtained_marks },
      { label: "Maximum", value: (row) => row.total_marks },
      { label: "Grade Point", value: (row) => row.grade_point },
      { label: "Subject Result", value: (row) => row.result },
      { label: "Student Total", value: (row) => row.total },
      { label: "Student Maximum", value: (row) => row.max },
      { label: "Percentage", value: (row) => row.percentage },
      { label: "Overall Grade", value: (row) => row.overall_grade },
      { label: "Overall Grade Point", value: (row) => row.overall_grade_point },
      { label: "Overall Result", value: (row) => row.overall_result },
      { label: "Submission", value: (row) => row.marks_submitted ? "Submitted" : "Draft" },
    ];
    const filteredDetail = detail.rows.filter((row) => [
      row.registration_no, row.university_register_no, row.student_no, row.roll_no, row.name, row.subject_name,
    ].some((value) => String(value || "").toLowerCase().includes(detailSearch.toLowerCase())));
    return <>
    <Header eyebrow="MARK SHEET" title={`${active.exam_name} · ${active.section}`} description={`${active.course_name} · ${active.degree_name} · ${active.year_name} · ${active.semester_name}`} action={<div className="editor-actions"><button className="button secondary" disabled={!detail.rows.length} onClick={() => downloadCsv(`${active.exam_name}-${active.section}-marksheet.csv`, detail.rows, detailColumns)}>Download Mark Sheet</button><button className="button secondary" onClick={() => setActive(null)}>Back to exams</button></div>} />
    <ErrorText>{detail.error || schedules.error}</ErrorText>
    <div className="workflow-filter"><Input label="Search Students or Subjects" value={detailSearch} onChange={(value) => { setDetailSearch(value); setDetailPage(1); }} placeholder="Register number, student, or subject" /></div>
    <Table rows={filteredDetail.slice((detailPage - 1) * 25, detailPage * 25)} columns={[
      { key: "registration_no", label: "Register Number", render: (row) => row.registration_no || row.university_register_no || row.student_no },
      { key: "roll_no", label: "Roll Number" }, { key: "name", label: "Student Name" },
      { key: "subject_name", label: "Subject" }, { key: "obtained_marks", label: "Obtained" },
      { key: "total_marks", label: "Maximum" }, { key: "grade_name", label: "Grade" },
      { key: "grade_point", label: "Grade Point" }, { key: "result", label: "Subject Result" },
      { key: "total", label: "Student Total" }, { key: "max", label: "Student Maximum" },
      { key: "percentage", label: "Percentage", render: (row) => row.percentage === null ? "—" : `${Number(row.percentage).toFixed(2)}%` },
      { key: "overall_grade", label: "Overall Grade" }, { key: "overall_grade_point", label: "Overall Grade Point" },
      { key: "overall_result", label: "Overall Result" },
      { key: "marks_submitted", label: "Submission", render: (row) => row.marks_submitted ? "Submitted" : "Draft" },
    ]} />
    <PageControls page={detailPage} count={filteredDetail.length} onChange={setDetailPage} />
    <h2 className="section-title">Subject Schedules</h2>
    <Table rows={schedules.rows.filter((row) => row.sections.includes(active.section))} columns={[
      { key: "subject_name", label: "Subject" }, { key: "exam_date", label: "Date" },
      { key: "session", label: "Session" }, { key: "from_time", label: "From" },
      { key: "to_time", label: "To" }, { key: "entry", label: "Add Marks", render: (row) => <button className="text-button" onClick={() => setSchedule(row)}>Add Marks</button> },
    ]} />
  </>;
  }
  return <>
    <Header eyebrow="EXAMS" title="Mark Sheet" description="Review submitted marks and publish results separately from exam timetables." />
    <ErrorText>{error || data.error}</ErrorText>
    <div className="workflow-filter"><Input label="Search Mark Sheets" value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Search exam, subject class, or section" /></div>
    <div className="workflow-card-grid">{data.rows.filter((row) => [
      row.exam_name, row.exam_type, row.course_name, row.degree_name, row.year_name, row.semester_name, row.class_name, row.section,
    ].some((value) => String(value || "").toLowerCase().includes(search.toLowerCase())))
      .slice((page - 1) * 25, page * 25).map((row) => <article className="workflow-card mark-sheet-card" key={`${row.exam_id}-${row.section}`}>
      <strong>{row.exam_name}</strong><span>{row.course_name} · {row.degree_name} · {row.year_name} · {row.semester_name}</span>
      <small>Class {row.class_name} · Section {row.section} · {row.submitted_count}/{row.schedule_count} subjects submitted</small>
      <div className="workflow-card-actions"><button className="button secondary" onClick={() => setActive(row)}>Review Marks</button><button className="button primary" disabled={!row.can_publish || row.marks_published || row.submitted_count !== row.schedule_count} onClick={() => publish(row)}>{row.marks_published ? "Published" : row.can_publish ? "Publish Marks" : "Admin Publishes"}</button></div>
    </article>)}</div>
    <PageControls page={page} count={data.rows.filter((row) => [row.exam_name, row.exam_type, row.course_name, row.degree_name, row.year_name, row.semester_name, row.class_name, row.section]
      .some((value) => String(value || "").toLowerCase().includes(search.toLowerCase()))).length} onChange={setPage} />
  </>;
}

export function StudentExamsPage() {
  const data = useData("exams/my-exams", "exams");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const filtered = data.rows.filter((row) => (!startDate || String(row.exam_date).slice(0, 10) >= startDate)
    && (!endDate || String(row.exam_date).slice(0, 10) <= endDate)
    && [row.exam_name, row.exam_type, row.subject_name].some((value) => String(value || "").toLowerCase().includes(search.toLowerCase())));
  return <>
    <Header eyebrow="STUDENT PORTAL" title="My Exam" description="Published exam timetable for your course, degree, year, semester, and subjects." />
    <div className="workflow-filter">
      <Input label="Start Date" type="date" value={startDate} onChange={(value) => { setStartDate(value); setPage(1); }} />
      <Input label="End Date" type="date" min={startDate || undefined} value={endDate} onChange={(value) => { setEndDate(value); setPage(1); }} />
      <Input label="Search" value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Exam or subject" />
    </div>
    <ErrorText>{data.error}</ErrorText>
    <Table rows={filtered.slice((page - 1) * 25, page * 25)} columns={[
      { key: "exam_name", label: "Exam Name" }, { key: "exam_type", label: "Exam Type" }, { key: "subject_name", label: "Subject" },
      { key: "course_name", label: "Course" }, { key: "degree_name", label: "Degree" }, { key: "year_name", label: "Year" }, { key: "semester_name", label: "Semester" },
      { key: "exam_date", label: "Date" }, { key: "session", label: "Session" },
      { key: "from_time", label: "Time From" }, { key: "to_time", label: "Time To" },
    ]} />
    <PageControls page={page} count={filtered.length} onChange={setPage} />
  </>;
}

export function StaffExamsPage() {
  const data = useData("exams/my-staff-exams", "exams");
  const [subject, setSubject] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [page, setPage] = useState(1);
  const subjects = [...new Map(data.rows.map((row) => [row.subject_name, { value: row.subject_name, label: row.subject_name }])).values()];
  const filtered = data.rows.filter((row) => (!subject || row.subject_name === subject)
    && (!startDate || String(row.exam_date).slice(0, 10) >= startDate)
    && (!endDate || String(row.exam_date).slice(0, 10) <= endDate));
  return <>
    <Header eyebrow="STAFF PORTAL" title="My Exam" description="Published exam timetables for subjects assigned to you." />
    <div className="workflow-filter">
      <Select label="Subject" value={subject} onChange={(value) => { setSubject(value); setPage(1); }} options={subjects} placeholder="All assigned subjects" />
      <Input label="Start Date" type="date" value={startDate} onChange={(value) => { setStartDate(value); setPage(1); }} />
      <Input label="End Date" type="date" min={startDate || undefined} value={endDate} onChange={(value) => { setEndDate(value); setPage(1); }} />
    </div>
    <ErrorText>{data.error}</ErrorText>
    <Table rows={filtered.slice((page - 1) * 25, page * 25)} columns={[
      { key: "exam_name", label: "Exam" }, { key: "exam_type", label: "Exam Type" },
      { key: "subject_name", label: "Subject" }, { key: "course_name", label: "Course" },
      { key: "degree_name", label: "Degree" }, { key: "year_name", label: "Year" },
      { key: "semester_name", label: "Semester" }, { key: "section", label: "Section" },
      { key: "exam_date", label: "Date" }, { key: "session", label: "Session" },
      { key: "from_time", label: "Start Time" }, { key: "to_time", label: "End Time" },
    ]} />
    <PageControls page={page} count={filtered.length} onChange={setPage} />
  </>;
}

export function StudentMarksheetPage() {
  const [examId, setExamId] = useState("");
  const data = useData(`exams/my-marksheet${examId ? `?exam_id=${examId}` : ""}`, "results");
  const exams = data.extra.exams || [];
  const csvColumns = [
    { label: "Subject", value: (row) => row.subject_name },
    { label: "Obtained", value: (row) => row.scored },
    { label: "Maximum", value: (row) => row.max_mark },
    { label: "Grade", value: (row) => row.grade_name },
    { label: "Grade Point", value: (row) => row.grade_point },
    { label: "Result", value: (row) => row.result },
    { label: "Remarks", value: (row) => row.remarks },
  ];
  return <>
    <Header eyebrow="STUDENT PORTAL" title="My Mark Sheet" description="Only published results for your own student profile are shown." action={examId && <button className="button secondary" onClick={() => downloadCsv("my-marksheet.csv", data.rows, csvColumns)}>Download CSV</button>} />
    <div className="workflow-filter"><Select label="Exam" value={examId} onChange={setExamId} options={exams.map((row) => ({ value: row.id, label: row.name }))} placeholder="Select an exam" /></div>
    <ErrorText>{data.error}</ErrorText>
    <Table rows={data.rows} columns={[
      { key: "subject_name", label: "Subject" }, { key: "scored", label: "Mark Scored" },
      { key: "max_mark", label: "Max Mark" }, { key: "grade_name", label: "Grade" },
      { key: "grade_point", label: "Grade Point" }, { key: "result", label: "Pass / Fail" },
      { key: "remarks", label: "Remarks" },
    ]} />
    {examId && <section className="metric-grid">
      <article className="metric-card"><span>TOTAL</span><strong>{data.extra.total ?? "—"}</strong></article>
      <article className="metric-card"><span>MAX MARK</span><strong>{data.extra.max ?? "—"}</strong></article>
      <article className="metric-card"><span>PERCENTAGE</span><strong>{data.extra.percentage === null || data.extra.percentage === undefined ? "—" : `${Number(data.extra.percentage).toFixed(2)}%`}</strong></article>
      <article className="metric-card"><span>OVERALL GRADE</span><strong>{data.extra.overall_grade || "—"}</strong></article>
      <article className="metric-card"><span>OVERALL GRADE POINT</span><strong>{data.extra.overall_grade_point === null || data.extra.overall_grade_point === undefined ? "—" : Number(data.extra.overall_grade_point).toFixed(2)}</strong></article>
      <article className="metric-card"><span>RESULT</span><strong>{data.extra.overall_result || "—"}</strong></article>
    </section>}
  </>;
}
