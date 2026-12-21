import { useEffect, useMemo, useState } from "react";
import { api, send } from "./api.js";

const STATUSES = ["Draft", "Published", "Ongoing", "Completed", "Cancelled"];
const ACHIEVEMENT_CATEGORIES = ["First Prize", "Second Prize", "Third Prize", "Participation", "Special Recognition", "Other"];
const ATTENDANCE_STATUSES = ["Present", "Absent", "On Duty", "Permission"];

function Header({ eyebrow, title, description, action }) {
  return <header className="page-header"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1>{description && <p className="muted">{description}</p>}</div>{action}</header>;
}

function ErrorText({ children }) {
  return children ? <div className="alert" role="alert">{children}</div> : null;
}

function TextInput({ label, value, onChange, type = "text", ...props }) {
  return <label className="field"><span>{label}</span><input type={type} value={value ?? ""} onChange={(event) => onChange(event.target.value)} {...props} /></label>;
}

function Select({ label, value, onChange, options, placeholder = "Select", required = false, disabled = false }) {
  return <label className="field"><span>{label}</span><select value={value ?? ""} required={required} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
    <option value="">{placeholder}</option>
    {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
  </select></label>;
}

function Table({ columns, rows, emptyText }) {
  if (!rows.length) return <section className="panel"><div className="empty-state"><strong>Nothing to show yet</strong><p>{emptyText}</p></div></section>;
  return <div className="panel table-wrap"><table><thead><tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead>
    <tbody>{rows.map((row) => <tr key={row.id ?? row.student_id}>{columns.map((column) => <td key={column.key}>{column.render ? column.render(row) : row[column.key] ?? "—"}</td>)}</tr>)}</tbody>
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

function queryString(values) {
  const params = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => {
    if (value !== "" && value !== null && value !== undefined) params.set(key, String(value));
  });
  return params.toString();
}

function dateLabel(value) {
  return value ? String(value).slice(0, 10) : "—";
}

function options(rows, valueKey = "id", labelFn = (row) => row.name) {
  return rows.map((row) => ({ value: String(row[valueKey]), label: labelFn(row) }));
}

async function readFile(file, limitMb = 3) {
  if (file.size > limitMb * 1024 * 1024) throw new Error(`Each file must be smaller than ${limitMb} MB.`);
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Unable to read the selected file."));
    reader.readAsDataURL(file);
  });
  return { name: file.name, data_url: dataUrl };
}

function AttachmentPicker({ onChange, multiple = true, accept }) {
  const [error, setError] = useState("");
  async function choose(event) {
    setError("");
    try {
      const selected = Array.from(event.target.files || []);
      if (selected.length > 5) throw new Error("Choose no more than 5 files.");
      if (selected.reduce((total, file) => total + file.size, 0) > 3 * 1024 * 1024) {
        throw new Error("Attachments must total less than 3 MB.");
      }
      const files = await Promise.all(selected.map((file) => readFile(file)));
      onChange(files);
    } catch (issue) {
      setError(issue.message);
      event.target.value = "";
    }
  }
  return <label className="field"><span>Attachments (optional, max 5 files · 3 MB each)</span>
    <input type="file" multiple={multiple} accept={accept} onChange={choose} />
    {error && <small className="classroom-inline-error">{error}</small>}
  </label>;
}

function DownloadFiles({ audience, type, recordId }) {
  const [files, setFiles] = useState([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    api(`clubs/${audience}/${type === "activity" ? "activities" : "achievements"}/${recordId}/attachments`)
      .then((result) => { if (active) setFiles(result.attachments || []); })
      .catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [audience, recordId, type]);
  async function download(file) {
    try {
      setError("");
      const result = await api(`clubs/${audience}/${type === "activity" ? "activities" : "achievements"}/${recordId}/attachments/${file.id}`);
      const link = document.createElement("a");
      link.href = result.data_url;
      link.download = result.name || file.file_name || "attachment";
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (issue) { setError(issue.message); }
  }
  if (!files.length && !error) return null;
  return <div className="club-file-links">{files.map((file) => <button key={file.id} className="text-button" onClick={() => download(file)}>{file.file_name}</button>)}{error && <small className="classroom-inline-error">{error}</small>}</div>;
}

function exportCsv(filename, rows, columns) {
  const escape = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const content = [columns.map((column) => escape(column.label)).join(","),
    ...rows.map((row) => columns.map((column) => escape(typeof column.value === "function" ? column.value(row) : row[column.value])).join(","))]
    .join("\r\n");
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function MemberReview({ audience, club, onClose }) {
  const [members, setMembers] = useState([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const prefix = `clubs/${audience}`;
  useEffect(() => {
    let active = true;
    api(`${prefix}/clubs/${club.id}/members${status ? `?status=${status}` : ""}`)
      .then((result) => { if (active) setMembers(result.members || []); })
      .catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [club.id, prefix, status]);
  async function update(member, nextStatus, coordinator = member.is_student_coordinator) {
    try {
      await send(`${prefix}/clubs/${club.id}/members/${member.student_id}`, "PUT", {
        status: nextStatus, is_student_coordinator: Boolean(coordinator),
      });
      setMembers((current) => current.map((row) => row.student_id === member.student_id
        ? { ...row, status: nextStatus, is_student_coordinator: Boolean(coordinator) && nextStatus === "Approved" } : row));
    } catch (issue) { setError(issue.message); }
  }
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="modal-panel" role="dialog" aria-modal="true" aria-label="Club members">
      <div className="editor-title"><strong>{club.name} · Members</strong><button className="icon-button" onClick={onClose} aria-label="Close">×</button></div>
      <ErrorText>{error}</ErrorText>
      <div className="classroom-filters"><Select label="Membership status" value={status} onChange={setStatus} options={[
        { value: "Requested", label: "Requested" }, { value: "Approved", label: "Approved" },
        { value: "Rejected", label: "Rejected" }, { value: "Inactive", label: "Inactive" },
      ]} /></div>
      <Table rows={members} emptyText="No members match this status." columns={[
        { key: "student", label: "Student", render: (row) => row.name || [row.first_name, row.last_name].filter(Boolean).join(" ") },
        { key: "student_no", label: "Register No." },
        { key: "status", label: "Status" },
        { key: "coordinator", label: "Student Coordinator", render: (row) => row.status === "Approved"
          ? <input aria-label={`Set ${row.name} as student coordinator`} type="checkbox" checked={Boolean(row.is_student_coordinator)} onChange={(event) => update(row, "Approved", event.target.checked)} />
          : "—" },
        { key: "review", label: "Review", render: (row) => row.status === "Requested"
          ? <><button className="text-button" onClick={() => update(row, "Approved")}>Approve</button><button className="text-button danger-text" onClick={() => update(row, "Rejected", false)}>Reject</button></>
          : row.status === "Approved" ? <button className="text-button danger-text" onClick={() => update(row, "Inactive", false)}>Deactivate</button> : "—" },
      ]} />
    </section>
  </div>;
}

function initialClub() {
  return { name: "", code: "", description: "", category: "", established_on: "", status: "Active", staff_ids: [], logo_data_url: "" };
}

export function AdminClubsPage() {
  const [clubs, setClubs] = useState([]);
  const [staff, setStaff] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState({ search: "", status: "" });
  const [form, setForm] = useState(initialClub);
  const [editing, setEditing] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [membersClub, setMembersClub] = useState(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const query = useMemo(() => queryString({ ...filter, page }), [filter, page]);

  useEffect(() => {
    let active = true;
    api("clubs/admin/options").then((result) => { if (active) setStaff(result.staff || []); }).catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    api(`clubs/admin/clubs?${query}`).then((result) => {
      if (!active) return;
      setClubs(result.clubs || []);
      setTotal(result.total || 0);
      setError("");
    }).catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [query, revision]);

  function startEdit(club = null) {
    setFormOpen(true);
    setEditing(club);
    setForm(club ? {
      name: club.name, code: club.code, description: club.description || "", category: club.category || "",
      established_on: dateLabel(club.established_on) === "—" ? "" : dateLabel(club.established_on),
      status: club.status, staff_ids: [], logo_data_url: "",
    } : initialClub());
    if (club) {
      api(`clubs/admin/clubs/${club.id}/coordinators`).then((result) => {
        setForm((current) => ({ ...current, staff_ids: (result.staff || []).map((row) => String(row.id)) }));
      }).catch((issue) => setError(issue.message));
    }
  }

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const payload = { ...form, staff_ids: form.staff_ids.map(Number) };
      if (!payload.logo_data_url) delete payload.logo_data_url;
      await send(editing ? `clubs/admin/clubs/${editing.id}` : "clubs/admin/clubs", editing ? "PUT" : "POST", payload);
      setEditing(null);
      setFormOpen(false);
      setForm(initialClub());
      setRevision((value) => value + 1);
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }

  async function uploadLogo(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const result = await readFile(file, 2);
      if (!result.data_url.startsWith("data:image/")) throw new Error("Choose a PNG, JPEG, or WebP image.");
      setForm((current) => ({ ...current, logo_data_url: result.data_url }));
      setError("");
    } catch (issue) { setError(issue.message); event.target.value = ""; }
  }

  async function removeClub(club) {
    if (!window.confirm(`Delete ${club.name} and its club records?`)) return;
    try {
      await send(`clubs/admin/clubs/${club.id}`, "DELETE");
      setRevision((value) => value + 1);
    } catch (issue) { setError(issue.message); }
  }

  async function exportClubs() {
    try {
      const result = await api(`clubs/admin/clubs?${queryString({ ...filter, export: "csv" })}`);
      exportCsv("clubs.csv", result.clubs || [], [
        { label: "Club Name", value: "name" }, { label: "Club Code", value: "code" },
        { label: "Category", value: "category" }, { label: "Faculty Coordinators", value: "staff_coordinators" },
        { label: "Established On", value: (row) => dateLabel(row.established_on) }, { label: "Status", value: "status" },
      ]);
    } catch (issue) { setError(issue.message); }
  }

  return <>
    <Header eyebrow="CLUB MANAGEMENT" title="Clubs" description="Create clubs, assign faculty coordinators, and review membership requests."
      action={<><button className="button secondary" onClick={exportClubs}>Export CSV</button><button className="button primary" onClick={() => startEdit()}>＋ Add Club</button></>} />
    <ErrorText>{error}</ErrorText>
    {formOpen && <form className="panel editor club-form" onSubmit={save}>
      <div className="editor-title"><strong>{editing ? "Edit club" : "Add club"}</strong></div>
      <div className="club-form-grid">
        <TextInput label="Club Name" value={form.name} onChange={(name) => setForm({ ...form, name })} required maxLength={160} />
        <TextInput label="Club Code" value={form.code} onChange={(code) => setForm({ ...form, code })} required maxLength={40} />
        <TextInput label="Category" value={form.category} onChange={(category) => setForm({ ...form, category })} maxLength={100} />
        <TextInput label="Established On" type="date" value={form.established_on} onChange={(established_on) => setForm({ ...form, established_on })} />
        <Select label="Status" value={form.status} onChange={(status) => setForm({ ...form, status })} options={[{ value: "Active", label: "Active" }, { value: "Inactive", label: "Inactive" }]} />
        <label className="field"><span>Faculty Coordinators</span><select multiple required value={form.staff_ids} onChange={(event) => setForm({ ...form, staff_ids: Array.from(event.target.selectedOptions).map((option) => option.value) })}>
          {staff.map((row) => <option key={row.id} value={String(row.id)}>{row.employee_no} · {[row.first_name, row.last_name].filter(Boolean).join(" ")}</option>)}
        </select><small>Hold Ctrl/Command to select more than one staff member.</small></label>
        <label className="field"><span>Club Logo (PNG, JPEG, WebP · max 2 MB)</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={uploadLogo} /></label>
        <label className="field club-wide"><span>Description</span><textarea rows="4" maxLength="5000" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
      </div>
      <div className="editor-actions"><button type="button" className="button secondary" onClick={() => { setEditing(null); setFormOpen(false); setForm(initialClub()); }}>Cancel</button><button className="button primary" disabled={busy}>{busy ? "Saving…" : "Save Club"}</button></div>
    </form>}
    <div className="classroom-filters">
      <TextInput label="Search" value={filter.search} onChange={(search) => { setFilter({ ...filter, search }); setPage(1); }} placeholder="Name, code, category" />
      <Select label="Status" value={filter.status} onChange={(status) => { setFilter({ ...filter, status }); setPage(1); }} options={[{ value: "Active", label: "Active" }, { value: "Inactive", label: "Inactive" }]} />
    </div>
    <Table rows={clubs} emptyText="No clubs have been created." columns={[
      { key: "name", label: "Club", render: (row) => <span className="club-table-identity">{row.logo_data_url && <img src={row.logo_data_url} alt="" />}<span><strong>{row.name}</strong><br /><small>{row.code} · {row.category || "Uncategorized"}</small></span></span> },
      { key: "staff_coordinators", label: "Faculty Coordinators" },
      { key: "established_on", label: "Established", render: (row) => dateLabel(row.established_on) },
      { key: "status", label: "Status" },
      { key: "members", label: "Members", render: (row) => <button className="text-button" onClick={() => setMembersClub(row)}>Manage Members</button> },
      { key: "edit", label: "Manage", render: (row) => <><button className="text-button" onClick={() => startEdit(row)}>Edit</button><button className="text-button danger-text" onClick={() => removeClub(row)}>Delete</button></> },
    ]} />
    <Pagination page={page} total={total} onPage={setPage} />
    {membersClub && <MemberReview audience="admin" club={membersClub} onClose={() => setMembersClub(null)} />}
  </>;
}

export function StaffClubsPage() {
  const [clubs, setClubs] = useState([]);
  const [membersClub, setMembersClub] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    api("clubs/staff/clubs").then((result) => { if (active) setClubs(result.clubs || []); }).catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, []);
  async function exportClubs() {
    try {
      const result = await api("clubs/staff/clubs?export=csv");
      exportCsv("my-clubs.csv", result.clubs || [], [
        { label: "Club Name", value: "name" }, { label: "Club Code", value: "code" },
        { label: "Category", value: "category" }, { label: "Established On", value: (row) => dateLabel(row.established_on) },
        { label: "Status", value: "status" },
      ]);
    } catch (issue) { setError(issue.message); }
  }
  return <>
    <Header eyebrow="STAFF PORTAL" title="My Clubs" description="Clubs assigned to you and their membership requests." action={<button className="button secondary" onClick={exportClubs}>Export CSV</button>} />
    <ErrorText>{error}</ErrorText>
    <section className="club-card-grid">{clubs.map((club) => <article className="classroom-card" key={club.id}>
      {club.logo_data_url && <img className="club-card-logo" src={club.logo_data_url} alt={`${club.name} logo`} />}
      <span className="classroom-card-kicker">{club.code} · {club.category || "Club"}</span><h2>{club.name}</h2><p>{club.description || "No description provided."}</p>
      <dl><div><dt>Status</dt><dd>{club.status}</dd></div><div><dt>Established</dt><dd>{dateLabel(club.established_on)}</dd></div></dl>
      <div className="classroom-card-footer"><button className="button primary" onClick={() => setMembersClub(club)}>Manage Members</button></div>
    </article>)}</section>
    {!clubs.length && <section className="panel"><div className="empty-state"><strong>No clubs assigned</strong><p>Ask an administrator to assign you as a club coordinator.</p></div></section>}
    {membersClub && <MemberReview audience="staff" club={membersClub} onClose={() => setMembersClub(null)} />}
  </>;
}

function emptyActivity() {
  return { club_id: "", name: "", activity_type: "", description: "", venue: "", activity_date: "", start_time: "", end_time: "", participation_limit: "", staff_coordinator_id: "", student_coordinator_id: "", status: "Draft", attachments: null };
}

export function ClubActivitiesPage({ audience = "admin" }) {
  const [clubs, setClubs] = useState([]);
  const [activities, setActivities] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ club_id: "", start_date: "", end_date: "", status: "", search: "" });
  const [form, setForm] = useState(emptyActivity);
  const [coordinators, setCoordinators] = useState({ staff: [], students: [] });
  const [editing, setEditing] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [registrations, setRegistrations] = useState(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const prefix = `clubs/${audience}`;
  const query = useMemo(() => queryString({ ...filters, page }), [filters, page]);
  useEffect(() => {
    let active = true;
    api(`${prefix}/clubs`).then((result) => { if (active) setClubs(result.clubs || []); }).catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [prefix]);
  useEffect(() => {
    if (formOpen && !editing && !form.club_id && clubs.length === 1) {
      setForm((current) => ({ ...current, club_id: String(clubs[0].id) }));
    }
  }, [clubs, editing, form.club_id, formOpen]);
  useEffect(() => {
    let active = true;
    api(`${prefix}/activities?${query}`).then((result) => {
      if (!active) return;
      setActivities(result.activities || []);
      setTotal(result.total || 0);
      setError("");
    }).catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [prefix, query, revision]);
  useEffect(() => {
    if (!form.club_id) { setCoordinators({ staff: [], students: [] }); return undefined; }
    let active = true;
    api(`${prefix}/clubs/${form.club_id}/coordinators`).then((result) => {
      if (active) setCoordinators({ staff: result.staff || [], students: result.students || [] });
    }).catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [prefix, form.club_id]);
  function edit(row = null) {
    setFormOpen(true);
    setEditing(row);
    setForm(row ? {
      club_id: String(row.club_id), name: row.name, activity_type: row.activity_type || "", description: row.description || "",
      venue: row.venue || "", activity_date: dateLabel(row.activity_date), start_time: row.start_time?.slice(0, 5) || "",
      end_time: row.end_time?.slice(0, 5) || "", participation_limit: row.participation_limit || "",
      staff_coordinator_id: row.staff_coordinator_id ? String(row.staff_coordinator_id) : "",
      student_coordinator_id: row.student_coordinator_id ? String(row.student_coordinator_id) : "",
      status: row.status, attachments: null,
    } : emptyActivity());
  }
  async function save(event) {
    event.preventDefault();
    setError("");
    try {
      const payload = { ...form, club_id: Number(form.club_id), participation_limit: form.participation_limit ? Number(form.participation_limit) : null };
      if (!payload.attachments) delete payload.attachments;
      if (!payload.staff_coordinator_id) delete payload.staff_coordinator_id;
      if (!payload.student_coordinator_id) delete payload.student_coordinator_id;
      await send(editing ? `${prefix}/activities/${editing.id}` : `${prefix}/activities`, editing ? "PUT" : "POST", payload);
      setEditing(null);
      setFormOpen(false);
      setForm(emptyActivity());
      setPage(1);
      setRevision((value) => value + 1);
    } catch (issue) { setError(issue.message); }
  }
  async function loadRegistrations(row) {
    try {
      const result = await api(`${prefix}/activities/${row.id}/registrations`);
      setRegistrations({ activity: row, rows: result.registrations || [] });
    } catch (issue) { setError(issue.message); }
  }
  async function exportActivities() {
    try {
      const result = await api(`${prefix}/activities?${queryString({ ...filters, export: "csv" })}`);
      exportCsv("club-activities.csv", result.activities || [], [
        { label: "Activity", value: "name" }, { label: "Club", value: "club_name" },
        { label: "Type", value: "activity_type" }, { label: "Date", value: (row) => dateLabel(row.activity_date) },
        { label: "Start Time", value: "start_time" }, { label: "End Time", value: "end_time" },
        { label: "Venue", value: "venue" }, { label: "Status", value: "status" },
      ]);
    } catch (issue) { setError(issue.message); }
  }
  async function reviewRegistration(row, status) {
    try {
      await send(`${prefix}/activities/${registrations.activity.id}/registrations/${row.student_id}`, "PUT", { status });
      setRegistrations((current) => ({ ...current, rows: current.rows.map((item) => item.student_id === row.student_id ? { ...item, status } : item) }));
    } catch (issue) { setError(issue.message); }
  }
  return <>
    <Header eyebrow={audience === "admin" ? "CLUB MANAGEMENT" : "STAFF PORTAL"} title="Club Activities" description="Manage events, workshops, meetings, participants, and publication status."
      action={<><button className="button secondary" onClick={exportActivities}>Export CSV</button><button className="button primary" onClick={() => edit()}>＋ Add Activity</button></>} />
    <ErrorText>{error}</ErrorText>
    {formOpen && <form className="panel editor club-form" onSubmit={save}>
      <div className="editor-title"><strong>{editing ? "Edit activity" : "Add activity"}</strong></div>
      <div className="club-form-grid">
        <Select label="Club" value={form.club_id} onChange={(club_id) => setForm({ ...form, club_id, staff_coordinator_id: "", student_coordinator_id: "" })} required options={options(clubs, "id", (row) => `${row.name} · ${row.code}`)} />
        <TextInput label="Activity Name" value={form.name} onChange={(name) => setForm({ ...form, name })} required maxLength={180} />
        <TextInput label="Activity Type" value={form.activity_type} onChange={(activity_type) => setForm({ ...form, activity_type })} maxLength={80} />
        <TextInput label="Venue" value={form.venue} onChange={(venue) => setForm({ ...form, venue })} maxLength={180} />
        <TextInput label="Date" type="date" value={form.activity_date} onChange={(activity_date) => setForm({ ...form, activity_date })} required />
        <TextInput label="Start Time" type="time" value={form.start_time} onChange={(start_time) => setForm({ ...form, start_time })} />
        <TextInput label="End Time" type="time" value={form.end_time} onChange={(end_time) => setForm({ ...form, end_time })} />
        <TextInput label="Participation Limit (optional)" type="number" min="1" value={form.participation_limit} onChange={(participation_limit) => setForm({ ...form, participation_limit })} />
        {audience === "admin"
          ? <Select label="Faculty Coordinator" value={form.staff_coordinator_id} onChange={(staff_coordinator_id) => setForm({ ...form, staff_coordinator_id })} required options={options(coordinators.staff, "id", (row) => [row.first_name, row.last_name].filter(Boolean).join(" "))} />
          : <label className="field"><span>Faculty Coordinator</span><strong>Automatically assigned to you</strong></label>}
        <Select label="Student Coordinator" value={form.student_coordinator_id} onChange={(student_coordinator_id) => setForm({ ...form, student_coordinator_id })} options={options(coordinators.students, "id", (row) => `${row.student_no} · ${row.name || [row.first_name, row.last_name].filter(Boolean).join(" ")}`)} />
        <Select label="Status" value={form.status} onChange={(status) => setForm({ ...form, status })} options={(audience === "admin" ? STATUSES : STATUSES.filter((status) => status !== "Cancelled")).map((status) => ({ value: status, label: status }))} />
        <AttachmentPicker onChange={(attachments) => setForm({ ...form, attachments })} />
        <label className="field club-wide"><span>Description</span><textarea rows="4" maxLength="5000" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
      </div>
      <div className="editor-actions"><button type="button" className="button secondary" onClick={() => { setEditing(null); setFormOpen(false); setForm(emptyActivity()); }}>Cancel</button><button className="button primary">Save Activity</button></div>
    </form>}
    <div className="classroom-filters">
      <Select label="Club" value={filters.club_id} onChange={(club_id) => { setFilters({ ...filters, club_id }); setPage(1); }} options={options(clubs, "id", (row) => `${row.name} · ${row.code}`)} placeholder="All clubs" />
      <TextInput label="Start Date" type="date" value={filters.start_date} onChange={(start_date) => { setFilters({ ...filters, start_date }); setPage(1); }} />
      <TextInput label="End Date" type="date" value={filters.end_date} onChange={(end_date) => { setFilters({ ...filters, end_date }); setPage(1); }} />
      <Select label="Status" value={filters.status} onChange={(status) => { setFilters({ ...filters, status }); setPage(1); }} options={STATUSES.map((status) => ({ value: status, label: status }))} placeholder="All statuses" />
      <TextInput label="Search" value={filters.search} onChange={(search) => { setFilters({ ...filters, search }); setPage(1); }} placeholder="Activity or club" />
    </div>
    <Table rows={activities} emptyText="No club activities match these filters." columns={[
      { key: "name", label: "Activity", render: (row) => <><strong>{row.name}</strong><br /><small>{row.activity_type || "Activity"}</small></> },
      { key: "club_name", label: "Club" },
      { key: "activity_date", label: "Date", render: (row) => dateLabel(row.activity_date) },
      { key: "venue", label: "Venue" },
      { key: "status", label: "Status" },
      { key: "participants", label: "Participants", render: (row) => <button className="text-button" onClick={() => loadRegistrations(row)}>Manage · {row.attachment_count || 0} files</button> },
      { key: "edit", label: "Manage", render: (row) => <>{(audience === "admin" || row.status === "Draft") && <button className="text-button" onClick={() => edit(row)}>Edit</button>}<DownloadFiles audience={audience} type="activity" recordId={row.id} /></> },
    ]} />
    <Pagination page={page} total={total} onPage={setPage} />
    {registrations && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setRegistrations(null); }}>
      <section className="modal-panel" role="dialog" aria-modal="true" aria-label="Activity registrations">
        <div className="editor-title"><strong>{registrations.activity.name} · Registrations</strong><button className="icon-button" onClick={() => setRegistrations(null)} aria-label="Close">×</button></div>
        <Table rows={registrations.rows} emptyText="No students have registered." columns={[
          { key: "student", label: "Student", render: (row) => row.name || [row.first_name, row.last_name].filter(Boolean).join(" ") },
          { key: "student_no", label: "Register No." }, { key: "status", label: "Status" },
          { key: "review", label: "Review", render: (row) => row.status === "Requested" ? <><button className="text-button" onClick={() => reviewRegistration(row, "Approved")}>Approve</button><button className="text-button danger-text" onClick={() => reviewRegistration(row, "Rejected")}>Reject</button></> : "—" },
        ]} />
      </section>
    </div>}
  </>;
}

function StudentClubActivitiesPage() {
  const [activities, setActivities] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ club_id: "", start_date: "", end_date: "", search: "" });
  const [clubs, setClubs] = useState([]);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const query = useMemo(() => queryString({ ...filters, page }), [filters, page]);
  useEffect(() => {
    let active = true;
    api("clubs/student/clubs").then((result) => { if (active) setClubs(result.clubs || []); }).catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    api(`clubs/student/activities?${query}`).then((result) => {
      if (!active) return;
      setActivities(result.activities || []);
      setTotal(result.total || 0);
      setError("");
    }).catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [query, revision]);
  async function register(row) {
    try {
      await send(`clubs/student/activities/${row.id}/register`, "POST", {});
      setRevision((value) => value + 1);
    } catch (issue) { setError(issue.message); }
  }
  return <>
    <Header eyebrow="STUDENT PORTAL" title="My Club Activities" description="Upcoming activities from clubs you have joined." />
    <ErrorText>{error}</ErrorText>
    <div className="classroom-filters">
      <Select label="Club" value={filters.club_id} onChange={(club_id) => { setFilters({ ...filters, club_id }); setPage(1); }} options={options(clubs, "id", (row) => `${row.name} · ${row.code}`)} placeholder="All clubs" />
      <TextInput label="Start Date" type="date" value={filters.start_date} onChange={(start_date) => { setFilters({ ...filters, start_date }); setPage(1); }} />
      <TextInput label="End Date" type="date" value={filters.end_date} onChange={(end_date) => { setFilters({ ...filters, end_date }); setPage(1); }} />
      <TextInput label="Search" value={filters.search} onChange={(search) => { setFilters({ ...filters, search }); setPage(1); }} />
    </div>
    <section className="club-card-grid">{activities.map((row) => <article className="classroom-card" key={row.id}>
      <span className="classroom-card-kicker">{row.club_name} · {row.activity_type || "Activity"}</span><h2>{row.name}</h2><p>{row.description || "No description provided."}</p>
      <dl><div><dt>Date</dt><dd>{dateLabel(row.activity_date)}</dd></div><div><dt>Venue</dt><dd>{row.venue || "—"}</dd></div><div><dt>Time</dt><dd>{row.start_time?.slice(0, 5) || "—"} – {row.end_time?.slice(0, 5) || "—"}</dd></div><div><dt>Coordinator</dt><dd>{row.staff_coordinator || row.assigned_by || "—"}</dd></div></dl>
      <DownloadFiles audience="student" type="activity" recordId={row.id} />
      <div className="classroom-card-footer">{row.registration_status === "Approved" ? <span className="classroom-status completed">Registered</span>
        : row.registration_status === "Requested" ? <span className="classroom-status">Request Pending</span>
          : <button className="button primary" onClick={() => register(row)}>Register</button>}</div>
    </article>)}</section>
    {!activities.length && <section className="panel"><div className="empty-state"><strong>No activities available</strong><p>Published club activities will appear here for clubs you have joined.</p></div></section>}
    <Pagination page={page} total={total} onPage={setPage} />
  </>;
}

export { StudentClubActivitiesPage };

export function ClubAttendancePage({ audience = "admin" }) {
  const [clubs, setClubs] = useState([]);
  const [filterStudents, setFilterStudents] = useState([]);
  const [clubId, setClubId] = useState("");
  const [sessions, setSessions] = useState([]);
  const [activities, setActivities] = useState([]);
  const [selectedSession, setSelectedSession] = useState(null);
  const [roster, setRoster] = useState([]);
  const [sessionForm, setSessionForm] = useState({ name: "", session_date: "", activity_id: "", start_time: "", end_time: "" });
  const [showForm, setShowForm] = useState(false);
  const [filters, setFilters] = useState({ club_id: "", start_date: "", end_date: "", student_id: "" });
  const [records, setRecords] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const prefix = `clubs/${audience}`;
  const sessionQuery = queryString({ club_id: clubId });
  const reportQuery = useMemo(() => queryString({ ...filters, page }), [filters, page]);

  useEffect(() => {
    let active = true;
    api(`${prefix}/clubs`).then((result) => {
      if (!active) return;
      const rows = result.clubs || [];
      setClubs(rows);
      if (rows.length) setClubId((current) => current || String(rows[0].id));
    }).catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [prefix]);
  useEffect(() => {
    if (!clubId) return undefined;
    let active = true;
    Promise.all([
      api(`${prefix}/attendance/sessions?${sessionQuery}`),
      api(`${prefix}/activities?club_id=${encodeURIComponent(clubId)}&page=1`),
    ]).then(([sessionResult, activityResult]) => {
      if (!active) return;
      setSessions(sessionResult.sessions || []);
      setActivities(activityResult.activities || []);
    }).catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [clubId, prefix, sessionQuery, revision]);
  useEffect(() => {
    if (!filters.club_id) { setFilterStudents([]); return undefined; }
    let active = true;
    api(`${prefix}/clubs/${filters.club_id}/members`)
      .then((result) => { if (active) setFilterStudents(result.members || []); })
      .catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [filters.club_id, prefix]);
  useEffect(() => {
    let active = true;
    api(`${prefix}/attendance/reports?${reportQuery}`).then((result) => {
      if (!active) return;
      setRecords(result.records || []);
      setTotal(result.total || 0);
    }).catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [prefix, reportQuery, revision]);

  async function createSession(event) {
    event.preventDefault();
    try {
      await send(`${prefix}/attendance/sessions`, "POST", {
        club_id: Number(clubId), ...sessionForm,
        activity_id: sessionForm.activity_id ? Number(sessionForm.activity_id) : null,
      });
      setSessionForm({ name: "", session_date: "", activity_id: "", start_time: "", end_time: "" });
      setShowForm(false);
      setRevision((value) => value + 1);
    } catch (issue) { setError(issue.message); }
  }
  async function openRoster(session) {
    try {
      const result = await api(`${prefix}/attendance/sessions/${session.id}/roster`);
      setSelectedSession(result.session);
      setRoster((result.students || []).map((row) => ({ ...row, status: row.status || "Present" })));
    } catch (issue) { setError(issue.message); }
  }
  async function saveRoster() {
    try {
      await send(`${prefix}/attendance/sessions/${selectedSession.id}/records`, "PUT", {
        records: roster.map((row) => ({ student_id: row.id, status: row.status })),
      });
      setSelectedSession(null);
      setRevision((value) => value + 1);
    } catch (issue) { setError(issue.message); }
  }
  async function exportReport() {
    try {
      const result = await api(`${prefix}/attendance/reports?${queryString({ ...filters, export: "csv" })}`);
      exportCsv("club-attendance.csv", result.records || [], [
        { label: "Date", value: "session_date" }, { label: "Club", value: "club_name" },
        { label: "Session", value: "session_name" }, { label: "Register No.", value: "student_no" },
        { label: "Student", value: "student_name" }, { label: "Status", value: "status" },
        { label: "Attendance %", value: "attendance_percentage" },
      ]);
    } catch (issue) { setError(issue.message); }
  }

  return <>
    <Header eyebrow={audience === "admin" ? "CLUB MANAGEMENT" : "STAFF PORTAL"} title="Club Attendance" description="Create meeting sessions, mark or edit member attendance, and review attendance reports."
      action={<button className="button primary" onClick={() => setShowForm((value) => !value)}>＋ New Meeting</button>} />
    <ErrorText>{error}</ErrorText>
    <div className="classroom-filters">
      <Select label="Club for sessions" value={clubId} onChange={(value) => setClubId(value)} options={options(clubs, "id", (row) => `${row.name} · ${row.code}`)} required />
    </div>
    {showForm && <form className="panel editor club-form" onSubmit={createSession}>
      <div className="editor-title"><strong>Create meeting or activity session</strong></div>
      <div className="club-form-grid">
        <Select label="Activity (optional)" value={sessionForm.activity_id} onChange={(activity_id) => {
          const activity = activities.find((row) => String(row.id) === activity_id);
          setSessionForm((current) => ({ ...current, activity_id, name: activity?.name || current.name, session_date: activity ? dateLabel(activity.activity_date) : current.session_date }));
        }} options={options(activities)} placeholder="Standalone meeting" />
        <TextInput label="Meeting Name" value={sessionForm.name} onChange={(name) => setSessionForm({ ...sessionForm, name })} maxLength={180} required={!sessionForm.activity_id} />
        <TextInput label="Date" type="date" value={sessionForm.session_date} onChange={(session_date) => setSessionForm({ ...sessionForm, session_date })} required />
        <TextInput label="Start Time" type="time" value={sessionForm.start_time} onChange={(start_time) => setSessionForm({ ...sessionForm, start_time })} />
        <TextInput label="End Time" type="time" value={sessionForm.end_time} onChange={(end_time) => setSessionForm({ ...sessionForm, end_time })} />
      </div>
      <div className="editor-actions"><button type="button" className="button secondary" onClick={() => setShowForm(false)}>Cancel</button><button className="button primary">Create Session</button></div>
    </form>}
    <Table rows={sessions} emptyText="No club meetings or activity sessions have been created." columns={[
      { key: "session_date", label: "Date", render: (row) => dateLabel(row.session_date) },
      { key: "name", label: "Meeting / Activity" }, { key: "activity_name", label: "Related Activity" },
      { key: "start_time", label: "Time", render: (row) => `${row.start_time?.slice(0, 5) || "—"} – ${row.end_time?.slice(0, 5) || "—"}` },
      { key: "marked_count", label: "Marked" },
      { key: "mark", label: "Attendance", render: (row) => <button className="text-button" onClick={() => openRoster(row)}>Mark / Edit</button> },
    ]} />
    <Header eyebrow="REPORTS" title="Attendance Report" description="Present and On Duty count toward the percentage; Permission is excluded from the denominator." action={<button className="button secondary" onClick={exportReport}>Export CSV</button>} />
    <div className="classroom-filters">
      <Select label="Club" value={filters.club_id} onChange={(club_id) => { setFilters({ ...filters, club_id, student_id: "" }); setPage(1); }} options={options(clubs, "id", (row) => row.name)} placeholder="All clubs" />
      <TextInput label="Start Date" type="date" value={filters.start_date} onChange={(start_date) => { setFilters({ ...filters, start_date }); setPage(1); }} />
      <TextInput label="End Date" type="date" value={filters.end_date} onChange={(end_date) => { setFilters({ ...filters, end_date }); setPage(1); }} />
      <Select label="Student" value={filters.student_id} onChange={(student_id) => { setFilters({ ...filters, student_id }); setPage(1); }} options={options(filterStudents, "student_id", (row) => `${row.student_no} · ${row.name || [row.first_name, row.last_name].filter(Boolean).join(" ")}`)} placeholder={filters.club_id ? "All students" : "Choose a club first"} disabled={!filters.club_id} />
    </div>
    <Table rows={records} emptyText="No attendance records match these filters." columns={[
      { key: "session_date", label: "Date", render: (row) => dateLabel(row.session_date) },
      { key: "club_name", label: "Club" }, { key: "session_name", label: "Meeting / Activity" },
      { key: "student_no", label: "Register No." }, { key: "student_name", label: "Student" },
      { key: "status", label: "Status" }, { key: "attendance_percentage", label: "Attendance %", render: (row) => row.attendance_percentage === null ? "—" : `${row.attendance_percentage}%` },
    ]} />
    <Pagination page={page} total={total} onPage={setPage} />
    {selectedSession && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedSession(null); }}>
      <section className="modal-panel" role="dialog" aria-modal="true" aria-label="Mark club attendance">
        <div className="editor-title"><strong>{selectedSession.name} · {dateLabel(selectedSession.session_date)}</strong><button className="icon-button" onClick={() => setSelectedSession(null)} aria-label="Close">×</button></div>
        <Table rows={roster} emptyText="There are no approved members in this club." columns={[
          { key: "student_no", label: "Register No." },
          { key: "student", label: "Student", render: (row) => row.name || [row.first_name, row.last_name].filter(Boolean).join(" ") },
          { key: "status", label: "Attendance", render: (row) => <select value={row.status} onChange={(event) => setRoster((current) => current.map((item) => item.id === row.id ? { ...item, status: event.target.value } : item))}>
            {ATTENDANCE_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
          </select> },
        ]} />
        <div className="editor-actions"><button className="button secondary" onClick={() => setSelectedSession(null)}>Cancel</button><button className="button primary" onClick={saveRoster}>Save Attendance</button></div>
      </section>
    </div>}
  </>;
}

function emptyAchievement() {
  return { club_id: "", activity_id: "", title: "", description: "", category: "Participation", competition_name: "", achievement_date: "", awarding_organization: "", achievement_level: "Team", student_ids: [], status: "Pending", attachments: null };
}

export function ClubAchievementsPage({ audience = "admin" }) {
  const [clubs, setClubs] = useState([]);
  const [achievements, setAchievements] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ club_id: "", start_date: "", end_date: "", status: "" });
  const [form, setForm] = useState(emptyAchievement);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [activityOptions, setActivityOptions] = useState([]);
  const [members, setMembers] = useState([]);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const prefix = `clubs/${audience}`;
  const query = useMemo(() => queryString({ ...filters, page }), [filters, page]);
  useEffect(() => {
    let active = true;
    api(`${prefix}/clubs`).then((result) => { if (active) setClubs(result.clubs || []); }).catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [prefix]);
  useEffect(() => {
    let active = true;
    api(`${prefix}/achievements?${query}`).then((result) => {
      if (!active) return;
      setAchievements(result.achievements || []);
      setTotal(result.total || 0);
    }).catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [prefix, query, revision]);
  useEffect(() => {
    if (!form.club_id) { setActivityOptions([]); setMembers([]); return undefined; }
    let active = true;
    Promise.all([
      api(`${prefix}/activities?club_id=${encodeURIComponent(form.club_id)}&page=1`),
      api(`${prefix}/clubs/${form.club_id}/coordinators`),
    ]).then(([activitiesResult, coordinatorResult]) => {
      if (!active) return;
      setActivityOptions(activitiesResult.activities || []);
      setMembers(coordinatorResult.students || []);
    }).catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [prefix, form.club_id]);
  function startCreate() {
    setEditing(null);
    setForm({ ...emptyAchievement(), club_id: clubs[0] ? String(clubs[0].id) : "" });
    setFormOpen(true);
  }
  async function startEdit(row) {
    try {
      const result = await api(`${prefix}/achievements/${row.id}`);
      const item = result.achievement;
      setEditing(item);
      setForm({
        club_id: String(item.club_id), activity_id: item.activity_id ? String(item.activity_id) : "",
        title: item.title, description: item.description || "", category: item.category,
        competition_name: item.competition_name || "", achievement_date: dateLabel(item.achievement_date),
        awarding_organization: item.awarding_organization || "", achievement_level: item.achievement_level,
        student_ids: (item.student_ids || []).map(String), status: item.status, attachments: null,
      });
      setFormOpen(true);
    } catch (issue) { setError(issue.message); }
  }
  async function save(event) {
    event.preventDefault();
    try {
      const payload = { ...form, club_id: Number(form.club_id), activity_id: form.activity_id ? Number(form.activity_id) : null, student_ids: form.student_ids.map(Number) };
      if (!payload.attachments) delete payload.attachments;
      await send(editing ? `${prefix}/achievements/${editing.id}` : `${prefix}/achievements`, editing ? "PUT" : "POST", payload);
      setFormOpen(false);
      setEditing(null);
      setRevision((value) => value + 1);
    } catch (issue) { setError(issue.message); }
  }
  async function setApproval(row, status) {
    try {
      const result = await api(`${prefix}/achievements/${row.id}`);
      await send(`${prefix}/achievements/${row.id}`, "PUT", { ...result.achievement, status });
      setRevision((value) => value + 1);
    } catch (issue) { setError(issue.message); }
  }
  async function exportRecords() {
    try {
      const result = await api(`${prefix}/achievements?${queryString({ ...filters, export: "csv" })}`);
      exportCsv("club-achievements.csv", result.achievements || [], [
        { label: "Date", value: "achievement_date" }, { label: "Club", value: "club_name" },
        { label: "Achievement", value: "title" }, { label: "Category", value: "category" },
        { label: "Competition", value: "competition_name" }, { label: "Organization", value: "awarding_organization" },
        { label: "Level", value: "achievement_level" }, { label: "Students", value: "students" }, { label: "Status", value: "status" },
      ]);
    } catch (issue) { setError(issue.message); }
  }
  return <>
    <Header eyebrow={audience === "admin" ? "CLUB MANAGEMENT" : "STAFF PORTAL"} title="Club Achievements" description="Record club and student achievements, supporting documents, and verification status."
      action={<><button className="button secondary" onClick={exportRecords}>Export CSV</button><button className="button primary" onClick={startCreate}>＋ Add Achievement</button></>} />
    <ErrorText>{error}</ErrorText>
    {formOpen && <form className="panel editor club-form" onSubmit={save}>
      <div className="editor-title"><strong>{editing ? "Edit achievement" : "Add achievement"}</strong></div>
      <div className="club-form-grid">
        <Select label="Club" value={form.club_id} onChange={(club_id) => setForm({ ...form, club_id, activity_id: "", student_ids: [] })} required options={options(clubs, "id", (row) => `${row.name} · ${row.code}`)} />
        <Select label="Related Activity (optional)" value={form.activity_id} onChange={(activity_id) => setForm({ ...form, activity_id })} options={options(activityOptions)} placeholder="No related activity" />
        <TextInput label="Achievement Title" value={form.title} onChange={(title) => setForm({ ...form, title })} required maxLength={180} />
        <Select label="Category" value={form.category} onChange={(category) => setForm({ ...form, category })} options={ACHIEVEMENT_CATEGORIES.map((category) => ({ value: category, label: category }))} required />
        <TextInput label="Competition / Event" value={form.competition_name} onChange={(competition_name) => setForm({ ...form, competition_name })} maxLength={180} />
        <TextInput label="Achievement Date" type="date" value={form.achievement_date} onChange={(achievement_date) => setForm({ ...form, achievement_date })} required />
        <TextInput label="Awarding Organization" value={form.awarding_organization} onChange={(awarding_organization) => setForm({ ...form, awarding_organization })} maxLength={180} />
        <Select label="Achievement Level" value={form.achievement_level} onChange={(achievement_level) => setForm({ ...form, achievement_level, student_ids: [] })} options={[{ value: "Team", label: "Team" }, { value: "Individual", label: "Individual" }]} />
        <label className="field"><span>Participating Students</span><select multiple value={form.student_ids} onChange={(event) => setForm({ ...form, student_ids: Array.from(event.target.selectedOptions).map((option) => option.value) })}>
          {members.map((student) => <option key={student.id} value={String(student.id)}>{student.student_no} · {student.name || [student.first_name, student.last_name].filter(Boolean).join(" ")}</option>)}
        </select><small>{form.achievement_level === "Individual" ? "Select exactly one student." : "Select one or more approved club members."}</small></label>
        <Select label="Status" value={form.status} onChange={(status) => setForm({ ...form, status })} options={(audience === "admin" ? ["Draft", "Pending", "Published", "Rejected"] : ["Draft", "Pending"]).map((status) => ({ value: status, label: status }))} />
        <AttachmentPicker onChange={(attachments) => setForm({ ...form, attachments })} />
        <label className="field club-wide"><span>Description</span><textarea rows="4" maxLength="5000" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
      </div>
      <div className="editor-actions"><button type="button" className="button secondary" onClick={() => setFormOpen(false)}>Cancel</button><button className="button primary">Save Achievement</button></div>
    </form>}
    <div className="classroom-filters">
      <Select label="Club" value={filters.club_id} onChange={(club_id) => { setFilters({ ...filters, club_id }); setPage(1); }} options={options(clubs)} placeholder="All clubs" />
      <TextInput label="Start Date" type="date" value={filters.start_date} onChange={(start_date) => { setFilters({ ...filters, start_date }); setPage(1); }} />
      <TextInput label="End Date" type="date" value={filters.end_date} onChange={(end_date) => { setFilters({ ...filters, end_date }); setPage(1); }} />
      <Select label="Status" value={filters.status} onChange={(status) => { setFilters({ ...filters, status }); setPage(1); }} options={["Draft", "Pending", "Published", "Rejected"].map((status) => ({ value: status, label: status }))} placeholder="All statuses" />
    </div>
    <Table rows={achievements} emptyText="No achievements match these filters." columns={[
      { key: "achievement_date", label: "Date", render: (row) => dateLabel(row.achievement_date) },
      { key: "title", label: "Achievement" }, { key: "club_name", label: "Club" }, { key: "category", label: "Category" },
      { key: "students", label: "Students" }, { key: "status", label: "Status" },
      { key: "files", label: "Documents", render: (row) => <DownloadFiles audience={audience} type="achievement" recordId={row.id} /> },
      { key: "manage", label: "Manage", render: (row) => <><button className="text-button" onClick={() => startEdit(row)}>Edit</button>
        {audience === "admin" && row.status !== "Published" && <button className="text-button" onClick={() => setApproval(row, "Published")}>Publish</button>}
        {audience === "admin" && row.status !== "Rejected" && <button className="text-button danger-text" onClick={() => setApproval(row, "Rejected")}>Reject</button>}</> },
    ]} />
    <Pagination page={page} total={total} onPage={setPage} />
  </>;
}

export function StudentClubsPage({ achievementsOnly = false }) {
  const [clubs, setClubs] = useState([]);
  const [achievements, setAchievements] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [dateFilter, setDateFilter] = useState({ start_date: "", end_date: "" });
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const clubQuery = useMemo(() => queryString({ search, page }), [search, page]);
  const attendanceQuery = useMemo(() => queryString({ ...dateFilter, page: 1 }), [dateFilter]);
  useEffect(() => {
    let active = true;
    Promise.all([
      achievementsOnly ? Promise.resolve({ clubs: [], total: 0 }) : api(`clubs/student/clubs?${clubQuery}`),
      api("clubs/student/achievements?page=1"),
      achievementsOnly ? Promise.resolve({ records: [] }) : api(`clubs/student/attendance?${attendanceQuery}`),
    ]).then(([clubResult, achievementResult, attendanceResult]) => {
      if (!active) return;
      setClubs(clubResult.clubs || []);
      setTotal(clubResult.total || 0);
      setAchievements(achievementResult.achievements || []);
      setAttendance(attendanceResult.records || []);
      setError("");
    }).catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [clubQuery, attendanceQuery, revision]);
  async function join(club) {
    try {
      await send(`clubs/student/clubs/${club.id}/membership`, "POST", {});
      setRevision((value) => value + 1);
    } catch (issue) { setError(issue.message); }
  }
  return <>
    <Header eyebrow="STUDENT PORTAL" title={achievementsOnly ? "My Club Achievements" : "My Clubs"} description="Discover clubs, track membership approvals, and view your club participation." />
    <ErrorText>{error}</ErrorText>
    {!achievementsOnly && <>
      <div className="classroom-filters"><TextInput label="Search clubs" value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Name, code, category" /></div>
      <section className="club-card-grid">{clubs.map((club) => <article className="classroom-card" key={club.id}>
        {club.logo_data_url && <img className="club-card-logo" src={club.logo_data_url} alt={`${club.name} logo`} />}
        <span className="classroom-card-kicker">{club.code} · {club.category || "Club"}</span><h2>{club.name}</h2><p>{club.description || "No description provided."}</p>
        <dl><div><dt>Faculty Coordinators</dt><dd>{club.staff_coordinators || "—"}</dd></div><div><dt>Membership</dt><dd>{club.membership_status}</dd></div></dl>
        <div className="classroom-card-footer">{club.membership_status === "Approved" ? <span className="classroom-status completed">Joined</span>
          : club.membership_status === "Requested" ? <span className="classroom-status">Request Pending</span>
            : <button className="button primary" onClick={() => join(club)}>{club.membership_status === "Rejected" ? "Request Again" : "Join Club"}</button>}</div>
      </article>)}</section>
      {!clubs.length && <section className="panel"><div className="empty-state"><strong>No active clubs found</strong><p>Active clubs will appear here when available.</p></div></section>}
      <Pagination page={page} total={total} onPage={setPage} />
    </>}
    {!achievementsOnly && <Header eyebrow="MY CLUBS" title="My Attendance" description="Your attendance in club meetings and activities." />}
    {!achievementsOnly && <div className="classroom-filters">
      <TextInput label="Start Date" type="date" value={dateFilter.start_date} onChange={(start_date) => setDateFilter({ ...dateFilter, start_date })} />
      <TextInput label="End Date" type="date" value={dateFilter.end_date} onChange={(end_date) => setDateFilter({ ...dateFilter, end_date })} />
    </div>}
    {!achievementsOnly && <Table rows={attendance} emptyText="No club attendance records are available." columns={[
      { key: "session_date", label: "Date", render: (row) => dateLabel(row.session_date) },
      { key: "club_name", label: "Club" }, { key: "session_name", label: "Meeting / Activity" },
      { key: "status", label: "Status" }, { key: "attendance_percentage", label: "Attendance %", render: (row) => row.attendance_percentage === null ? "—" : `${row.attendance_percentage}%` },
    ]} />}
    <Header eyebrow="MY CLUBS" title="My Achievements" description="Published club and personal achievements." />
    <section className="club-card-grid">{achievements.map((row) => <article className="classroom-card" key={row.id}>
      <span className="classroom-card-kicker">{row.club_name} · {row.category}</span><h2>{row.title}</h2><p>{row.description || "No description provided."}</p>
      <dl><div><dt>Date</dt><dd>{dateLabel(row.achievement_date)}</dd></div><div><dt>Competition</dt><dd>{row.competition_name || "—"}</dd></div><div><dt>Awarded by</dt><dd>{row.awarding_organization || "—"}</dd></div><div><dt>Level</dt><dd>{row.achievement_level}</dd></div></dl>
      <DownloadFiles audience="student" type="achievement" recordId={row.id} />
    </article>)}</section>
    {!achievements.length && <section className="panel"><div className="empty-state"><strong>No published achievements</strong><p>Published achievements for your clubs will appear here.</p></div></section>}
  </>;
}
