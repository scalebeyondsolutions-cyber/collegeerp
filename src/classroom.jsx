import { useEffect, useMemo, useState } from "react";
import { api, send } from "./api.js";

const LABELS = {
  assignment: { title: "Assignments", singular: "Assignment", staff: "Assign Assignments", student: "My Assignments" },
  activity: { title: "Activities", singular: "Activity", staff: "Assign Activities", student: "My Activities" },
  note: { title: "Notes", singular: "Notes", staff: "Assign Notes", student: "My Notes" },
};

function Header({ eyebrow, title, description, action }) {
  return <header className="page-header"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1>{description && <p className="muted">{description}</p>}</div>{action}</header>;
}

function Select({ label, value, onChange, options, placeholder = "All subjects", required = false }) {
  return <label className="field"><span>{label}</span><select value={value} onChange={(event) => onChange(event.target.value)} required={required}>
    <option value="">{placeholder}</option>
    {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
  </select></label>;
}

function TextInput({ label, value, onChange, type = "text", ...props }) {
  return <label className="field"><span>{label}</span><input type={type} value={value ?? ""} onChange={(event) => onChange(event.target.value)} {...props} /></label>;
}

function ErrorText({ children }) {
  return children ? <div className="alert" role="alert">{children}</div> : null;
}

function Table({ columns, rows, emptyText }) {
  if (!rows.length) return <section className="panel"><div className="empty-state"><strong>Nothing to show yet</strong><p>{emptyText}</p></div></section>;
  return <div className="panel table-wrap"><table><thead><tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead>
    <tbody>{rows.map((row) => <tr key={row.id}>{columns.map((column) => <td key={column.key}>{column.render ? column.render(row) : row[column.key] ?? "—"}</td>)}</tr>)}</tbody>
  </table></div>;
}

function Pagination({ page, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / 25));
  if (pages <= 1) return null;
  return <div className="classroom-pagination"><span>{total} records · Page {page} of {pages}</span>
    <div><button className="button secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <button className="button secondary" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button></div>
  </div>;
}

function AttachmentButton({ audience, type, id, name }) {
  const [error, setError] = useState("");
  async function download() {
    try {
      setError("");
      const { name: fileName, data_url: dataUrl } = await api(`classroom/${audience}/${type}/${id}/attachment`);
      const anchor = document.createElement("a");
      anchor.href = dataUrl;
      anchor.download = fileName || name || "attachment";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (issue) { setError(issue.message); }
  }
  return <span className="classroom-attachment">
    <button className="text-button" type="button" onClick={download}>Download {name || "attachment"}</button>
    {error && <small className="classroom-inline-error">{error}</small>}
  </span>;
}

function subjectOptions(rows, includeScope = false) {
  if (includeScope) return rows.map((row) => ({ value: row.scope_key, label: row.label }));
  const unique = new Map(rows.map((row) => [row.subject_key, row]));
  return [...unique.values()].map((row) => ({ value: row.subject_key, label: row.subject_label || row.label }));
}

function filtersQuery(filters, page, status = "") {
  const query = new URLSearchParams({ page: String(page) });
  if (filters.start_date) query.set("start_date", filters.start_date);
  if (filters.end_date) query.set("end_date", filters.end_date);
  if (filters.subject) query.set("subject", filters.subject);
  if (status) query.set("status", status);
  return query.toString();
}

function itemGroup(row) {
  return [row.course_name, row.degree_name, row.year_name, row.semester_name].filter(Boolean).join(" - ");
}

function displayDate(value) {
  return value ? String(value).slice(0, 10) : "—";
}

function initialForm(type) {
  return { scope_key: "", title: "", description: "", start_date: "", due_date: "", attachment_name: "", attachment_data_url: "", preserve_attachment: false };
}

function mapForm(row, scopes) {
  if (!row) return initialForm("assignment");
  const scope = scopes.find((item) => Number(item.academic_year_id) === Number(row.academic_year_id)
    && Number(item.semester_id) === Number(row.semester_id)
    && Number(item.subject_id) === Number(row.subject_id)
    && (item.class_name || "") === (row.class_name || "")
    && (item.section || "") === (row.section || ""));
  return {
    scope_key: scope?.scope_key || "",
    title: row.title || "",
    description: row.description || "",
    start_date: displayDate(row.start_date) === "—" ? "" : displayDate(row.start_date),
    due_date: displayDate(row.due_date) === "—" ? "" : displayDate(row.due_date),
    attachment_name: row.attachment_name || "",
    attachment_data_url: "",
    preserve_attachment: Boolean(row.attachment_name),
  };
}

export function StaffClassroomPage({ type }) {
  const config = LABELS[type];
  const [subjects, setSubjects] = useState([]);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ start_date: "", end_date: "", subject: "" });
  const [mode, setMode] = useState("list");
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(() => initialForm(type));
  const [students, setStudents] = useState([]);
  const [selectedItem, setSelectedItem] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const query = useMemo(() => filtersQuery(filters, page), [filters, page]);

  useEffect(() => {
    let active = true;
    api(`classroom/staff/${type}/subjects`)
      .then((result) => { if (active) setSubjects(result.subjects || []); })
      .catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [type]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api(`classroom/staff/${type}?${query}`)
      .then((result) => {
        if (!active) return;
        setItems(result.items || []);
        setTotal(result.total || 0);
        setError("");
      })
      .catch((issue) => { if (active) setError(issue.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [type, query, revision]);

  useEffect(() => {
    if (mode !== "students" || !selectedItem) return undefined;
    let active = true;
    api(`classroom/staff/${type}/${selectedItem.id}/students`)
      .then((result) => { if (active) setStudents(result.students || []); })
      .catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [mode, selectedItem, type, revision]);

  function startEdit(row = null) {
    setEditing(row);
    setForm(mapForm(row, subjects));
    setError("");
    setMode("edit");
  }

  async function chooseFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setError("Attachment must be smaller than 3 MB.");
      event.target.value = "";
      return;
    }
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("Unable to read the selected attachment."));
        reader.readAsDataURL(file);
      });
      setForm((value) => ({ ...value, attachment_name: file.name, attachment_data_url: dataUrl, preserve_attachment: false }));
      setError("");
    } catch (issue) { setError(issue.message); }
  }

  async function save(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const payload = { ...form };
      if (!payload.attachment_data_url) {
        delete payload.attachment_name;
        delete payload.attachment_data_url;
      }
      const path = editing ? `classroom/staff/${type}/${editing.id}` : `classroom/staff/${type}`;
      await send(path, editing ? "PUT" : "POST", payload);
      setMode("list");
      setEditing(null);
      setPage(1);
      setRevision((value) => value + 1);
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }

  async function publish(row) {
    setError("");
    try {
      await send(`classroom/staff/${type}/${row.id}`, "PUT", { is_published: !row.is_published });
      setRevision((value) => value + 1);
    } catch (issue) { setError(issue.message); }
  }

  async function review(student, status) {
    setError("");
    try {
      await send(`classroom/staff/${type}/${selectedItem.id}/students/${student.id}`, "PUT", { status });
      setStudents((current) => current.map((row) => row.id === student.id ? { ...row, status } : row));
    } catch (issue) { setError(issue.message); }
  }

  const filtersBar = type === "note"
    ? <div className="classroom-filters"><Select label="Subject" value={filters.subject} onChange={(subject) => { setFilters({ ...filters, subject }); setPage(1); }} options={subjectOptions(subjects)} /></div>
    : <div className="classroom-filters">
      <TextInput label="Start Date" type="date" value={filters.start_date} onChange={(start_date) => { setFilters({ ...filters, start_date }); setPage(1); }} />
      <TextInput label="End Date" type="date" value={filters.end_date} onChange={(end_date) => { setFilters({ ...filters, end_date }); setPage(1); }} />
      <Select label="Subject" value={filters.subject} onChange={(subject) => { setFilters({ ...filters, subject }); setPage(1); }} options={subjectOptions(subjects)} />
    </div>;

  if (mode === "edit") return <>
    <Header eyebrow="STAFF PORTAL" title={`${editing ? "Edit" : "Add"} ${config.singular}`} description="Choose one of your allocated subjects and enter the details." action={<button className="button secondary" onClick={() => setMode("list")}>Back to list</button>} />
    <ErrorText>{error}</ErrorText>
    <form className="editor classroom-editor" onSubmit={save}>
      <div className="classroom-form-grid">
        <Select label="Subject" value={form.scope_key} onChange={(scope_key) => setForm({ ...form, scope_key })} required placeholder="Select an assigned subject" options={subjectOptions(subjects, true)} />
        <TextInput label={`${config.singular} Title`} value={form.title} onChange={(title) => setForm({ ...form, title })} required maxLength={180} />
        {type !== "note" && <>
          <TextInput label="Start Date" type="date" value={form.start_date} onChange={(start_date) => setForm({ ...form, start_date })} required />
          <TextInput label="Due Date" type="date" value={form.due_date} onChange={(due_date) => setForm({ ...form, due_date })} required />
        </>}
        <label className="field classroom-wide"><span>{type === "note" ? "Notes" : "Description"}</span>
          <textarea rows={type === "note" ? 9 : 5} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} required={type === "note"} maxLength={12000} />
        </label>
        <label className="field classroom-wide"><span>File Attachment (optional, max 3 MB)</span><input type="file" onChange={chooseFile} />
          {form.attachment_name && <small>{form.attachment_data_url ? "Selected: " : "Current file: "}{form.attachment_name}</small>}
        </label>
      </div>
      <div className="editor-actions"><button type="button" className="button secondary" onClick={() => setMode("list")}>Cancel</button><button className="button primary" disabled={busy}>{busy ? "Saving…" : "Submit"}</button></div>
    </form>
  </>;

  if (mode === "students") return <>
    <Header eyebrow="STAFF PORTAL" title="Manage Students" description={`${selectedItem?.title || ""} · ${selectedItem?.subject_label || ""}`} action={<button className="button secondary" onClick={() => { setMode("list"); setSelectedItem(null); }}>Back to list</button>} />
    <ErrorText>{error}</ErrorText>
    <Table rows={students} emptyText="There are no active students in this class." columns={[
      { key: "student", label: "Student", render: (row) => row.name || [row.first_name, row.last_name].filter(Boolean).join(" ") },
      { key: "student_no", label: "Student ID" },
      { key: "status", label: "Status", render: (row) => <span className={`classroom-status ${row.status.toLowerCase().replaceAll(" ", "-")}`}>{row.status}</span> },
      { key: "review", label: "Review", render: (row) => row.status === "Submitted"
        ? <><button className="text-button" onClick={() => review(row, "Completed")}>Approve</button><button className="text-button danger-text" onClick={() => review(row, "Rejected")}>Reject</button></>
        : "—" },
    ]} />
  </>;

  const columns = type === "note" ? [
    { key: "course", label: "Course - Degree - Year - Semester", render: itemGroup },
    { key: "title", label: "Notes Name" },
    { key: "publish", label: "Publish", render: (row) => <button className={`button ${row.is_published ? "secondary" : "primary"}`} onClick={() => publish(row)}>{row.is_published ? "Published" : "Publish"}</button> },
    { key: "edit", label: "Edit", render: (row) => <button className="text-button" onClick={() => startEdit(row)}>Edit</button> },
  ] : [
    { key: "course", label: "Course - Degree - Year - Semester", render: itemGroup },
    { key: "title", label: `${config.singular} Name` },
    { key: "start_date", label: "Start Date", render: (row) => displayDate(row.start_date) },
    { key: "due_date", label: "End Date", render: (row) => displayDate(row.due_date) },
    { key: "students", label: "Manage Students", render: (row) => <button className="text-button" onClick={() => { setSelectedItem(row); setStudents([]); setMode("students"); }}>Manage Students</button> },
    { key: "edit", label: "Edit", render: (row) => <button className="text-button" onClick={() => startEdit(row)}>Edit</button> },
  ];

  return <>
    <Header eyebrow="STAFF PORTAL" title={config.staff} description={`Manage your ${config.title.toLowerCase()} and student submissions.`} action={<button className="button primary" onClick={() => startEdit()}>＋ Add {config.singular}</button>} />
    <ErrorText>{error}</ErrorText>
    {filtersBar}
    {loading ? <section className="panel"><p className="loading">Loading {config.title.toLowerCase()}…</p></section>
      : <Table rows={items} emptyText={`No ${config.title.toLowerCase()} match the selected filters.`} columns={columns} />}
    <Pagination page={page} total={total} onPage={setPage} />
  </>;
}

function Modal({ title, onClose, children }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }} role="presentation">
    <section className="modal-panel" role="dialog" aria-modal="true" aria-label={title}>
      <div className="editor-title"><strong>{title}</strong><button className="icon-button" aria-label="Close notes" onClick={onClose}>×</button></div>
      {children}
    </section>
  </div>;
}

export function StudentClassroomPage({ type }) {
  const config = LABELS[type];
  const [subjects, setSubjects] = useState([]);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ start_date: "", end_date: "", subject: "" });
  const [status, setStatus] = useState("Pending");
  const [selectedNote, setSelectedNote] = useState(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [revision, setRevision] = useState(0);
  const query = useMemo(() => filtersQuery(filters, page, type === "note" ? "" : status), [filters, page, status, type]);

  useEffect(() => {
    let active = true;
    api(`classroom/student/${type}/subjects`)
      .then((result) => { if (active) setSubjects(result.subjects || []); })
      .catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [type]);

  useEffect(() => {
    let active = true;
    api(`classroom/student/${type}?${query}`)
      .then((result) => {
        if (!active) return;
        setItems(result.items || []);
        setTotal(result.total || 0);
        setError("");
      })
      .catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [type, query, revision]);

  async function submit(row) {
    setBusyId(row.id);
    setError("");
    try {
      await send(`classroom/student/${type}/${row.id}/submit`, "POST", {});
      setItems((current) => current.map((item) => item.id === row.id ? { ...item, status: "Submitted" } : item));
      setRevision((value) => value + 1);
    } catch (issue) { setError(issue.message); }
    finally { setBusyId(null); }
  }

  const dateFilters = type === "note" ? null : <>
    <TextInput label="Start Date" type="date" value={filters.start_date} onChange={(start_date) => { setFilters({ ...filters, start_date }); setPage(1); }} />
    <TextInput label="End Date" type="date" value={filters.end_date} onChange={(end_date) => { setFilters({ ...filters, end_date }); setPage(1); }} />
  </>;

  return <>
    <Header eyebrow="STUDENT PORTAL" title={config.student} description={`Your ${config.title.toLowerCase()} and learning materials.`} />
    <ErrorText>{error}</ErrorText>
    <div className="classroom-filters">
      {dateFilters}
      <Select label="Subject" value={filters.subject} onChange={(subject) => { setFilters({ ...filters, subject }); setPage(1); }} options={subjectOptions(subjects)} />
      {type !== "note" && <Select label="Status" value={status} onChange={(value) => { setStatus(value); setPage(1); }} placeholder="" options={[{ value: "Pending", label: "Pending" }, { value: "Completed", label: "Completed" }]} />}
    </div>
    {!items.length ? <section className="panel"><div className="empty-state"><strong>No {config.title.toLowerCase()} found</strong><p>There are no items for the selected filters.</p></div></section>
      : <section className="classroom-card-grid">{items.map((row) => type === "note"
        ? <article className="classroom-card note-card" key={row.id}>
          <button className="classroom-card-open" onClick={() => setSelectedNote(row)}><span className="classroom-card-kicker">{row.subject_label}</span><strong>{row.title}</strong><span className="classroom-note-preview">{row.description}</span></button>
          {row.attachment_name && <AttachmentButton audience="student" type={type} id={row.id} name={row.attachment_name} />}
        </article>
        : <article className="classroom-card" key={row.id}>
          <span className="classroom-card-kicker">{row.subject_label}</span>
          <h2>{row.title}</h2>
          <p>{row.description || "No description provided."}</p>
          <dl><div><dt>Assigned by</dt><dd>{row.assigned_by || "—"}</dd></div><div><dt>Start Date</dt><dd>{displayDate(row.start_date)}</dd></div><div><dt>Due Date</dt><dd>{displayDate(row.due_date)}</dd></div></dl>
          {row.attachment_name && <AttachmentButton audience="student" type={type} id={row.id} name={row.attachment_name} />}
          <div className="classroom-card-footer">{row.status === "Completed"
            ? <span className="classroom-status completed">Completed</span>
            : row.status === "Submitted"
              ? <button className="button secondary" disabled>Submitted · Awaiting review</button>
              : <button className="button primary" disabled={busyId === row.id} onClick={() => submit(row)}>{busyId === row.id ? "Submitting…" : "Submit"}</button>}
          </div>
        </article>)}</section>}
    <Pagination page={page} total={total} onPage={setPage} />
    {selectedNote && <Modal title={selectedNote.title} onClose={() => setSelectedNote(null)}>
      <p className="classroom-card-kicker">{selectedNote.subject_label}</p>
      <div className="classroom-note-content">{selectedNote.description}</div>
      {selectedNote.attachment_name && <AttachmentButton audience="student" type={type} id={selectedNote.id} name={selectedNote.attachment_name} />}
    </Modal>}
  </>;
}

export function ManagementClassroomPage({ type }) {
  const config = LABELS[type];
  const [subjects, setSubjects] = useState([]);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ start_date: "", end_date: "", subject: "" });
  const [students, setStudents] = useState([]);
  const [selectedItem, setSelectedItem] = useState(null);
  const [selectedNote, setSelectedNote] = useState(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const query = useMemo(() => filtersQuery(filters, page), [filters, page]);

  useEffect(() => {
    let active = true;
    api(`classroom/management/${type}/subjects`)
      .then((result) => { if (active) setSubjects(result.subjects || []); })
      .catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [type]);

  useEffect(() => {
    let active = true;
    api(`classroom/management/${type}?${query}`)
      .then((result) => {
        if (!active) return;
        setItems(result.items || []);
        setTotal(result.total || 0);
        setError("");
      })
      .catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [type, query, revision]);

  async function manage(row) {
    setError("");
    try {
      const result = await api(`classroom/management/${type}/${row.id}/students`);
      setSelectedItem(row);
      setStudents(result.students || []);
    } catch (issue) { setError(issue.message); }
  }

  async function review(student, status) {
    setError("");
    try {
      await send(`classroom/management/${type}/${selectedItem.id}/students/${student.id}`, "PUT", { status });
      setStudents((current) => current.map((row) => row.id === student.id ? { ...row, status } : row));
    } catch (issue) { setError(issue.message); }
  }

  const columns = type === "note" ? [
    { key: "title", label: "Notes Title" },
    { key: "subject_label", label: "Subject" },
    { key: "assigned_by", label: "Assigned by" },
    { key: "status", label: "Status", render: (row) => row.is_published ? "Published" : "Not Published" },
    { key: "view", label: "View Notes", render: (row) => <button className="text-button" onClick={() => setSelectedNote(row)}>View Notes</button> },
  ] : [
    { key: "title", label: `${config.singular} Title` },
    { key: "subject_label", label: "Subject" },
    { key: "assigned_by", label: "Assigned by" },
    { key: "manage", label: "Manage Students", render: (row) => <button className="text-button" onClick={() => manage(row)}>Manage Students</button> },
    { key: "start_date", label: "Start Date", render: (row) => displayDate(row.start_date) },
    { key: "due_date", label: "End Date", render: (row) => displayDate(row.due_date) },
  ];

  return <>
    <Header eyebrow="ACTIVITIES" title={config.title} description={`Review ${config.title.toLowerCase()} shared with students.`} />
    <ErrorText>{error}</ErrorText>
    <div className="classroom-filters">
      {type !== "note" && <>
        <TextInput label="Start Date" type="date" value={filters.start_date} onChange={(start_date) => { setFilters({ ...filters, start_date }); setPage(1); }} />
        <TextInput label="End Date" type="date" value={filters.end_date} onChange={(end_date) => { setFilters({ ...filters, end_date }); setPage(1); }} />
      </>}
      <Select label="Subject" value={filters.subject} onChange={(subject) => { setFilters({ ...filters, subject }); setPage(1); }} options={subjectOptions(subjects)} />
    </div>
    <Table rows={items} emptyText={`No ${config.title.toLowerCase()} match the selected filters.`} columns={columns} />
    <Pagination page={page} total={total} onPage={setPage} />
    {selectedItem && <Modal title={`Manage Students · ${selectedItem.title}`} onClose={() => setSelectedItem(null)}>
      <Table rows={students} emptyText="There are no active students in this class." columns={[
        { key: "name", label: "Student", render: (row) => row.name || [row.first_name, row.last_name].filter(Boolean).join(" ") },
        { key: "student_no", label: "Student ID" },
        { key: "status", label: "Status", render: (row) => <span className={`classroom-status ${row.status.toLowerCase().replaceAll(" ", "-")}`}>{row.status}</span> },
        { key: "review", label: "Review", render: (row) => row.status === "Submitted"
          ? <><button className="text-button" onClick={() => review(row, "Completed")}>Approve</button><button className="text-button danger-text" onClick={() => review(row, "Rejected")}>Reject</button></>
          : "—" },
      ]} />
    </Modal>}
    {selectedNote && <Modal title={selectedNote.title} onClose={() => setSelectedNote(null)}>
      <p className="classroom-card-kicker">{selectedNote.subject_label} · {selectedNote.assigned_by || "—"}</p>
      <div className="classroom-note-content">{selectedNote.description}</div>
      {selectedNote.attachment_name && <AttachmentButton audience="management" type={type} id={selectedNote.id} name={selectedNote.attachment_name} />}
    </Modal>}
  </>;
}
