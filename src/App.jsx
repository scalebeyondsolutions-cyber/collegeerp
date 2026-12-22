import { Component, useCallback, useEffect, useMemo, useState } from "react";
import { api, send, setActiveStudentContext } from "./api.js";
import {
  AllocationPage,
  ExamsPage,
  GradingSystemsPage,
  MarkSheetsPage,
  MyAttendancePage,
  StaffAttendancePage,
  StaffExamsPage,
  StudentAttendancePage,
  StudentExamsPage,
  StudentMarksheetPage,
  StaffSemesterAllocationPage,
} from "./workflows.jsx";
import { ManagementClassroomPage, StaffClassroomPage, StudentClassroomPage } from "./classroom.jsx";
import {
  AdminClubsPage,
  ClubActivitiesPage,
  ClubAttendancePage,
  ClubAchievementsPage,
  StaffClubsPage,
  StudentClubsPage,
  StudentClubActivitiesPage,
} from "./clubs.jsx";
import MessagesPage from "./messages.jsx";
import { courseLabel } from "./academic-labels.js";

function ErrorMessage({ children }) {
  return children ? <div className="alert" role="alert">{children}</div> : null;
}

class PageErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("Page render failed", error, info);
  }

  render() {
    if (this.state.error) {
      return <section className="panel"><div className="alert" role="alert">
        <strong>This page could not be displayed.</strong>
        <p>{String(this.state.error.message || this.state.error)}</p>
        <small>Open the browser console for details. You can use the menu to open another page.</small>
      </div></section>;
    }
    return this.props.children;
  }
}

function AuthScreen({ setup, onComplete }) {
  const [values, setValues] = useState({ name: "", email: "", identifier: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = setup
        ? { name: values.name, email: values.email, password: values.password }
        : { identifier: values.identifier, password: values.password };
      const { user } = await send(setup ? "auth/bootstrap" : "auth/login", "POST", body);
      onComplete(user);
    } catch (issue) {
      setError(issue.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="brand-mark">C</div>
        <p className="eyebrow">COLLEGEERP PORTAL</p>
        <h1>{setup ? "Set up your workspace" : "Welcome back"}</h1>
        <p className="muted">{setup ? "Create the first Superadmin account to get started." : "Sign in with your CollegeERP account."}</p>
        <ErrorMessage>{error}</ErrorMessage>
        <form className="form-stack" onSubmit={submit}>
          {setup && <Field label="Full name" value={values.name} onChange={(name) => setValues({ ...values, name })} required autoComplete="name" />}
          {setup
            ? <Field label="Email address" type="email" value={values.email} onChange={(email) => setValues({ ...values, email })} required autoComplete="email" />
            : <Field label="Email or username" value={values.identifier} onChange={(identifier) => setValues({ ...values, identifier })} required autoComplete="username" />}
          <Field label="Password" type="password" value={values.password} onChange={(password) => setValues({ ...values, password })} required minLength={setup ? 10 : undefined} autoComplete={setup ? "new-password" : "current-password"} />
          {setup && <p className="field-hint">Use at least 10 characters.</p>}
          <button className="button primary wide" disabled={busy}>{busy ? "Please wait…" : setup ? "Create Superadmin" : "Sign in"}</button>
        </form>
        <p className="auth-foot">Secure role-based access for your college.</p>
      </section>
    </main>
  );
}

function PasswordChange({ user, onChanged }) {
  const [values, setValues] = useState({ current_password: "", new_password: "", confirm_password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setError("");
    if (values.new_password !== values.confirm_password) {
      setError("New password and confirmation do not match.");
      return;
    }
    setBusy(true);
    try {
      await send("auth/change-password", "POST", values);
      onChanged();
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }
  return <main className="auth-page"><section className="auth-card">
    <div className="brand-mark">C</div><p className="eyebrow">FIRST SIGN-IN</p>
    <h1>Change your password</h1>
    <p className="muted">Welcome, {user.name}. Set a private password to continue.</p>
    <ErrorMessage>{error}</ErrorMessage>
    <form className="form-stack" onSubmit={submit}>
      <Field label="Temporary password" type="password" value={values.current_password} onChange={(current_password) => setValues({ ...values, current_password })} required autoComplete="current-password" />
      <Field label="New password" type="password" value={values.new_password} onChange={(new_password) => setValues({ ...values, new_password })} required minLength={10} autoComplete="new-password" />
      <Field label="Confirm new password" type="password" value={values.confirm_password} onChange={(confirm_password) => setValues({ ...values, confirm_password })} required minLength={10} autoComplete="new-password" />
      <button className="button primary wide" disabled={busy}>{busy ? "Updating…" : "Update password"}</button>
    </form>
  </section></main>;
}

function Field({ label, value, onChange, type = "text", ...props }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type={type} value={value ?? ""} onChange={(event) => onChange(event.target.value)} {...props} />
    </label>
  );
}

function SelectField({ label, value, onChange, options, placeholder = "Select an option", required = false, disabled = false }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value ?? ""} onChange={(event) => onChange(event.target.value)} required={required} disabled={disabled}>
        <option value="">{placeholder}</option>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}

function PageHeader({ eyebrow, title, description, action }) {
  return (
    <header className="page-header">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        {description && <p className="muted">{description}</p>}
      </div>
      {action}
    </header>
  );
}

function EmptyState({ title, text }) {
  return <div className="empty-state"><div className="empty-icon">◇</div><strong>{title}</strong><p>{text}</p></div>;
}

function DataTable({ columns, rows, onEdit, onDelete, emptyText = "No records to show yet." }) {
  if (!rows.length) return <EmptyState title="Nothing here yet" text={emptyText} />;
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}{(onEdit || onDelete) && <th className="actions-heading">Actions</th>}</tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {columns.map((column) => <td key={column.key}>{column.render ? column.render(row) : (row[column.key] || "—")}</td>)}
              {(onEdit || onDelete) && <td className="row-actions">
                {onEdit && <button className="text-button" onClick={() => onEdit(row)}>Edit</button>}
                {onDelete && <button className="text-button danger-text" onClick={() => onDelete(row)}>Delete</button>}
              </td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Editor({ title, children, onSubmit, onCancel, saveLabel = "Save changes", busy = false }) {
  return (
    <form className="editor" onSubmit={onSubmit}>
      <div className="editor-title"><strong>{title}</strong><button type="button" className="icon-button" aria-label="Close editor" onClick={onCancel}>×</button></div>
      <div className="editor-fields">{children}</div>
      <div className="editor-actions"><button type="button" className="button secondary" onClick={onCancel}>Cancel</button><button className="button primary" disabled={busy}>{busy ? "Saving…" : saveLabel}</button></div>
    </form>
  );
}

function Modal({ title, onClose, children }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <section className="modal-panel" role="dialog" aria-modal="true" aria-label={title}>
      <div className="editor-title"><strong>{title}</strong><button type="button" className="icon-button" aria-label="Close dialog" onClick={onClose}>×</button></div>
      {children}
    </section>
  </div>;
}

function useRecords(path, key, enabled = true) {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const result = await api(path);
      setRows(result[key] || []);
      setError("");
    } catch (issue) {
      setError(issue.message);
    } finally {
      setLoading(false);
    }
  }, [path, key, enabled]);
  useEffect(() => { reload(); }, [reload]);
  return { rows, setRows, error, setError, loading, reload };
}

function RolesPage() {
  const { rows: roles, error, setError, loading, reload } = useRecords("roles", "roles");
  const { rows: pages } = useRecords("pages", "pages");
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: "", description: "", page_ids: [] });

  function startEdit(role = null) {
    setEditing(role || {});
    setForm(role ? { ...role, page_ids: role.page_ids || [], landing_page_id: role.landing_page_id || "" }
      : { name: "", description: "", page_ids: [], landing_page_id: "" });
    setError("");
  }
  function togglePage(pageId) {
    const hasPage = form.page_ids.includes(pageId);
    setForm({
      ...form,
      page_ids: hasPage ? form.page_ids.filter((id) => id !== pageId) : [...form.page_ids, pageId],
      landing_page_id: hasPage && Number(form.landing_page_id) === Number(pageId) ? "" : form.landing_page_id,
    });
  }
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await send(editing?.id ? `roles/${editing.id}` : "roles", editing?.id ? "PUT" : "POST", {
        ...form, landing_page_id: form.landing_page_id ? Number(form.landing_page_id) : null,
      });
      setEditing(null);
      await reload();
    } catch (issue) {
      setError(issue.message);
    } finally {
      setBusy(false);
    }
  }
  async function remove(role) {
    if (!window.confirm(`Delete the ${role.name} role?`)) return;
    try {
      await send(`roles/${role.id}`, "DELETE");
      await reload();
    } catch (issue) { setError(issue.message); }
  }

  return (
    <>
      <PageHeader eyebrow="SYSTEM SETTINGS" title="Roles" description="Create roles and choose which pages each role can access." action={<button className="button primary" onClick={() => startEdit()}>＋ New role</button>} />
      <ErrorMessage>{error}</ErrorMessage>
      {editing && <Editor title={editing.id ? `Edit ${editing.name}` : "Create role"} onSubmit={submit} onCancel={() => setEditing(null)} busy={busy} saveLabel={editing.id ? "Save role" : "Create role"}>
        <Field label="Role name" value={form.name} onChange={(name) => setForm({ ...form, name })} required maxLength={80} />
        <Field label="Description" value={form.description} onChange={(description) => setForm({ ...form, description })} />
        <SelectField label="Landing Page" value={form.landing_page_id} onChange={(landing_page_id) => setForm({ ...form, landing_page_id })} options={pages.filter((page) => form.page_ids.includes(Number(page.id))).map((page) => ({ value: page.id, label: `${page.module_name} · ${page.name}` }))} placeholder="Overview" />
        <div className="permission-field"><span className="field-label">Page access</span>
          {pages.map((page) => <label className="check-row" key={page.id}><input type="checkbox" checked={form.page_ids.includes(page.id)} onChange={() => togglePage(page.id)} /><span>{page.module_name} <b>·</b> {page.name}</span></label>)}
          {!pages.length && <p className="field-hint">Create pages under Master Data before assigning access.</p>}
        </div>
      </Editor>}
      <section className="panel">
        {loading ? <p className="loading">Loading roles…</p> : <DataTable columns={[
          { key: "name", label: "Role" },
          { key: "description", label: "Description" },
          { key: "page_ids", label: "Pages", render: (row) => row.is_system_admin ? "All pages" : row.page_ids.length },
        ]} rows={roles} onEdit={startEdit} onDelete={(role) => !role.is_system_admin && remove(role)} />}
      </section>
    </>
  );
}

function UsersPage({ currentUser }) {
  const { rows: users, error, setError, loading, reload } = useRecords("users", "users");
  const { rows: roles } = useRecords("roles", "roles");
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({});
  function startEdit(user = null) {
    setEditing(user || {});
    setForm(user ? { ...user, password: "" } : { name: "", username: "", email: "", password: "", role_id: "", is_active: true });
    setError("");
  }
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const body = { ...form, role_id: Number(form.role_id), is_active: Boolean(form.is_active) };
      if (editing?.id && !body.password) delete body.password;
      await send(editing?.id ? `users/${editing.id}` : "users", editing?.id ? "PUT" : "POST", body);
      setEditing(null);
      await reload();
    } catch (issue) {
      setError(issue.message);
    } finally {
      setBusy(false);
    }
  }
  async function remove(user) {
    if (!window.confirm(`Delete ${user.name}'s account?`)) return;
    try { await send(`users/${user.id}`, "DELETE"); await reload(); }
    catch (issue) { setError(issue.message); }
  }
  return (
    <>
      <PageHeader eyebrow="SYSTEM SETTINGS" title="Users" description="Manage staff accounts and their assigned roles." action={<button className="button primary" onClick={() => startEdit()}>＋ New user</button>} />
      <ErrorMessage>{error}</ErrorMessage>
      {editing && <Editor title={editing.id ? `Edit ${editing.name}` : "Create user"} onSubmit={submit} onCancel={() => setEditing(null)} busy={busy} saveLabel={editing.id ? "Save user" : "Create user"}>
        <Field label="Full name" value={form.name} onChange={(name) => setForm({ ...form, name })} required />
        <Field label="Username (optional)" value={form.username} onChange={(username) => setForm({ ...form, username })} />
        <Field label="Email (optional)" type="email" value={form.email} onChange={(email) => setForm({ ...form, email })} />
        <p className="field-hint">Enter an email address or username so the user can sign in.</p>
        <Field label={editing?.id ? "New password (optional)" : "Temporary password"} type="password" value={form.password} onChange={(password) => setForm({ ...form, password })} required={!editing?.id} minLength={10} autoComplete="new-password" />
        <SelectField label="Role" value={form.role_id} onChange={(role_id) => setForm({ ...form, role_id })} options={roles.map((role) => ({ value: role.id, label: role.name }))} />
        <label className="check-row"><input type="checkbox" checked={form.is_active !== false} onChange={(event) => setForm({ ...form, is_active: event.target.checked })} /><span>Account active</span></label>
      </Editor>}
      <section className="panel">
        {loading ? <p className="loading">Loading users…</p> : <DataTable columns={[
          { key: "name", label: "Name" }, { key: "username", label: "Username" }, { key: "email", label: "Email" }, { key: "role_name", label: "Role" },
          { key: "is_active", label: "Status", render: (row) => <span className={`status ${row.is_active ? "active" : "inactive"}`}>{row.is_active ? "Active" : "Inactive"}</span> },
        ]} rows={users} onEdit={startEdit} onDelete={(user) => Number(user.id) !== Number(currentUser.id) && remove(user)} />}
      </section>
    </>
  );
}

function MasterDataPage() {
  const { rows, error, loading, reload } = useRecords("meta-data", "meta_data");
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: "" });
  const [valuesMeta, setValuesMeta] = useState(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  function startEdit(row = null) {
    setEditing(row || {});
    setForm({ name: row?.name || "" });
    setIssue("");
  }
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setIssue("");
    try {
      await send(editing?.id ? `meta-data/${editing.id}` : "meta-data", editing?.id ? "PUT" : "POST", form);
      setEditing(null);
      await reload();
    } catch (errorValue) { setIssue(errorValue.message); }
    finally { setBusy(false); }
  }
  async function remove(row) {
    if (!window.confirm(`Delete ${row.name} and its values?`)) return;
    try { await send(`meta-data/${row.id}`, "DELETE"); await reload(); }
    catch (errorValue) { setIssue(errorValue.message); }
  }
  return (
    <>
      <PageHeader eyebrow="SYSTEM SETTINGS" title="Master Data" description="Manage reusable dropdown values used throughout the application." action={<button className="button primary" onClick={() => startEdit()}>＋ Add Master Data</button>} />
      <ErrorMessage>{issue || error}</ErrorMessage>
      <section className="panel">{loading ? <p className="loading">Loading metadata…</p> : <DataTable columns={[
        { key: "name", label: "Master Data" },
        { key: "value_count", label: "Values", render: (row) => <button className="text-button" title="Manage values" aria-label={`Manage ${row.name} values`} onClick={() => setValuesMeta(row)}>◉ {row.value_count}</button> },
      ]} rows={rows} onEdit={startEdit} onDelete={remove} emptyText="No metadata is available." />}</section>
      {editing !== null && <Modal title={editing.id ? "Edit Master Data" : "Add Master Data"} onClose={() => setEditing(null)}>
        <form className="modal-form" onSubmit={submit}>
          <ErrorMessage>{issue}</ErrorMessage>
          <Field label="Master Data" value={form.name} onChange={(name) => setForm({ name })} required maxLength={120} />
          <div className="editor-actions"><button type="button" className="button secondary" onClick={() => setEditing(null)}>Cancel</button><button className="button primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button></div>
        </form>
      </Modal>}
      {valuesMeta && <MetadataValuesDialog metadata={valuesMeta} onClose={() => setValuesMeta(null)} onChanged={reload} />}
    </>
  );
}

function MetadataValuesDialog({ metadata, onClose, onChanged }) {
  const [values, setValues] = useState([]);
  const [form, setForm] = useState({ code: "", name: "", sequence_order: 0, is_active: true });
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const result = await api(`meta-data/${metadata.id}/values`);
      setValues(result.values || []);
      setError("");
    } catch (issueValue) { setError(issueValue.message); }
  }, [metadata.id]);
  useEffect(() => { load(); }, [load]);
  function edit(row = null) {
    setEditing(row || {});
    setForm(row ? { ...row } : { code: "", name: "", sequence_order: 0, is_active: true });
  }
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await send(
        editing?.id ? `meta-data/${metadata.id}/values/${editing.id}` : `meta-data/${metadata.id}/values`,
        editing?.id ? "PUT" : "POST",
        { ...form, sequence_order: Number(form.sequence_order) || 0, is_active: Boolean(form.is_active) },
      );
      setEditing(null);
      await load();
      onChanged();
    } catch (issueValue) { setError(issueValue.message); }
    finally { setBusy(false); }
  }
  async function remove(row) {
    if (!window.confirm(`Delete ${row.name}?`)) return;
    try { await send(`meta-data/${metadata.id}/values/${row.id}`, "DELETE"); await load(); onChanged(); }
    catch (issueValue) { setError(issueValue.message); }
  }
  return <Modal title={`${metadata.name} values`} onClose={onClose}>
    <ErrorMessage>{error}</ErrorMessage>
    <div className="modal-toolbar"><button className="button primary" onClick={() => edit()}>＋ Add value</button></div>
    {editing !== null && <form className="modal-form" onSubmit={submit}>
      <Field label="Value code" value={form.code} onChange={(code) => setForm({ ...form, code })} required />
      <Field label="Value name" value={form.name} onChange={(name) => setForm({ ...form, name })} required />
      <Field label="Sequence Order" type="number" value={form.sequence_order} onChange={(sequence_order) => setForm({ ...form, sequence_order })} />
      <label className="check-row"><input type="checkbox" checked={form.is_active !== false} onChange={(event) => setForm({ ...form, is_active: event.target.checked })} /><span>Is Active</span></label>
      <div className="editor-actions"><button type="button" className="button secondary" onClick={() => setEditing(null)}>Cancel</button><button className="button primary" disabled={busy}>{busy ? "Saving…" : "Save value"}</button></div>
    </form>}
    <DataTable columns={[
      { key: "code", label: "Value Code" }, { key: "name", label: "Value Name" },
      { key: "sequence_order", label: "Sequence Order" },
      { key: "is_active", label: "Is Active", render: (row) => row.is_active ? "Yes" : "No" },
    ]} rows={values} onEdit={edit} onDelete={remove} emptyText="Add values to make them available in dropdowns." />
  </Modal>;
}

const CATALOG_CONFIG = {
  departments: { title: "Departments", description: "Maintain academic and non-academic departments.", columns: [["name", "Department Name"], ["type", "Type"], ["is_active", "Status"]] },
  courses: { title: "Courses", description: "Maintain courses and their academic departments.", columns: [["name", "Course Name"], ["department_name", "Department"], ["code", "Code"], ["is_active", "Status"]] },
  degrees: { title: "Degrees", description: "Maintain degrees offered for each course.", columns: [["name", "Degree"], ["course_name", "Course"], ["is_active", "Status"]] },
  years: { title: "Year", description: "Configure years for course degrees.", columns: [["name", "Year"], ["course_name", "Course"], ["degree_name", "Degree"], ["is_active", "Status"]] },
  semesters: { title: "Semester", description: "Configure semesters for each course year.", columns: [["course_name", "Course"], ["degree_name", "Degree"], ["year_name", "Year"], ["name", "Semester"], ["is_active", "Status"]] },
  "academic-years": { title: "Academic Year", description: "Choose one current academic year; it is the default across attendance and allocation screens.", columns: [["code", "Code"], ["name", "Academic Year"], ["start_date", "Start Date"], ["end_date", "End Date"], ["is_current", "Current"], ["is_active", "Is Active"]] },
  "academic-batches": { title: "Academic Batch", description: "Manage academic batches.", columns: [["code", "Code"], ["name", "Academic Batch"], ["is_active", "Is Active"]] },
  regulations: { title: "Regulation", description: "Manage academic regulations.", columns: [["code", "Code"], ["name", "Regulation"], ["is_active", "Is Active"]] },
  holidays: { title: "Holidays", description: "Manage college holidays.", columns: [["code", "Code"], ["name", "Holiday"], ["holiday_date", "Date"], ["is_active", "Is Active"]] },
  subjects: { title: "Subjects", description: "Manage subjects, types, syllabus, and regulations.", columns: [["code", "Subject Code"], ["name", "Subject Name"], ["subject_type_name", "Type"], ["regulation_name", "Regulation"], ["is_active", "Is Active"]] },
};

function SemesterSubjectsPage({ semester, onBack }) {
  const years = useRecords("academic/academic-years?options=1", "academic-years");
  const [academicYearId, setAcademicYearId] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const subjects = useRecords(
    `academic/semester-subjects?semester_id=${semester.id}&academic_year_id=${academicYearId}`,
    "subjects",
    Boolean(academicYearId),
  );
  useEffect(() => {
    if (academicYearId || !years.rows.length) return;
    const activeYear = years.rows.find((row) => row.is_current) || years.rows.find((row) => row.is_active) || years.rows[0];
    setAcademicYearId(String(activeYear.id));
  }, [academicYearId, years.rows]);
  useEffect(() => {
    setSelectedIds(subjects.rows.filter((row) => Number(row.is_selected) === 1).map((row) => Number(row.id)));
  }, [subjects.rows]);
  async function save(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await send("academic/semester-subjects", "POST", {
        academic_year_id: Number(academicYearId),
        semester_id: Number(semester.id),
        subject_ids: selectedIds,
      });
      setError("Subjects saved for this semester and academic year.");
      await subjects.reload();
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }
  return <>
    <PageHeader eyebrow="APP SETTINGS" title="Manage Semester Subjects" description={`${semester.course_name} · ${semester.degree_name} · ${semester.year_name} · ${semester.name}`} action={<button className="button secondary" onClick={onBack}>Back to semesters</button>} />
    <ErrorMessage>{error || years.error || subjects.error}</ErrorMessage>
    <div className="workflow-filter">
      <SelectField label="Academic Year" value={academicYearId} onChange={(value) => { setAcademicYearId(value); setError(""); }} options={years.rows.map((row) => ({ value: row.id, label: `${row.name}${row.is_current ? " (Current)" : ""}` }))} required />
    </div>
    <form onSubmit={save}>
      <section className="panel">
        {subjects.loading ? <p className="loading">Loading subjects…</p> : subjects.error
          ? <EmptyState title="Subjects could not be loaded" text="Retry by selecting the academic year again." />
          : !subjects.rows.length
          ? <EmptyState title="No subjects available" text="Add active subjects under App Settings → Subjects before allocating them." />
          : <DataTable columns={[
            { key: "code", label: "Subject Code" },
            { key: "name", label: "Subject Name" },
            { key: "regulation_name", label: "Regulation" },
            { key: "selected", label: "Select", render: (row) => <input
              type="checkbox"
              aria-label={`Select ${row.code} ${row.name}`}
              checked={selectedIds.includes(Number(row.id))}
              onChange={(event) => setSelectedIds((current) => event.target.checked
                ? [...current, Number(row.id)]
                : current.filter((id) => id !== Number(row.id)))}
            /> },
          ]} rows={subjects.rows} />}
      </section>
      <div className="attendance-submit"><button className="button primary" disabled={busy || subjects.loading || Boolean(subjects.error) || !academicYearId}>{busy ? "Saving…" : "Save Subjects"}</button></div>
    </form>
  </>;
}

function StaffSubjectsPage({ staffMember, onBack }) {
  const years = useRecords("academic/academic-years?options=1", "academic-years");
  const [academicYearId, setAcademicYearId] = useState("");
  const [selectedSubjects, setSelectedSubjects] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const subjects = useRecords(
    `academic/staff-subjects?staff_id=${staffMember.id}&academic_year_id=${academicYearId}`,
    "subjects",
    Boolean(academicYearId),
  );
  useEffect(() => {
    if (academicYearId || !years.rows.length) return;
    const activeYear = years.rows.find((row) => row.is_current) || years.rows.find((row) => row.is_active) || years.rows[0];
    setAcademicYearId(String(activeYear.id));
  }, [academicYearId, years.rows]);
  useEffect(() => {
    setSelectedSubjects(subjects.rows.filter((row) => Number(row.is_selected) === 1).map((row) => ({
      semester_id: Number(row.semester_id),
      subject_id: Number(row.subject_id),
    })));
  }, [subjects.rows]);
  function isSelected(row) {
    return selectedSubjects.some((item) => Number(item.semester_id) === Number(row.semester_id)
      && Number(item.subject_id) === Number(row.subject_id));
  }
  function toggleSubject(row, checked) {
    const pair = { semester_id: Number(row.semester_id), subject_id: Number(row.subject_id) };
    setSelectedSubjects((current) => checked
      ? [...current, pair]
      : current.filter((item) => item.semester_id !== pair.semester_id || item.subject_id !== pair.subject_id));
  }
  async function save(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await send("academic/staff-subjects", "POST", {
        academic_year_id: Number(academicYearId),
        staff_id: Number(staffMember.id),
        subjects: selectedSubjects,
      });
      setError("Subjects saved for this staff member.");
      await subjects.reload();
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }
  const name = [staffMember.first_name, staffMember.last_name].filter(Boolean).join(" ");
  return <>
    <PageHeader eyebrow="APP SETTINGS · STAFF" title="Manage Staff Subjects" description={`Assign semester subjects to ${name} (${staffMember.employee_no}).`} action={<button className="button secondary" onClick={onBack}>Back to staff</button>} />
    <ErrorMessage>{error || years.error || subjects.error}</ErrorMessage>
    <div className="workflow-filter">
      <SelectField label="Academic Year" value={academicYearId} onChange={(value) => { setAcademicYearId(value); setError(""); }} options={years.rows.map((row) => ({ value: row.id, label: `${row.name}${row.is_current ? " (Current)" : ""}` }))} required />
    </div>
    <form onSubmit={save}>
      <section className="panel">
        {subjects.loading ? <p className="loading">Loading semester subjects…</p> : subjects.error
          ? <EmptyState title="Semester subjects could not be loaded" text="Retry by selecting the academic year again." />
          : !subjects.rows.length
          ? <EmptyState title="No semester subjects available" text="Allocate subjects to semesters for this academic year first." />
          : <DataTable columns={[
            { key: "course_name", label: "Course" },
            { key: "degree_name", label: "Degree" },
            { key: "year_name", label: "Year" },
            { key: "semester_name", label: "Semester" },
            { key: "subject_code", label: "Subject Code" },
            { key: "subject_name", label: "Subject Name" },
            { key: "regulation_name", label: "Regulation" },
            { key: "selected", label: "Assign", render: (row) => <input
              type="checkbox"
              aria-label={`Assign ${row.subject_code} ${row.subject_name} to ${name}`}
              checked={isSelected(row)}
              onChange={(event) => toggleSubject(row, event.target.checked)}
            /> },
          ]} rows={subjects.rows.map((row) => ({ ...row, id: `${row.semester_id}-${row.subject_id}` }))} />}
      </section>
      <div className="attendance-submit"><button className="button primary" disabled={busy || subjects.loading || Boolean(subjects.error) || !academicYearId}>{busy ? "Saving…" : "Save Subjects"}</button></div>
    </form>
  </>;
}

function StaffSubjectDirectoryPage() {
  const [managingStaff, setManagingStaff] = useState(null);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const data = usePagedRows("academic/staff", "staff", query, page);
  if (managingStaff) {
    return <StaffSubjectsPage staffMember={managingStaff} onBack={() => setManagingStaff(null)} />;
  }
  return <>
    <PageHeader eyebrow="APP SETTINGS" title="Staff Subject Allocation" description="Choose a staff member to manage their semester subject assignments." />
    <ErrorMessage>{data.error}</ErrorMessage>
    <SearchPagination search={search} setSearch={setSearch} onSearch={(event) => {
      event.preventDefault();
      setPage(1);
      setQuery(search);
    }} page={page} total={data.total} onPage={setPage} />
    <section className="panel">{data.loading ? <p className="loading">Loading staff…</p> : <DataTable columns={[
      { key: "employee_no", label: "Staff ID" },
      { key: "display_name", label: "Staff Name" },
      { key: "department_name", label: "Department" },
      { key: "manage_subjects", label: "Manage Subjects", render: (row) => <button className="text-button" onClick={() => setManagingStaff(row)}>Manage Subjects</button> },
    ]} rows={data.rows} emptyText="Add staff profiles before assigning subjects." />}</section>
  </>;
}

function CatalogPage({ resource }) {
  const config = CATALOG_CONFIG[resource];
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const [managingSemester, setManagingSemester] = useState(null);
  const [form, setForm] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const data = usePagedRows(`academic/${resource}`, resource, query, page);
  const departments = useRecords("academic/departments?options=1", "departments", resource === "courses" || resource === "students");
  const courses = useRecords("academic/courses?options=1", "courses", ["degrees", "years", "semesters"].includes(resource));
  const degrees = useRecords(`academic/degrees?options=1${form.course_id ? `&course_id=${form.course_id}` : ""}`, "degrees", ["years", "semesters"].includes(resource));
  const years = useRecords(`academic/years?options=1${form.course_id ? `&course_id=${form.course_id}` : ""}`, "years", resource === "semesters");
  const regulations = useRecords("academic/regulations?options=1", "regulations", resource === "subjects");
  const [subjectTypes, setSubjectTypes] = useState([]);
  useEffect(() => {
    if (resource !== "subjects") return;
    let active = true;
    api("meta-data").then(async (result) => {
      const type = (result.meta_data || []).find((item) => item.name === "Subject Type");
      if (!type) return [];
      const valueResult = await api(`meta-data/${type.id}/values`);
      return valueResult.values || [];
    }).then((items) => { if (active) setSubjectTypes(items); })
      .catch((issueValue) => { if (active) setError(issueValue.message); });
    return () => { active = false; };
  }, [resource]);

  function startEdit(row = null) {
    setEditing(row || {});
    const base = resource === "departments" ? { name: "", type: "Academic", is_active: true }
      : resource === "courses" ? { code: "", name: "", department_id: "", description: "", is_active: true }
      : resource === "degrees" ? { name: "", course_id: "", is_active: true }
      : resource === "years" ? { name: "", course_id: "", degree_id: "", is_active: true }
      : resource === "semesters" ? { name: "", course_id: "", degree_id: "", year_id: "", is_active: true }
      : resource === "academic-years" ? { code: "", name: "", start_date: "", end_date: "", is_active: true, is_current: false }
      : resource === "holidays" ? { code: "", name: "", holiday_date: "", is_active: true }
      : resource === "subjects" ? { code: "", name: "", subject_type_id: "", regulation_id: "", syllabus: "", is_active: true }
      : { code: "", name: "", is_active: true };
    setForm({ ...base, ...(row || {}) });
    setError("");
  }
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const body = { ...form, is_active: Boolean(form.is_active) };
    for (const key of ["department_id", "course_id", "degree_id", "year_id", "subject_type_id", "regulation_id"]) {
      if (body[key] === "") body[key] = null;
      else if (body[key]) body[key] = Number(body[key]);
    }
    try {
      await send(editing?.id ? `academic/${resource}/${editing.id}` : `academic/${resource}`, editing?.id ? "PUT" : "POST", body);
      setEditing(null);
      await data.reload();
    } catch (issueValue) { setError(issueValue.message); }
    finally { setBusy(false); }
  }
  async function remove(row) {
    if (!window.confirm(`Delete ${row.name}?`)) return;
    try { await send(`academic/${resource}/${row.id}`, "DELETE"); await data.reload(); }
    catch (issueValue) { setError(issueValue.message); }
  }
  function textField(key, label, type = "text", required = false) {
    return <Field key={key} label={label} type={type} value={form[key] ?? ""} onChange={(value) => setForm({ ...form, [key]: value })} required={required} />;
  }
  function selectField(key, label, options, required = false, onChange = null, optionLabel = null) {
    return <SelectField key={key} label={label} value={form[key] ?? ""} onChange={(value) => {
      setForm({ ...form, [key]: value, ...(onChange || {}) });
    }} options={options.map((item) => ({ value: item.id, label: optionLabel ? optionLabel(item) : item.name }))} required={required} />;
  }
  const academicDepartments = departments.rows.filter((department) => department.type === "Academic");
  const columns = config.columns.map(([key, label]) => ({
    key, label,
    render: key === "is_active" || key === "is_current" ? (row) => <span className={`status ${row[key] ? "active" : "inactive"}`}>{row[key] ? "Yes" : "No"}</span> : undefined,
  }));
  if (resource === "semesters" && managingSemester) {
    return <SemesterSubjectsPage semester={managingSemester} onBack={() => setManagingSemester(null)} />;
  }
  if (resource === "semesters") {
    columns.push({
      key: "manage_subjects",
      label: "Manage Subjects",
      render: (row) => <button className="text-button" onClick={() => setManagingSemester(row)}>Manage Subjects</button>,
    });
  }
  return <>
    <PageHeader eyebrow="APP SETTINGS" title={config.title} description={config.description} action={<button className="button primary" onClick={() => startEdit()}>＋ Add {config.title.replace(/s$/, "")}</button>} />
    <ErrorMessage>{error || data.error || departments.error || courses.error || degrees.error || years.error || regulations.error}</ErrorMessage>
    <SearchPagination search={search} setSearch={setSearch} onSearch={(event) => { event.preventDefault(); setPage(1); setQuery(search); }} page={page} total={data.total} onPage={setPage} />
    <section className="panel">{data.loading ? <p className="loading">Loading {config.title.toLowerCase()}…</p> : <DataTable columns={columns} rows={data.rows} onEdit={startEdit} onDelete={remove} />}</section>
    {editing !== null && <Modal title={`${editing.id ? "Edit" : "Add"} ${config.title.replace(/s$/, "")}`} onClose={() => setEditing(null)}>
      <form className="modal-form" onSubmit={submit}>
        {resource === "departments" && <>
          {textField("name", "Department Name", "text", true)}
          <SelectField label="Type" value={form.type} onChange={(type) => setForm({ ...form, type })} options={[{ value: "Academic", label: "Academic" }, { value: "Non Academic", label: "Non Academic" }]} />
        </>}
        {resource === "courses" && <>
          {textField("name", "Course Name", "text", true)}
          {textField("code", "Course Code", "text", true)}
          {selectField("department_id", "Academic Department", academicDepartments, true)}
          <label className="field"><span>Description</span><textarea value={form.description || ""} onChange={(event) => setForm({ ...form, description: event.target.value })} rows="3" /></label>
        </>}
        {resource === "degrees" && <>
          {selectField("course_id", "Course", courses.rows, true, null, courseLabel)}
          {textField("name", "Degree", "text", true)}
        </>}
        {resource === "years" && <>
          {selectField("course_id", "Course", courses.rows, true, { degree_id: "" }, courseLabel)}
          {selectField("degree_id", "Degree", degrees.rows.filter((item) => Number(item.course_id) === Number(form.course_id)), true)}
          {textField("name", "Year", "text", true)}
        </>}
        {resource === "semesters" && <>
          {selectField("course_id", "Course", courses.rows, true, { degree_id: "", year_id: "" }, courseLabel)}
          {selectField("degree_id", "Degree", degrees.rows.filter((item) => Number(item.course_id) === Number(form.course_id)), true, { year_id: "" })}
          {selectField("year_id", "Year", years.rows.filter((item) => Number(item.course_id) === Number(form.course_id) && Number(item.degree_id) === Number(form.degree_id)), true)}
          {textField("name", "Semester", "text", true)}
        </>}
        {["academic-years", "academic-batches", "regulations", "holidays"].includes(resource) && <>
          {textField("code", "Code", "text", true)}
          {textField("name", resource === "academic-years" ? "Academic Year" : resource === "academic-batches" ? "Academic Batch" : resource === "regulations" ? "Regulation" : "Holiday", "text", true)}
          {resource === "academic-years" && <>{textField("start_date", "Start Date", "date", true)}{textField("end_date", "End Date", "date", true)}</>}
          {resource === "academic-years" && <label className="check-row"><input type="checkbox" checked={Boolean(form.is_current)} onChange={(event) => setForm({ ...form, is_current: event.target.checked })} /><span>Current Academic Year (only one per college)</span></label>}
          {resource === "holidays" && textField("holiday_date", "Date", "date", true)}
        </>}
        {resource === "subjects" && <>
          {textField("code", "Subject Code", "text", true)}
          {textField("name", "Subject Name", "text", true)}
          {selectField("subject_type_id", "Type", subjectTypes)}
          {selectField("regulation_id", "Regulation", regulations.rows)}
          <label className="field"><span>Syllabus</span><textarea value={form.syllabus || ""} onChange={(event) => setForm({ ...form, syllabus: event.target.value })} rows="5" required /></label>
        </>}
        <label className="check-row"><input type="checkbox" checked={form.is_active !== false} onChange={(event) => setForm({ ...form, is_active: event.target.checked })} /><span>Is Active</span></label>
        <div className="editor-actions"><button type="button" className="button secondary" onClick={() => setEditing(null)}>Cancel</button><button className="button primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button></div>
      </form>
    </Modal>}
  </>;
}

function CoursePage() {
  const { rows, error, setError, loading, reload } = useRecords("courses", "courses");
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  function startEdit(row = null) { setEditing(row || {}); setForm(row ? { ...row } : { code: "", name: "", description: "" }); setError(""); }
  async function submit(event) {
    event.preventDefault(); setBusy(true);
    try { await send(editing?.id ? `courses/${editing.id}` : "courses", editing?.id ? "PUT" : "POST", form); setEditing(null); await reload(); }
    catch (issue) { setError(issue.message); } finally { setBusy(false); }
  }
  async function remove(row) {
    if (!window.confirm(`Delete course ${row.name}? Students assigned to it will remain without a course.`)) return;
    try { await send(`courses/${row.id}`, "DELETE"); await reload(); } catch (issue) { setError(issue.message); }
  }
  return <>
    <PageHeader eyebrow="APP SETTINGS" title="Courses" description="Maintain the courses available for student enrollment." action={<button className="button primary" onClick={() => startEdit()}>＋ Add course</button>} />
    <ErrorMessage>{error}</ErrorMessage>
    {editing && <Editor title={editing.id ? "Edit course" : "Add course"} onSubmit={submit} onCancel={() => setEditing(null)} busy={busy} saveLabel="Save course">
      <Field label="Course code" value={form.code} onChange={(code) => setForm({ ...form, code })} required />
      <Field label="Course name" value={form.name} onChange={(name) => setForm({ ...form, name })} required />
      <label className="field"><span>Description</span><textarea value={form.description ?? ""} onChange={(event) => setForm({ ...form, description: event.target.value })} rows="3" /></label>
    </Editor>}
    <section className="panel">{loading ? <p className="loading">Loading courses…</p> : <DataTable columns={[
      { key: "code", label: "Code" }, { key: "name", label: "Course" }, { key: "description", label: "Description" },
    ]} rows={rows} onEdit={startEdit} onDelete={remove} emptyText="Add a course before enrolling students." />}</section>
  </>;
}

function StudentPage({ addOnly = false }) {
  const { rows: students, error, setError, loading, reload } = useRecords("students", "students", !addOnly);
  const { rows: courses } = useRecords("courses", "courses");
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  function startEdit(student = null) {
    setEditing(student || {});
    setForm(student ? { ...student, course_id: student.course_id || "", email: student.email || "" } : { student_no: "", name: "", email: "", class_name: "", section: "", course_id: "", status: "Active" });
    setError("");
  }
  async function submit(event) {
    event.preventDefault(); setBusy(true);
    try {
      const body = { ...form, course_id: form.course_id ? Number(form.course_id) : null };
      await send(editing?.id ? `students/${editing.id}` : "students", editing?.id ? "PUT" : "POST", body);
      setEditing(null); await reload();
    } catch (issue) { setError(issue.message); } finally { setBusy(false); }
  }
  async function remove(student) {
    if (!window.confirm(`Delete student ${student.name}?`)) return;
    try { await send(`students/${student.id}`, "DELETE"); await reload(); } catch (issue) { setError(issue.message); }
  }
  const formOpen = editing !== null;
  return <>
    <PageHeader eyebrow="STUDENTS" title={addOnly ? "Add Student" : "Students"} description={addOnly ? "Register a student and assign a course." : "View and maintain student records."} action={!addOnly && <button className="button primary" onClick={() => startEdit()}>＋ Add student</button>} />
    <ErrorMessage>{error}</ErrorMessage>
    {(addOnly || formOpen) && <Editor title={editing?.id ? "Edit student" : "Student details"} onSubmit={submit} onCancel={() => setEditing(null)} busy={busy} saveLabel={editing?.id ? "Save student" : "Add student"}>
      <Field label="Student ID" value={form.student_no} onChange={(student_no) => setForm({ ...form, student_no })} required />
      <Field label="Full name" value={form.name} onChange={(name) => setForm({ ...form, name })} required />
      <Field label="Email" type="email" value={form.email} onChange={(email) => setForm({ ...form, email })} />
      <Field label="Class" value={form.class_name} onChange={(class_name) => setForm({ ...form, class_name })} />
      <Field label="Section" value={form.section} onChange={(section) => setForm({ ...form, section })} />
      <SelectField label="Course" value={form.course_id} onChange={(course_id) => setForm({ ...form, course_id })} options={courses.map((course) => ({ value: course.id, label: courseLabel(course) }))} placeholder="No course assigned" />
      <SelectField label="Status" value={form.status} onChange={(status) => setForm({ ...form, status })} options={[{ value: "Active", label: "Active" }, { value: "Inactive", label: "Inactive" }]} />
    </Editor>}
    {!addOnly && <section className="panel">{loading ? <p className="loading">Loading students…</p> : <DataTable columns={[
      { key: "student_no", label: "Student ID" }, { key: "name", label: "Student" }, { key: "email", label: "Email" }, { key: "class_name", label: "Class" }, { key: "section", label: "Section" }, { key: "course_name", label: "Course" },
      { key: "status", label: "Status", render: (row) => <span className={`status ${row.status === "Active" ? "active" : "inactive"}`}>{row.status}</span> },
    ]} rows={students} onEdit={startEdit} onDelete={remove} emptyText="Student records will appear here." />}</section>}
  </>;
}

function MetadataSelect({ label, metadataName, value, onChange }) {
  const { rows } = useRecords(`academic/options/meta-values?name=${encodeURIComponent(metadataName)}`, "values");
  return <SelectField label={label} value={value ?? ""} onChange={onChange} options={rows.map((row) => ({ value: row.id, label: row.name }))} />;
}

function RoleSelect({ value, onChange, label = "Role" }) {
  const { rows } = useRecords("academic/options/roles", "roles");
  return <SelectField label={label} value={value ?? ""} onChange={onChange} options={rows.map((row) => ({ value: row.id, label: row.name }))} />;
}

function ImageField({ value, onChange }) {
  return <LogoField label="Image (File Upload)" value={value} onChange={onChange} />;
}

function StaffRelatedRecords({ staffId }) {
  const [tab, setTab] = useState("experience");
  const [rows, setRows] = useState([]);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const endpoint = `academic/staff/${staffId}/${tab}`;
  const load = useCallback(async () => {
    try { const result = await api(endpoint); setRows(result[tab] || []); setError(""); }
    catch (issue) { setError(issue.message); }
  }, [endpoint, tab]);
  useEffect(() => { load(); }, [load]);
  function startEdit(row = null) {
    setEditing(row || {});
    setForm(row ? { ...row } : tab === "experience"
      ? { from_date: "", to_date: "", worked_institution: "", total_experience_year: 0, designation: "" }
      : { course_degree: "", year_of_completion: "", percentage: "", studied_institution: "" });
  }
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await send(editing?.id ? `${endpoint}/${editing.id}` : endpoint, editing?.id ? "PUT" : "POST", form);
      setEditing(null);
      await load();
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }
  async function remove(row) {
    if (!window.confirm("Delete this record?")) return;
    try { await send(`${endpoint}/${row.id}`, "DELETE"); await load(); }
    catch (issue) { setError(issue.message); }
  }
  const experienceColumns = [
    { key: "from_date", label: "From Date" }, { key: "to_date", label: "To Date" },
    { key: "worked_institution", label: "Worked Institution" },
    { key: "total_experience_year", label: "Total Experience Year" }, { key: "designation", label: "Designation" },
  ];
  const educationColumns = [
    { key: "course_degree", label: "Course / Degree" }, { key: "year_of_completion", label: "Year of Completion" },
    { key: "percentage", label: "Percentage" }, { key: "studied_institution", label: "Studied Institution" },
  ];
  return <section className="panel profile-related">
    <div className="tabs">
      <button className={tab === "experience" ? "selected" : ""} onClick={() => { setTab("experience"); setEditing(null); }}>Experience</button>
      <button className={tab === "education" ? "selected" : ""} onClick={() => { setTab("education"); setEditing(null); }}>Education</button>
    </div>
    <ErrorMessage>{error}</ErrorMessage>
    <div className="modal-toolbar"><button className="button primary" onClick={() => startEdit()}>＋ Add {tab}</button></div>
    {editing !== null && <form className="modal-form related-form" onSubmit={submit}>
      {tab === "experience" ? <>
        <Field label="From Date" type="date" value={form.from_date || ""} onChange={(from_date) => setForm({ ...form, from_date })} required />
        <Field label="To Date" type="date" value={form.to_date || ""} onChange={(to_date) => setForm({ ...form, to_date })} />
        <Field label="Worked Institution" value={form.worked_institution || ""} onChange={(worked_institution) => setForm({ ...form, worked_institution })} required />
        <Field label="Total Experience Year" type="number" step="0.01" min="0" value={form.total_experience_year || 0} onChange={(total_experience_year) => setForm({ ...form, total_experience_year })} />
        <Field label="Designation" value={form.designation || ""} onChange={(designation) => setForm({ ...form, designation })} required />
      </> : <>
        <Field label="Course / Degree" value={form.course_degree || ""} onChange={(course_degree) => setForm({ ...form, course_degree })} required />
        <Field label="Year of Completion" type="number" min="1900" max="2200" value={form.year_of_completion || ""} onChange={(year_of_completion) => setForm({ ...form, year_of_completion })} />
        <Field label="Percentage" type="number" min="0" max="100" step="0.01" value={form.percentage ?? ""} onChange={(percentage) => setForm({ ...form, percentage })} />
        <Field label="Studied Institution" value={form.studied_institution || ""} onChange={(studied_institution) => setForm({ ...form, studied_institution })} required />
      </>}
      <div className="editor-actions"><button type="button" className="button secondary" onClick={() => setEditing(null)}>Cancel</button><button className="button primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button></div>
    </form>}
    <DataTable columns={tab === "experience" ? experienceColumns : educationColumns} rows={rows} onEdit={startEdit} onDelete={remove} />
  </section>;
}

function ProfileForm({ kind, initial, onSave, onCancel, busy, error, setError }) {
  const staff = kind === "staff";
  const [form, setForm] = useState(() => ({
    ...initial,
    is_active: initial?.is_active ?? (initial?.status !== "Inactive"),
    is_student_portal: initial?.is_student_portal ?? false,
    is_parent_portal: initial?.is_parent_portal ?? false,
    link_existing: Boolean(initial?.parent_user_id),
    linked_user_id: initial?.parent_user_id || "",
  }));
  const [userSearch, setUserSearch] = useState("");
  const users = useRecords(`academic/options/users?search=${encodeURIComponent(userSearch)}`, "users", !staff);
  const departments = useRecords("academic/departments?options=1", "departments", true);
  const courses = useRecords("academic/courses?options=1", "courses", !staff);
  const degrees = useRecords(`academic/degrees?options=1${form.course_id ? `&course_id=${form.course_id}` : ""}`, "degrees", !staff);
  const years = useRecords(`academic/years?options=1${form.course_id ? `&course_id=${form.course_id}` : ""}`, "years", !staff);
  const semesters = useRecords(`academic/semesters?options=1${form.course_id ? `&course_id=${form.course_id}` : ""}`, "semesters", !staff);
  const academicYears = useRecords("academic/academic-years?options=1", "academic-years", !staff);
  const batches = useRecords("academic/academic-batches?options=1", "academic-batches", !staff);
  const regulations = useRecords("academic/regulations?options=1", "regulations", !staff);
  const staffOptions = useRecords("academic/options/staff", "staff", staff);
  function update(key, value) { setForm((current) => ({ ...current, [key]: value })); }
  function text(key, label, type = "text", required = false, extra = {}) {
    const raw = form[key];
    const value = type === "date" && raw ? String(raw).slice(0, 10) : raw ?? "";
    return <Field key={key} label={label} type={type} value={value} onChange={(value) => update(key, value)} required={required} {...extra} />;
  }
  function metadata(key, label, metaName) {
    return <MetadataSelect key={key} label={label} metadataName={metaName} value={form[key] ?? ""} onChange={(value) => update(key, value)} />;
  }
  function academic(key, label, resource, rows, filter = "") {
    return <SelectField key={key} label={label} value={form[key] ?? ""} onChange={(value) => update(key, value)} options={rows.map((row) => ({ value: row.id, label: row.name }))} placeholder={filter ? "Select the parent item first" : "Select an option"} />;
  }
  const relevantStaff = staffOptions.rows.filter((row) => !form.id || Number(row.id) !== Number(form.id));
  async function submit(event) {
    event.preventDefault();
    setError("");
    const body = { ...form, is_active: Boolean(form.is_active) };
    if (!staff) {
      body.linked_user_id = form.link_existing ? form.linked_user_id || null : null;
      for (const key of ["student_role_id", "parent_role_id"]) body[key] = form[key] ? Number(form[key]) : null;
    }
    await onSave(body);
  }
  const title = staff ? (form.id ? "Edit Staff" : "Add Staff") : (form.id ? "Edit Student" : "Add Student");
  return <>
    <PageHeader eyebrow={staff ? "STAFF" : "STUDENTS"} title={title} description={staff ? "Enter the staff member's details and login settings." : "Enter student, family, academic, and portal information."} />
    <ErrorMessage>{error || departments.error || courses.error || degrees.error || years.error || semesters.error || academicYears.error || batches.error || regulations.error}</ErrorMessage>
    <form className="editor resource-editor profile-editor" onSubmit={submit}>
      {!staff && <h2 className="form-section-title">Basic Details</h2>}
      <div className="profile-fields">
        {staff ? <>
          {metadata("title_id", "Title", "Title")}
          {text("first_name", "First Name", "text", true)}
          {text("last_name", "Last Name")}
          {metadata("gender_id", "Gender", "Gender")}
          {text("date_of_birth", "Date Of Birth", "date")}
          {metadata("religion_id", "Religion", "Religion")}
          {metadata("category_id", "Category", "Category")}
          {metadata("marital_status_id", "Marital Status", "Maritial Status")}
          {text("mobile_no", "Mobile No", "tel")}
          {text("email", "Email", "email")}
          {metadata("blood_group_id", "Blood Group", "Blood Group")}
          {metadata("employee_category_id", "Employee Category", "Employee Category")}
          {text("joining_date", "Joining Date", "date")}
          <SelectField label="Department" value={form.department_id ?? ""} onChange={(value) => update("department_id", value)} options={departments.rows.map((row) => ({ value: row.id, label: row.name }))} />
          {metadata("designation_id", "Designation", "Designation")}
          {metadata("employment_status_id", "Employment Status", "Employment Status")}
          {metadata("mode_of_employment_id", "Mode Of Employment", "Mode of Employment")}
          <SelectField label="Reporting To" value={form.reporting_to ?? ""} onChange={(value) => update("reporting_to", value)} options={relevantStaff.map((row) => ({ value: row.id, label: `${row.first_name} ${row.last_name} (${row.employee_no})` }))} />
          {text("aadhaar_no", "Aadhar")}
          {text("pan_code", "PAN Code")}
          {text("bank_name", "Bank Name")}
          {text("bank_account", "Bank Account")}
          {text("ifsc_code", "IFSC Code")}
          {text("employee_no", "Employee No", "text", true)}
          {text("login_id", "Login ID", "text", Boolean(form.is_login_access))}
          {form.is_login_access && <>
            <Field label={form.id ? "New Password (optional)" : "Password"} type="password" value={form.password || ""} onChange={(password) => update("password", password)} required={!form.id} minLength={10} autoComplete="new-password" />
            <RoleSelect value={form.role_id} onChange={(role_id) => update("role_id", role_id)} />
          </>}
          {text("relieving_date", "Relieving Date", "date")}
          <label className="field"><span>Termination Reason</span><textarea value={form.termination_reason || ""} onChange={(event) => update("termination_reason", event.target.value)} rows="2" /></label>
          <label className="check-row"><input type="checkbox" checked={Boolean(form.is_reporting_person)} onChange={(event) => update("is_reporting_person", event.target.checked)} /><span>Is Reporting Person</span></label>
          <label className="check-row"><input type="checkbox" checked={Boolean(form.is_login_access)} onChange={(event) => update("is_login_access", event.target.checked)} /><span>Is Login Access</span></label>
          <label className="check-row"><input type="checkbox" checked={form.is_active !== false} onChange={(event) => update("is_active", event.target.checked)} /><span>Is Active</span></label>
          <ImageField value={form.image_data_url} onChange={(image_data_url) => update("image_data_url", image_data_url)} />
        </> : <>
          {metadata("title_id", "Title", "Title")}
          {text("first_name", "First Name", "text", true)}
          {text("last_name", "Last Name")}
          {text("student_no", "Student ID", "text", true)}
          {text("roll_no", "Roll No")}
          {text("registration_no", "Registration No")}
          {metadata("gender_id", "Gender", "Gender")}
          {text("mobile_no", "Mobile No", "tel")}
          {text("email", "Email", "email")}
          {text("date_of_birth", "Date Of Birth", "date")}
          {metadata("admission_category_id", "Admission Category", "Admission Category")}
          {text("nationality", "Nationality")}
          {text("aadhaar_no", "Aadhaar No")}
          {metadata("religion_id", "Religion", "Religion")}
          {metadata("community_id", "Community", "Community")}
          {text("caste", "Caste")}
          {metadata("student_type_id", "Student Type", "Student Type")}
          <label className="field"><span>Address</span><textarea value={form.address || ""} onChange={(event) => update("address", event.target.value)} rows="2" /></label>
          {text("country", "Country")}
          {text("state", "State")}
          {text("district", "District")}
          {text("city", "City")}
          {metadata("blood_group_id", "Blood Group", "Blood Group")}
        </>}
      </div>
      {!staff && <>
        <h2 className="form-section-title">Parent Details</h2>
        <div className="profile-fields">
          {text("father_name", "Father Name")}{text("father_mobile_no", "Father Mobile No", "tel")}{text("father_email", "Father Email", "email")}
          {text("father_education", "Father Education")}{text("father_profession", "Father Profession")}{metadata("father_blood_group_id", "Father Blood Group", "Blood Group")}
          {text("mother_name", "Mother Name")}{text("mother_mobile_no", "Mother Mobile No", "tel")}{text("mother_email", "Mother Email", "email")}
          {text("mother_education", "Mother Education")}{text("mother_profession", "Mother Profession")}{metadata("mother_blood_group_id", "Mother Blood Group", "Blood Group")}
          {text("guardian_name", "Guardian Name")}{text("guardian_mobile_no", "Guardian Mobile No", "tel")}{text("guardian_email", "Guardian Email", "email")}
        </div>
        <h2 className="form-section-title">Academic Details</h2>
        <div className="profile-fields">
          {academic("admission_year_id", "Admission Year", "academic-years", academicYears.rows)}
          {academic("academic_batch_id", "Academic Batch", "academic-batches", batches.rows)}
          {academic("regulation_id", "Regulation", "regulations", regulations.rows)}
          {academic("academic_year_id", "Academic Year", "academic-years", academicYears.rows)}
          <SelectField label="Department" value={form.department_id ?? ""} onChange={(value) => setForm({ ...form, department_id: value, course_id: "", degree_id: "", course_year_id: "", semester_id: "" })} options={departments.rows.filter((row) => row.type === "Academic").map((row) => ({ value: row.id, label: row.name }))} />
          <SelectField label="Course" value={form.course_id ?? ""} onChange={(value) => setForm({ ...form, course_id: value, degree_id: "", course_year_id: "", semester_id: "" })} options={courses.rows.filter((row) => Number(row.department_id) === Number(form.department_id)).map((row) => ({ value: row.id, label: courseLabel(row) }))} />
          <SelectField label="Degree" value={form.degree_id ?? ""} onChange={(value) => setForm({ ...form, degree_id: value, course_year_id: "", semester_id: "" })} options={degrees.rows.filter((row) => Number(row.course_id) === Number(form.course_id)).map((row) => ({ value: row.id, label: row.name }))} />
          <SelectField label="Year" value={form.course_year_id ?? ""} onChange={(value) => setForm({ ...form, course_year_id: value, semester_id: "" })} options={years.rows.filter((row) => Number(row.degree_id) === Number(form.degree_id)).map((row) => ({ value: row.id, label: row.name }))} />
          <SelectField label="Semester" value={form.semester_id ?? ""} onChange={(value) => update("semester_id", value)} options={semesters.rows.filter((row) => Number(row.year_id) === Number(form.course_year_id)).map((row) => ({ value: row.id, label: row.name }))} />
          {text("date_of_enrollment", "Date Of Enrollment", "date")}
          {metadata("admission_status_id", "Admission Status", "Admission Status")}
          {metadata("fee_category_id", "Fee Category", "Fee Category")}
          {text("university_register_no", "University Register No")}{text("college_enrollment_no", "College Enrollment No")}
        </div>
        <h2 className="form-section-title">Login Details</h2>
        <div className="profile-fields">
          <label className="check-row"><input type="checkbox" checked={Boolean(form.is_parent_portal)} onChange={(event) => update("is_parent_portal", event.target.checked)} /><span>Is Parent Portal</span></label>
          <label className="check-row"><input type="checkbox" checked={Boolean(form.is_student_portal)} onChange={(event) => update("is_student_portal", event.target.checked)} /><span>Is Student Portal</span></label>
          <label className="check-row"><input type="checkbox" checked={Boolean(form.link_existing)} onChange={(event) => setForm({
            ...form,
            link_existing: event.target.checked,
            ...(event.target.checked
              ? { is_parent_portal: true }
              : { linked_user_id: "", parent_user_id: null }),
          })} /><span>Link with Existing ID</span></label>
          {form.is_parent_portal && form.link_existing && <>
            <Field label="Search existing user" value={userSearch} onChange={setUserSearch} placeholder="Name, login ID, or email" />
            <SelectField label="Link Existing ID" value={form.linked_user_id || ""} onChange={(linked_user_id) => {
              const selected = users.rows.find((row) => Number(row.id) === Number(linked_user_id));
              setForm({ ...form, linked_user_id, parent_login_id: selected?.username || "" });
            }} options={[
              ...users.rows.map((row) => ({ value: row.id, label: `${row.name} · ${row.username || row.email || row.id}` })),
              ...(form.linked_user_id && !users.rows.some((row) => Number(row.id) === Number(form.linked_user_id))
                ? [{ value: form.linked_user_id, label: `${form.parent_user_name || "Linked user"} · ${form.parent_login_id || form.parent_user_email || form.linked_user_id}` }]
                : []),
            ]} />
            <Field label="Parent ID" value={form.parent_login_id || ""} onChange={() => {}} disabled />
            <Field label="Parent Password" type="password" value="" onChange={() => {}} disabled />
          </>}
          {form.is_parent_portal && !form.link_existing && <>
            <Field label="Parent ID" value={form.parent_login_id || ""} onChange={(parent_login_id) => update("parent_login_id", parent_login_id)} required={!form.parent_user_id} />
            <Field label={form.id ? "Parent Password (leave blank to keep)" : "Parent Password"} type="password" value={form.parent_password || ""} onChange={(parent_password) => update("parent_password", parent_password)} required={!form.id} minLength={10} />
            <RoleSelect label="Parent Role" value={form.parent_role_id} onChange={(parent_role_id) => update("parent_role_id", parent_role_id)} />
          </>}
          {form.is_student_portal && <>
            <Field label="Student Login ID" value={form.student_login_id || ""} onChange={(student_login_id) => update("student_login_id", student_login_id)} required />
            <Field label={form.id ? "Student Password (leave blank to keep)" : "Student Password"} type="password" value={form.student_password || ""} onChange={(student_password) => update("student_password", student_password)} required={!form.id} minLength={10} />
            <RoleSelect label="Student Role" value={form.student_role_id} onChange={(student_role_id) => update("student_role_id", student_role_id)} />
          </>}
          <label className="check-row"><input type="checkbox" checked={form.status !== "Inactive"} onChange={(event) => update("status", event.target.checked ? "Active" : "Inactive")} /><span>Is Active</span></label>
          <label className="check-row"><input type="checkbox" checked={Boolean(form.is_hostel)} onChange={(event) => update("is_hostel", event.target.checked)} /><span>Is Hostel</span></label>
          <label className="check-row"><input type="checkbox" checked={Boolean(form.is_transport)} onChange={(event) => update("is_transport", event.target.checked)} /><span>Is Transport</span></label>
          <ImageField value={form.image_data_url} onChange={(image_data_url) => update("image_data_url", image_data_url)} />
        </div>
      </>}
      <div className="editor-actions"><button type="button" className="button secondary" onClick={onCancel}>Cancel</button><button className="button primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button></div>
    </form>
  </>;
}

function ProfilePage({ kind, addOnly = false, onNavigate }) {
  const isStaff = kind === "staff";
  const resource = isStaff ? "academic/staff" : "academic/students";
  const key = isStaff ? "staff" : "students";
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(addOnly ? {} : null);
  const [managingStaff, setManagingStaff] = useState(null);
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const data = usePagedRows(resource, key, query, page);
  function edit(row = {}) {
    setEditing(!isStaff && !row.first_name ? { ...row, first_name: row.name || "" } : row);
    setFormError("");
  }
  async function save(form) {
    setBusy(true);
    setFormError("");
    try {
      const method = editing?.id ? "PUT" : "POST";
      await send(editing?.id ? `${resource}/${editing.id}` : resource, method, form);
      if (addOnly) {
        onNavigate(isStaff ? "staffs" : "student");
      } else {
        setEditing(null);
        onNavigate(isStaff ? "staffs" : "student");
        await data.reload();
      }
    } catch (issue) { setFormError(issue.message); }
    finally { setBusy(false); }
  }
  async function remove(row) {
    if (!window.confirm(`Delete ${row.display_name || row.name || row.employee_no || row.student_no}?`)) return;
    try { await send(`${resource}/${row.id}`, "DELETE"); await data.reload(); }
    catch (issue) { setFormError(issue.message); }
  }
  if (isStaff && managingStaff) {
    return <StaffSubjectsPage staffMember={managingStaff} onBack={() => setManagingStaff(null)} />;
  }
  if (editing !== null) {
    return <>
      <ProfileForm kind={kind} initial={editing} onSave={save} onCancel={() => {
        if (addOnly) onNavigate(isStaff ? "staffs" : "student");
        else setEditing(null);
      }} busy={busy} error={formError} setError={setFormError} />
      {isStaff && editing.id && <StaffRelatedRecords staffId={editing.id} />}
    </>;
  }
  const columns = isStaff ? [
    { key: "employee_no", label: "Staff ID" }, { key: "display_name", label: "Staff Name" },
    { key: "department_name", label: "Department" },
    { key: "manage_subjects", label: "Manage Subjects", render: (row) => <button className="text-button" onClick={() => setManagingStaff(row)}>Manage Subjects</button> },
  ] : [
    { key: "student_no", label: "Student ID" }, { key: "display_name", label: "Student" },
    { key: "academic_program", label: "Course - Degree - Year", render: (row) => [row.course_name, row.degree_name, row.year_name].filter(Boolean).join(" - ") || "—" },
    { key: "mobile_no", label: "Mobile No" },
  ];
  return <>
    <PageHeader eyebrow={isStaff ? "STAFF" : "STUDENTS"} title={isStaff ? "Staff" : "Students"} description={isStaff ? "Manage staff profiles and portal access." : "Search and maintain student profiles."} action={<button className="button primary" onClick={() => onNavigate(isStaff ? "add-staff" : "add-student")}>＋ Add {isStaff ? "Staff" : "Student"}</button>} />
    <ErrorMessage>{formError || data.error}</ErrorMessage>
    <div className="list-toolbar">
      <form className="search-form" onSubmit={(event) => { event.preventDefault(); setPage(1); setQuery(search); }}>
        <input aria-label={isStaff ? "Search staff" : "Search students"} placeholder={isStaff ? "Search staff no, name, phone, email…" : "Search name, phone, email, register no, student ID…"} value={search} onChange={(event) => setSearch(event.target.value)} />
        <button className="button secondary">Search</button>
      </form>
      <div className="pagination">
        <span>{data.total ? `${(page - 1) * 25 + 1}–${Math.min(page * 25, data.total)} of ${data.total}` : "0 records"}</span>
        <button className="button secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {page} of {Math.max(1, Math.ceil(data.total / 25))}</span>
        <button className="button secondary" disabled={page >= Math.ceil(data.total / 25)} onClick={() => setPage(page + 1)}>Next</button>
      </div>
    </div>
    <section className="panel">{data.loading ? <p className="loading">Loading {isStaff ? "staff" : "students"}…</p> : <DataTable columns={columns} rows={data.rows} onEdit={edit} onDelete={remove} />}</section>
  </>;
}

function ViewStudentsPage() {
  const [options, setOptions] = useState({ academic_years: [], courses: [], degrees: [], years: [], semesters: [] });
  const [filters, setFilters] = useState({
    academic_year_id: "", course_id: "", degree_id: "", year_id: "", semester_id: "",
  });
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [students, setStudents] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [detailTab, setDetailTab] = useState("attendance");
  const [dashboard, setDashboard] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

  useEffect(() => {
    let active = true;
    api("academic/students/view-options")
      .then((result) => { if (active) setOptions(result); })
      .catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ view: "1", page: String(page), page_size: "30" });
    if (query) params.set("search", query);
    for (const [field, value] of Object.entries(filters)) {
      if (value) params.set(field, value);
    }
    setLoading(true);
    api(`academic/students?${params}`)
      .then((result) => {
        if (!active) return;
        setStudents(result.students || []);
        setTotal(Number(result.total) || 0);
        setError("");
      })
      .catch((issue) => { if (active) setError(issue.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [filters, page, query]);

  useEffect(() => {
    if (!selectedId) {
      setDashboard(null);
      setDetailError("");
      return undefined;
    }
    let active = true;
    setDashboard(null);
    setDetailLoading(true);
    setDetailError("");
    api(`academic/students/${selectedId}/dashboard`)
      .then((result) => { if (active) setDashboard(result); })
      .catch((issue) => { if (active) setDetailError(issue.message); })
      .finally(() => { if (active) setDetailLoading(false); });
    return () => { active = false; };
  }, [selectedId]);

  function updateFilter(field, value) {
    setFilters((current) => {
      const next = { ...current, [field]: value };
      if (field === "course_id") Object.assign(next, { degree_id: "", year_id: "", semester_id: "" });
      if (field === "degree_id") Object.assign(next, { year_id: "", semester_id: "" });
      if (field === "year_id") next.semester_id = "";
      return next;
    });
    setPage(1);
  }

  if (selectedId) {
    const student = dashboard?.student;
    const details = student ? [
      ["Student ID", student.student_no], ["Roll No", student.roll_no], ["Registration No", student.registration_no],
      ["Name", [student.title_name, student.first_name, student.last_name].filter(Boolean).join(" ") || student.name],
      ["Gender", student.gender_name], ["Date Of Birth", student.date_of_birth], ["Mobile No", student.mobile_no],
      ["Email", student.email], ["Admission Category", student.admission_category_name], ["Nationality", student.nationality],
      ["Aadhaar No", student.aadhaar_no], ["Religion", student.religion_name], ["Community", student.community_name],
      ["Caste", student.caste], ["Student Type", student.student_type_name], ["Blood Group", student.blood_group_name],
      ["Address", student.address], ["Country", student.country], ["State", student.state], ["District", student.district],
      ["City", student.city], ["Academic Year", student.academic_year_name], ["Department", student.department_name],
      ["Course", student.course_name], ["Degree", student.degree_name], ["Year", student.year_name],
      ["Semester", student.semester_name], ["Date Of Enrollment", student.date_of_enrollment],
      ["Admission Status", student.admission_status_name], ["Fee Category", student.fee_category_name],
      ["University Register No", student.university_register_no], ["College Enrollment No", student.college_enrollment_no],
      ["Parent Login", student.parent_user_name], ["Parent Login ID", student.parent_login_id],
      ["Father", student.father_name], ["Father Mobile", student.father_mobile_no], ["Father Email", student.father_email],
      ["Mother", student.mother_name], ["Mother Mobile", student.mother_mobile_no], ["Mother Email", student.mother_email],
      ["Guardian", student.guardian_name], ["Guardian Mobile", student.guardian_mobile_no], ["Guardian Email", student.guardian_email],
      ["Status", student.status], ["Hostel", student.is_hostel ? "Yes" : "No"], ["Transport", student.is_transport ? "Yes" : "No"],
    ] : [];
    return <>
      <PageHeader eyebrow="STUDENT PROFILE" title={student ? `${student.first_name || student.name} ${student.last_name || ""}`.trim() : "Student details"} description={student ? `Student ID ${student.student_no}` : "Loading the selected student profile."} action={<button className="button secondary" onClick={() => { setSelectedId(null); setDetailTab("attendance"); }}>← Back to students</button>} />
      <ErrorMessage>{detailError}</ErrorMessage>
      {detailLoading && <section className="panel"><p className="loading">Loading student details…</p></section>}
      {student && <>
        <section className="panel student-detail-identity">
          {student.image_data_url ? <img src={student.image_data_url} alt="" /> : <span className="student-card-avatar">{(student.first_name || student.name || "?").slice(0, 1).toUpperCase()}</span>}
          <div><h2>{[student.title_name, student.first_name, student.last_name].filter(Boolean).join(" ") || student.name}</h2><p>{[student.course_name, student.degree_name, student.year_name, student.semester_name].filter(Boolean).join(" - ") || "Academic details not assigned"}</p></div>
        </section>
        <section className="panel student-detail-section">
          <h2>Student Information</h2>
          <dl className="student-detail-fields">{details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value === null || value === undefined || value === "" ? "—" : String(value)}</dd></div>)}</dl>
        </section>
        <div className="student-detail-tabs" role="tablist" aria-label="Student activity details">
          {[["attendance", "Attendance"], ["clubs", "Club Activities"], ["marksheet", "Marksheet"]].map(([tab, label]) => <button
            type="button" role="tab" aria-selected={detailTab === tab} className={detailTab === tab ? "active" : ""}
            key={tab} onClick={() => setDetailTab(tab)}
          >{label}</button>)}
        </div>
        {detailTab === "marksheet" && <section className="panel student-detail-section" role="tabpanel">
          <h2>Marksheet</h2>
          <DataTable columns={[
            { key: "exam_name", label: "Exam" }, { key: "academic_year_name", label: "Academic Year" },
            { key: "subject_name", label: "Subject" }, { key: "exam_date", label: "Date" },
            { key: "score", label: "Score", render: (row) => row.score ?? row.grade_name ?? "—" },
            { key: "total_marks", label: "Maximum Mark" }, { key: "result", label: "Result" },
            { key: "remarks", label: "Remarks" },
          ]} rows={dashboard?.marks || []} emptyText="No published marks are available for this student." />
        </section>}
        {detailTab === "attendance" && <section className="panel student-detail-section" role="tabpanel">
          <h2>Attendance <span className="muted">(most recent 30 marked days)</span></h2>
          <p className="student-attendance-summary">
            Attendance percentage: <strong>{dashboard?.attendance_summary?.percentage ?? 0}%</strong>
            <span>{dashboard?.attendance_summary?.attended_days ?? 0} of {dashboard?.attendance_summary?.total_days ?? 0} marked days</span>
          </p>
          <DataTable columns={[
            { key: "attendance_date", label: "Date" }, { key: "status", label: "Attendance" },
          ]} rows={dashboard?.attendance || []} emptyText="No attendance has been marked for this student." />
        </section>}
        {detailTab === "clubs" && <section className="panel student-detail-section" role="tabpanel">
          <h2>Club Activities &amp; Achievements</h2>
          {dashboard?.club_activities?.configured
            ? <DataTable columns={[
              { key: "activity_name", label: "Activity" }, { key: "club_name", label: "Club" },
              { key: "activity_type", label: "Type" }, { key: "activity_date", label: "Date" },
              { key: "venue", label: "Venue" }, { key: "registration_status", label: "Registration" },
            ]} rows={dashboard.club_activities.records} emptyText="No club activities found." />
            : <p className="muted">Club activity records are not configured in this workspace yet.</p>}
          <h3 className="student-detail-subheading">Achievements</h3>
          {dashboard?.club_achievements?.configured
            ? <DataTable columns={[
              { key: "title", label: "Achievement" }, { key: "club_name", label: "Club" },
              { key: "category", label: "Category" }, { key: "competition_name", label: "Competition" },
              { key: "achievement_date", label: "Date" }, { key: "awarding_organization", label: "Awarded By" },
            ]} rows={dashboard.club_achievements.records} emptyText="No club achievements found." />
            : <p className="muted">Club achievement records are not configured in this workspace yet.</p>}
        </section>}
        <section className="panel student-detail-section">
          <h2>Fees</h2>
          {dashboard?.fees?.configured
            ? <DataTable columns={[{ key: "fee_name", label: "Fee" }]} rows={dashboard.fees.records} emptyText="No fee records found." />
            : <p className="muted">Fee records are not configured in this workspace yet.</p>}
        </section>
        <section className="panel student-detail-section">
          <h2>Linked Siblings</h2>
          {!dashboard?.siblings?.length
            ? <p className="muted">No other student profiles are linked to this parent login.</p>
            : <div className="student-sibling-grid">{dashboard.siblings.map((sibling) => <button className="student-sibling-card" key={sibling.id} onClick={() => setSelectedId(sibling.id)}>
              {sibling.image_data_url ? <img src={sibling.image_data_url} alt="" /> : <span className="student-card-avatar">{(sibling.first_name || sibling.name || "?").slice(0, 1).toUpperCase()}</span>}
              <span><strong>{[sibling.first_name, sibling.last_name].filter(Boolean).join(" ") || sibling.name}</strong><small>{sibling.student_no}</small><small>{[sibling.course_name, sibling.degree_name, sibling.year_name, sibling.semester_name].filter(Boolean).join(" - ") || "Academic details not assigned"}</small></span>
            </button>)}</div>}
        </section>
      </>}
    </>;
  }

  const pageSize = 30;
  const degreeOptions = options.degrees.filter((row) => !filters.course_id || String(row.course_id) === filters.course_id);
  const yearOptions = options.years.filter((row) =>
    (!filters.course_id || String(row.course_id) === filters.course_id)
    && (!filters.degree_id || String(row.degree_id) === filters.degree_id));
  const semesterOptions = options.semesters.filter((row) =>
    (!filters.course_id || String(row.course_id) === filters.course_id)
    && (!filters.degree_id || String(row.degree_id) === filters.degree_id)
    && (!filters.year_id || String(row.year_id) === filters.year_id));
  return <>
    <PageHeader eyebrow="STUDENTS" title="View Students" description="Browse student profiles, academic details, attendance, marks, and linked siblings." />
    <ErrorMessage>{error}</ErrorMessage>
    <div className="student-view-filters">
      <SelectField label="Academic Year" value={filters.academic_year_id} onChange={(value) => updateFilter("academic_year_id", value)} options={options.academic_years.map((row) => ({ value: row.id, label: row.name }))} />
      <SelectField label="Course" value={filters.course_id} onChange={(value) => updateFilter("course_id", value)} options={options.courses.map((row) => ({ value: row.id, label: courseLabel(row) }))} />
      <SelectField label="Degree" value={filters.degree_id} onChange={(value) => updateFilter("degree_id", value)} options={degreeOptions.map((row) => ({ value: row.id, label: row.name }))} />
      <SelectField label="Year" value={filters.year_id} onChange={(value) => updateFilter("year_id", value)} options={yearOptions.map((row) => ({ value: row.id, label: row.name }))} />
      <SelectField label="Semester" value={filters.semester_id} onChange={(value) => updateFilter("semester_id", value)} options={semesterOptions.map((row) => ({ value: row.id, label: row.name }))} />
    </div>
    <div className="list-toolbar student-view-toolbar">
      <form className="search-form" onSubmit={(event) => { event.preventDefault(); setPage(1); setQuery(search.trim()); }}>
        <input aria-label="Search students" placeholder="Search student ID, name, mobile, or parent mobile…" value={search} onChange={(event) => setSearch(event.target.value)} />
        <button className="button secondary">Search</button>
      </form>
      <span className="muted">{total ? `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total} students` : "0 students"}</span>
    </div>
    {loading
      ? <section className="panel"><p className="loading">Loading students…</p></section>
      : students.length
        ? <section className="student-view-grid">{students.map((student) => <button className="student-view-card" key={student.id} onClick={() => setSelectedId(student.id)}>
          {student.image_data_url ? <img src={student.image_data_url} alt="" /> : <span className="student-card-avatar">{(student.first_name || student.name || "?").slice(0, 1).toUpperCase()}</span>}
          <span className="student-view-card-details">
            <strong>{[student.first_name, student.last_name].filter(Boolean).join(" ") || student.name}</strong>
            <small>ID: {student.student_no}</small>
            <small>{[student.course_name, student.degree_name, student.year_name, student.semester_name].filter(Boolean).join(" - ") || "Academic details not assigned"}</small>
          </span>
        </button>)}</section>
        : <section className="panel"><div className="empty-state"><strong>No students found</strong><p>Adjust your filters or search terms and try again.</p></div></section>}
    <div className="pagination student-view-pagination">
      <button className="button secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
      <span>Page {page} of {Math.max(1, Math.ceil(total / pageSize))}</span>
      <button className="button secondary" disabled={page >= Math.ceil(total / pageSize)} onClick={() => setPage(page + 1)}>Next</button>
    </div>
  </>;
}

function LogoField({ value, onChange, label = "Logo - File Upload" }) {
  const [error, setError] = useState("");
  function chooseFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024) {
      setError("Choose a PNG, JPEG, or WebP image smaller than 2 MB.");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setError("");
      onChange(reader.result);
    };
    reader.onerror = () => setError("The selected logo could not be read.");
    reader.readAsDataURL(file);
  }
  return <div className="field logo-field">
    <span>{label}</span>
    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={chooseFile} />
    {value && <div className="logo-preview"><img src={value} alt="Selected logo preview" /><button type="button" className="text-button danger-text" onClick={() => onChange(null)}>Remove logo</button></div>}
    {error && <span className="inline-error">{error}</span>}
  </div>;
}

function ModuleSelector({ modules, selected, onChange }) {
  function toggle(id) {
    onChange(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]);
  }
  return <div className="module-selector">
    <span className="field-label">Modules</span>
    <div className="module-check-grid">{modules.map((module) => <label className="check-row" key={module.id}>
      <input type="checkbox" checked={selected.includes(Number(module.id))} onChange={() => toggle(Number(module.id))} />
      <span>{module.name}</span>
    </label>)}</div>
  </div>;
}

const ORGANIZATION_CONTACT_FIELDS = [
  ["address_line_1", "Address Line 1"], ["address_line_2", "Address Line 2"],
  ["location", "Location"], ["country", "Country"], ["state", "State"], ["district", "District"],
  ["pincode", "PinCode"], ["mobile_no", "Mobile No"], ["email_id", "Email Id"],
  ["contact_person", "Contact Person"], ["contact_no", "Contact No"],
  ["gst", "GST"], ["pan", "PAN"], ["msme", "MSME"],
];

const EMPTY_ORGANIZATION = {
  code: "", name: "", organisation: "", address_line_1: "", address_line_2: "",
  location: "", country: "", state: "", district: "", pincode: "", mobile_no: "",
  email_id: "", contact_person: "", contact_no: "", gst: "", pan: "", msme: "",
  logo_data_url: null, module_ids: [], is_active: true,
};

function ResourceForm({ title, children, onSubmit, onCancel, busy }) {
  return <section className="resource-form-page">
    <PageHeader eyebrow="PLATFORM SETUP" title={title} />
    <form className="editor resource-editor" onSubmit={onSubmit}>
      <div className="editor-fields">{children}</div>
      <div className="editor-actions">
        <button type="button" className="button secondary" onClick={onCancel}>Cancel</button>
        <button className="button primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
      </div>
    </form>
  </section>;
}

function SearchPagination({ search, setSearch, onSearch, page, total, onPage }) {
  const pageCount = Math.max(1, Math.ceil(total / 25));
  return <div className="list-toolbar">
    <form className="search-form" onSubmit={onSearch}>
      <input aria-label="Search by name" placeholder="Search by name…" value={search} onChange={(event) => setSearch(event.target.value)} />
      <button className="button secondary">Search</button>
    </form>
    <div className="pagination">
      <span>{total ? `${(page - 1) * 25 + 1}–${Math.min(page * 25, total)} of ${total}` : "0 records"}</span>
      <button className="button secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span>Page {page} of {pageCount}</span>
      <button className="button secondary" disabled={page >= pageCount} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  </div>;
}

function OrganizationForm({ initial, onSave, onCancel }) {
  const [form, setForm] = useState({ ...EMPTY_ORGANIZATION, ...initial });
  const [modules, setModules] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api("modules").then((result) => setModules(result.modules.filter((module) => !["platform-setup", "system-settings"].includes(module.slug))))
      .catch((issue) => setError(issue.message));
  }, []);
  function update(key, value) { setForm((current) => ({ ...current, [key]: value })); }
  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try { await onSave({ ...form, is_active: Boolean(form.is_active) }); }
    catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }
  return <ResourceForm title={initial?.id ? "Edit Organization" : "Add Organization"} onSubmit={submit} onCancel={onCancel} busy={busy}>
    <ErrorMessage>{error}</ErrorMessage>
    <Field label="Code" value={form.code} onChange={(code) => update("code", code)} required />
    <Field label="Name" value={form.name} onChange={(name) => update("name", name)} required />
    <Field label="Organisation" value={form.organisation} onChange={(organisation) => update("organisation", organisation)} />
    {ORGANIZATION_CONTACT_FIELDS.map(([key, label]) => <Field key={key} label={label} type={key === "email_id" ? "email" : "text"} value={form[key]} onChange={(value) => update(key, value)} required={key === "email_id"} />)}
    <ModuleSelector modules={modules} selected={form.module_ids || []} onChange={(module_ids) => update("module_ids", module_ids)} />
    <LogoField value={form.logo_data_url} onChange={(value) => update("logo_data_url", value)} />
    <label className="check-row active-check"><input type="checkbox" checked={form.is_active !== false} onChange={(event) => update("is_active", event.target.checked)} /><span>Is Active</span></label>
  </ResourceForm>;
}

function CollegeForm({ initial, onSave, onCancel }) {
  const [form, setForm] = useState({
    ...EMPTY_ORGANIZATION, company: "", organization_id: "", license_valid_from: "",
    license_valid_to: "", ...(initial || {}),
  });
  const [organizations, setOrganizations] = useState([]);
  const [allModules, setAllModules] = useState([]);
  const [moduleOptions, setModuleOptions] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    Promise.all([api("colleges/organizations"), api("modules")]).then(([organizationResult, moduleResult]) => {
      setOrganizations(organizationResult.organizations);
      setAllModules(moduleResult.modules);
    }).catch((issue) => setError(issue.message));
  }, []);
  useEffect(() => {
    if (!form.organization_id) { setModuleOptions([]); return; }
    api(`organizations/${form.organization_id}`)
      .then((organization) => {
        const available = organization.module_ids.map(Number);
        setModuleOptions(allModules.filter((module) => available.includes(Number(module.id))));
      })
      .catch((issue) => setError(issue.message));
  }, [form.organization_id, allModules]);
  function update(key, value) { setForm((current) => ({ ...current, [key]: value })); }
  async function selectOrganization(value) {
    const organization_id = value ? Number(value) : "";
    update("organization_id", organization_id);
    if (!organization_id) return;
    try {
      const organization = await api(`organizations/${organization_id}`);
      setForm((current) => ({
        ...current,
        organization_id,
        module_ids: initial?.id
          ? current.module_ids.filter((id) => organization.module_ids.map(Number).includes(Number(id)))
          : organization.module_ids.map(Number),
      }));
    } catch (issue) { setError(issue.message); }
  }
  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try { await onSave({ ...form, organization_id: Number(form.organization_id), is_active: Boolean(form.is_active) }); }
    catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }
  return <ResourceForm title={initial?.id ? "Edit College" : "Add College"} onSubmit={submit} onCancel={onCancel} busy={busy}>
    <ErrorMessage>{error}</ErrorMessage>
    <Field label="Code" value={form.code} onChange={(code) => update("code", code)} required />
    <Field label="Name" value={form.name} onChange={(name) => update("name", name)} required />
    <Field label="Company" value={form.company} onChange={(company) => update("company", company)} />
    <SelectField label="Organization" value={form.organization_id} onChange={selectOrganization} options={organizations.map((organization) => ({ value: organization.id, label: `${organization.name}${organization.is_active ? "" : " (Inactive)"}` }))} />
    {ORGANIZATION_CONTACT_FIELDS.map(([key, label]) => <Field key={key} label={label} type={key === "email_id" ? "email" : "text"} value={form[key]} onChange={(value) => update(key, value)} required={key === "email_id"} />)}
    <Field label="License Valid From" type="date" value={form.license_valid_from || ""} onChange={(license_valid_from) => update("license_valid_from", license_valid_from)} />
    <Field label="License Valid To" type="date" value={form.license_valid_to || ""} onChange={(license_valid_to) => update("license_valid_to", license_valid_to)} />
    <ModuleSelector modules={moduleOptions} selected={form.module_ids || []} onChange={(module_ids) => update("module_ids", module_ids)} />
    <LogoField value={form.logo_data_url} onChange={(value) => update("logo_data_url", value)} />
    <label className="check-row active-check"><input type="checkbox" checked={form.is_active !== false} onChange={(event) => update("is_active", event.target.checked)} /><span>Is Active</span></label>
  </ResourceForm>;
}

function usePagedRows(resource, key, search, page, extraParams = "") {
  const [result, setResult] = useState({ rows: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api(`${resource}?search=${encodeURIComponent(search)}&page=${page}${extraParams}`);
      setResult({ rows: response[key] || [], total: response.total || 0 });
      setError("");
    } catch (issue) { setError(issue.message); }
    finally { setLoading(false); }
  }, [resource, key, search, page, extraParams]);
  useEffect(() => { load(); }, [load]);
  return { ...result, loading, error, reload: load };
}

function OrganizationsPage() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const [success, setSuccess] = useState("");
  const data = usePagedRows("organizations", "organizations", query, page);
  async function save(form) {
    await send(editing?.id ? `organizations/${editing.id}` : "organizations", editing?.id ? "PUT" : "POST", form);
    setEditing(null);
    setSuccess(editing?.id ? "Organization updated." : "Organization added.");
    await data.reload();
  }
  async function edit(row) {
    try { setEditing(await api(`organizations/${row.id}`)); setSuccess(""); }
    catch (issue) { setSuccess(issue.message); }
  }
  if (editing !== null) return <OrganizationForm initial={editing} onSave={save} onCancel={() => setEditing(null)} />;
  return <>
    <PageHeader eyebrow="PLATFORM SETUP" title="Organizations" description="Manage organizations and the modules available to their colleges." action={<button className="button primary" onClick={() => { setEditing({}); setSuccess(""); }}>＋ Add Organization</button>} />
    {success && <div className="success-alert">{success}</div>}
    <ErrorMessage>{data.error}</ErrorMessage>
    <SearchPagination search={search} setSearch={setSearch} onSearch={(event) => { event.preventDefault(); setPage(1); setQuery(search); }} page={page} total={data.total} onPage={setPage} />
    <section className="panel">{data.loading ? <p className="loading">Loading organizations…</p> : <DataTable columns={[
      { key: "code", label: "Code" },
      { key: "name", label: "Name" },
      { key: "organisation", label: "Organisation" },
      { key: "email_id", label: "Email Id" },
      { key: "is_active", label: "Status", render: (row) => <span className={`status ${row.is_active ? "active" : "inactive"}`}>{row.is_active ? "Active" : "Inactive"}</span> },
    ]} rows={data.rows} onEdit={edit} />}</section>
  </>;
}

function CollegesPage() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const [success, setSuccess] = useState("");
  const data = usePagedRows("colleges", "colleges", query, page);
  async function save(form) {
    const response = await send(editing?.id ? `colleges/${editing.id}` : "colleges", editing?.id ? "PUT" : "POST", form);
    setEditing(null);
    setSuccess(response.admin_credentials
      ? `College created. First login: ${response.admin_credentials.username} / ${response.admin_credentials.password}. The user must change this password at sign-in.`
      : "College updated.");
    await data.reload();
  }
  async function edit(row) {
    try { setEditing(await api(`colleges/${row.id}`)); setSuccess(""); }
    catch (issue) { setSuccess(issue.message); }
  }
  if (editing !== null) return <CollegeForm initial={editing} onSave={save} onCancel={() => setEditing(null)} />;
  return <>
    <PageHeader eyebrow="PLATFORM SETUP" title="Colleges" description="Manage colleges, module access, and their administrator accounts." action={<button className="button primary" onClick={() => { setEditing({}); setSuccess(""); }}>＋ Add College</button>} />
    {success && <div className="success-alert">{success}</div>}
    <ErrorMessage>{data.error}</ErrorMessage>
    <SearchPagination search={search} setSearch={setSearch} onSearch={(event) => { event.preventDefault(); setPage(1); setQuery(search); }} page={page} total={data.total} onPage={setPage} />
    <section className="panel">{data.loading ? <p className="loading">Loading colleges…</p> : <DataTable columns={[
      { key: "code", label: "Code" },
      { key: "name", label: "Name" },
      { key: "company", label: "Company" },
      { key: "organization_name", label: "Organisation" },
      { key: "email_id", label: "Email Id" },
      { key: "is_active", label: "Status", render: (row) => <span className={`status ${row.is_active ? "active" : "inactive"}`}>{row.is_active ? "Active" : "Inactive"}</span> },
    ]} rows={data.rows} onEdit={edit} />}</section>
  </>;
}

function ModulesPage() {
  const { rows: modules, loading, error, reload } = useRecords("modules", "modules");
  const [selected, setSelected] = useState(null);
  const [pages, setPages] = useState([]);
  const [pageError, setPageError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editingModule, setEditingModule] = useState(false);
  const [creatingPage, setCreatingPage] = useState(false);
  const [form, setForm] = useState({ name: "", slug: "", sort_order: 0 });
  const [pageForm, setPageForm] = useState({ name: "", slug: "", path: "" });
  async function manage(module) {
    setSelected(module);
    setPageError("");
    try {
      const result = await api(`modules/${module.id}/pages`);
      setPages(result.pages);
    } catch (issue) { setPageError(issue.message); }
  }
  function toggle(page) {
    setPages((current) => current.map((item) => {
      if (item.id !== page.id) return item;
      const assigned = item.module_id !== selected.id;
      return {
        ...item,
        module_id: assigned ? selected.id : null,
        module_name: assigned ? selected.name : null,
      };
    }));
  }
  async function saveAssignments() {
    setBusy(true);
    setPageError("");
    try {
      await send(`modules/${selected.id}/pages`, "PUT", { page_ids: pages.filter((page) => page.module_id === selected.id).map((page) => page.id) });
      setSelected(null);
      await reload();
    } catch (issue) { setPageError(issue.message); }
    finally { setBusy(false); }
  }
  async function createPage(event) {
    event.preventDefault();
    setBusy(true);
    setPageError("");
    try {
      await send("pages", "POST", { ...pageForm, module_id: selected.id, sort_order: 0 });
      setCreatingPage(false);
      setPageForm({ name: "", slug: "", path: "" });
      await manage(selected);
      await reload();
    } catch (issue) { setPageError(issue.message); }
    finally { setBusy(false); }
  }
  async function createModule(event) {
    event.preventDefault();
    setBusy(true);
    setPageError("");
    try {
      await send("modules", "POST", form);
      setEditingModule(false);
      setForm({ name: "", slug: "", sort_order: 0 });
      await reload();
    } catch (issue) { setPageError(issue.message); }
    finally { setBusy(false); }
  }
  if (selected) return <>
    <PageHeader eyebrow="PLATFORM SETUP / MODULES" title={`Manage pages · ${selected.name}`} description="Select pages to assign them to this module. A page can belong to one module." action={<div className="header-actions"><button className="button primary" onClick={() => setCreatingPage(!creatingPage)}>＋ Add Page</button><button className="button secondary" onClick={() => setSelected(null)}>Back to modules</button></div>} />
    <ErrorMessage>{pageError}</ErrorMessage>
    {creatingPage && <Editor title={`Add page to ${selected.name}`} onSubmit={createPage} onCancel={() => setCreatingPage(false)} busy={busy} saveLabel="Create page">
      <Field label="Page name" value={pageForm.name} onChange={(name) => setPageForm({ ...pageForm, name })} required />
      <Field label="Page key" value={pageForm.slug} onChange={(slug) => setPageForm({ ...pageForm, slug })} required />
      <Field label="Path" value={pageForm.path} onChange={(path) => setPageForm({ ...pageForm, path })} required placeholder="/page-key" />
    </Editor>}
    <section className="panel page-assignment-panel">
      <DataTable columns={[
        { key: "name", label: "Page" },
        { key: "slug", label: "Page key" },
        { key: "module_name", label: "Currently assigned to", render: (row) => row.module_id === selected.id ? selected.name : row.module_name || "Unassigned" },
        { key: "assigned", label: "Assign", render: (row) => <input type="checkbox" aria-label={`Assign ${row.name}`} checked={row.module_id === selected.id} onChange={() => toggle(row)} /> },
      ]} rows={pages} />
    </section>
    <div className="page-save-actions"><button className="button primary" disabled={busy} onClick={saveAssignments}>{busy ? "Saving…" : "Save page assignments"}</button></div>
  </>;
  return <>
    <PageHeader eyebrow="PLATFORM SETUP" title="Modules" description="Choose which application pages belong to each module." action={<button className="button primary" onClick={() => setEditingModule(!editingModule)}>＋ Add Module</button>} />
    <ErrorMessage>{error || pageError}</ErrorMessage>
    {editingModule && <Editor title="Create module" onSubmit={createModule} onCancel={() => setEditingModule(false)} busy={busy} saveLabel="Create module">
      <Field label="Module name" value={form.name} onChange={(name) => setForm({ ...form, name })} required />
      <Field label="Module key" value={form.slug} onChange={(slug) => setForm({ ...form, slug })} required />
      <Field label="Sort order" type="number" value={form.sort_order} onChange={(sort_order) => setForm({ ...form, sort_order })} />
    </Editor>}
    <section className="panel">{loading ? <p className="loading">Loading modules…</p> : <DataTable columns={[
      { key: "name", label: "Module name" },
      { key: "page_count", label: "Pages" },
      { key: "manage", label: "Manage", render: (module) => <button className="button secondary" onClick={() => manage(module)}>Manage pages</button> },
    ]} rows={modules} />}</section>
  </>;
}

function PeriodTimingsPage() {
  const { rows, error, setError, loading, reload } = useRecords("periods", "periods");
  const { rows: academicYears, error: academicYearError } = useRecords("timetable/period-options", "academic_years");
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  function startEdit(period = null) {
    setEditing(period || {});
    setForm(period ? { ...period, academic_year_id: period.academic_year_id || "" } : {
      name: "", from_time: "", to_time: "", period_number: 1, academic_year_id: "",
      is_break: false, is_active: true,
    });
    setError("");
  }
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await send(editing?.id ? `periods/${editing.id}` : "periods", editing?.id ? "PUT" : "POST", form);
      setEditing(null);
      await reload();
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }
  return <>
    <PageHeader eyebrow="TIME TABLE" title="Period Timings" description="Configure non-overlapping class and break periods. A session-specific period set replaces the all-sessions default for that academic year." action={<button className="button primary" onClick={() => startEdit()}>＋ Add Period</button>} />
    <ErrorMessage>{error || academicYearError}</ErrorMessage>
    {editing && <Editor title={editing.id ? "Edit Period" : "Add Period"} onSubmit={submit} onCancel={() => setEditing(null)} busy={busy} saveLabel="Save period">
      <SelectField label="Academic Session" value={form.academic_year_id} onChange={(academic_year_id) => setForm({ ...form, academic_year_id })} options={academicYears.map((year) => ({ value: year.id, label: year.name }))} placeholder="All sessions (default)" />
      <Field label="Period Name" value={form.name} onChange={(name) => setForm({ ...form, name })} required />
      <Field label="Period Number" type="number" min="1" max="99" value={form.period_number} onChange={(period_number) => setForm({ ...form, period_number })} required />
      <Field label="From Time" type="time" value={form.from_time} onChange={(from_time) => setForm({ ...form, from_time })} required />
      <Field label="To Time" type="time" value={form.to_time} onChange={(to_time) => setForm({ ...form, to_time })} required />
      <label className="field-check"><input type="checkbox" checked={Boolean(form.is_break)} onChange={(event) => setForm({ ...form, is_break: event.target.checked })} /><span>Break period</span></label>
      <label className="field-check"><input type="checkbox" checked={Boolean(form.is_active)} onChange={(event) => setForm({ ...form, is_active: event.target.checked })} /><span>Active</span></label>
    </Editor>}
    <section className="panel">{loading ? <p className="loading">Loading periods…</p> : <DataTable columns={[
      { key: "period_number", label: "No." },
      { key: "name", label: "Period Name" },
      { key: "academic_year_name", label: "Academic Session", render: (period) => period.academic_year_name || "All sessions" },
      { key: "from_time", label: "From Time" },
      { key: "to_time", label: "To Time" },
      { key: "is_break", label: "Type", render: (period) => period.is_break ? "Break" : "Class" },
      { key: "is_active", label: "Status", render: (period) => period.is_active ? "Active" : "Inactive" },
    ]} rows={rows} onEdit={startEdit} onDelete={async (period) => {
      if (!window.confirm(`Delete ${period.name}?`)) return;
      try { await send(`periods/${period.id}`, "DELETE"); await reload(); }
      catch (issue) { setError(issue.message); }
    }} emptyText="Add the college's period timings to begin." />}</section>
  </>;
}

const TIMETABLE_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function uniqueTimetableOptions(groups, key, label, filters = {}) {
  const options = new Map();
  groups.filter((group) => Object.entries(filters).every(([field, value]) => !value || String(group[field]) === String(value)))
    .forEach((group) => options.set(String(group[key]), {
      value: String(group[key]),
      label: key === "course_id" ? courseLabel({ course_name: group[label], department_name: group.course_department_name }) : group[label],
    }));
  return [...options.values()];
}

function selectedTimetableGroup(groups, form) {
  return groups.find((group) => ["academic_year_id", "course_id", "degree_id", "year_id", "semester_id"]
    .every((key) => String(group[key]) === String(form[key])) &&
    group.class_name === form.class_name && group.section === form.section);
}

function initialTimetableForm() {
  return {
    academic_year_id: "", course_id: "", degree_id: "", year_id: "", semester_id: "",
    class_name: "", section: "", working_days: [...TIMETABLE_DAYS],
  };
}

function TimetableGroupFields({ groups, form, setForm }) {
  const years = uniqueTimetableOptions(groups, "academic_year_id", "academic_year_name");
  const courses = uniqueTimetableOptions(groups, "course_id", "course_name", { academic_year_id: form.academic_year_id });
  const degrees = uniqueTimetableOptions(groups, "degree_id", "degree_name", { academic_year_id: form.academic_year_id, course_id: form.course_id });
  const academicYearsForGroup = { academic_year_id: form.academic_year_id, course_id: form.course_id, degree_id: form.degree_id };
  const studyYears = uniqueTimetableOptions(groups, "year_id", "year_name", academicYearsForGroup);
  const semesters = uniqueTimetableOptions(groups, "semester_id", "semester_name", { ...academicYearsForGroup, year_id: form.year_id });
  const classes = uniqueTimetableOptions(groups, "class_name", "class_name", {
    ...academicYearsForGroup, year_id: form.year_id, semester_id: form.semester_id,
  });
  const matchingGroups = groups.filter((group) =>
    String(group.academic_year_id) === String(form.academic_year_id) &&
    String(group.course_id) === String(form.course_id) &&
    String(group.degree_id) === String(form.degree_id) &&
    String(group.year_id) === String(form.year_id) &&
    String(group.semester_id) === String(form.semester_id) &&
    (!form.class_name || group.class_name === form.class_name));
  const sections = [...new Map(matchingGroups.map((group) => [
    group.section, { value: group.section, label: group.section },
  ])).values()];
  function change(field, value) {
    const reset = {
      academic_year_id: ["course_id", "degree_id", "year_id", "semester_id", "class_name", "section"],
      course_id: ["degree_id", "year_id", "semester_id", "class_name", "section"],
      degree_id: ["year_id", "semester_id", "class_name", "section"],
      year_id: ["semester_id", "class_name", "section"],
      semester_id: ["class_name", "section"],
      class_name: ["section"],
    }[field] || [];
    setForm((current) => reset.reduce((next, key) => ({ ...next, [key]: "" }), { ...current, [field]: value }));
  }
  return <>
    <SelectField label="Academic Year" value={form.academic_year_id} onChange={(value) => change("academic_year_id", value)} options={years} required />
    <SelectField label="Course" value={form.course_id} onChange={(value) => change("course_id", value)} options={courses} required disabled={!form.academic_year_id} />
    <SelectField label="Degree" value={form.degree_id} onChange={(value) => change("degree_id", value)} options={degrees} required disabled={!form.course_id} />
    <SelectField label="Year" value={form.year_id} onChange={(value) => change("year_id", value)} options={studyYears} required disabled={!form.degree_id} />
    <SelectField label="Semester" value={form.semester_id} onChange={(value) => change("semester_id", value)} options={semesters} required disabled={!form.year_id} />
    <SelectField label="Class" value={form.class_name} onChange={(value) => change("class_name", value)} options={classes} required disabled={!form.semester_id} />
    <SelectField label="Section" value={form.section} onChange={(section) => setForm({ ...form, section })} options={sections} required disabled={!form.class_name} />
  </>;
}

function TimetableEntriesPage() {
  const [master, setMaster] = useState({ academic_years: [], groups: [], subjects: [], staff: [] });
  const [masterLoading, setMasterLoading] = useState(true);
  const [masterError, setMasterError] = useState("");
  const [schedules, setSchedules] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editor, setEditor] = useState(null);
  const [form, setForm] = useState(initialTimetableForm);
  const [slots, setSlots] = useState({});
  const [periods, setPeriods] = useState([]);
  const [activeCell, setActiveCell] = useState(null);
  const [slotDraft, setSlotDraft] = useState({ entry_type: "class", subject_id: "", staff_id: "", room_name: "" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api("timetable/options").then((data) => {
      if (active) setMaster(data);
    }).catch((issue) => {
      if (active) setMasterError(issue.message);
    }).finally(() => {
      if (active) setMasterLoading(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ page: String(page), search, status: statusFilter });
    api(`timetable/plans?${query}`).then((data) => {
      if (active) {
        setSchedules(data.schedules || []);
        setTotal(data.total || 0);
      }
    }).catch((issue) => {
      if (active) setError(issue.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [page, search, statusFilter, refreshKey]);

  useEffect(() => {
    if (!form.academic_year_id) {
      setPeriods([]);
      return undefined;
    }
    let active = true;
    const query = new URLSearchParams({ academic_year_id: form.academic_year_id });
    if (editor?.id && editor.mode === "edit" &&
        String(editor.source?.academic_year_id) === String(form.academic_year_id)) {
      query.set("timetable_id", String(editor.id));
    }
    api(`timetable/options?${query}`)
      .then((data) => { if (active) setPeriods(data.periods || []); })
      .catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [form.academic_year_id, editor?.id, editor?.mode]);

  function openNew() {
    setEditor({ mode: "create" });
    setForm(initialTimetableForm());
    setSlots({});
    setError("");
  }

  async function openSchedule(row, mode = "edit") {
    setError("");
    try {
      const data = await api(`timetable/plans/${row.id}`);
      const item = data.timetable;
      setForm({
        academic_year_id: String(item.academic_year_id), course_id: String(item.course_id),
        degree_id: String(item.degree_id), year_id: String(item.year_id), semester_id: String(item.semester_id),
        class_name: item.class_name, section: item.section, working_days: item.working_days,
      });
      setSlots(Object.fromEntries(data.slots.map((slot) => [
        `${slot.day}|${slot.period_id}`,
        { day: slot.day, period_id: slot.period_id, entry_type: slot.entry_type, subject_id: slot.subject_id || "", staff_id: slot.staff_id || "", room_name: slot.room_name || "" },
      ])));
      setPeriods(data.periods || []);
      setEditor({ mode, id: row.id, source: item });
    } catch (issue) { setError(issue.message); }
  }

  function openCell(day, period) {
    const key = `${day}|${period.id}`;
    setSlotDraft(slots[key] ? { ...slots[key] } : { entry_type: "class", subject_id: "", staff_id: "", room_name: "" });
    setActiveCell({ day, period });
  }

  function saveCell(event) {
    event.preventDefault();
    const key = `${activeCell.day}|${activeCell.period.id}`;
    const next = { ...slots };
    if (slotDraft.entry_type === "free") {
      next[key] = { day: activeCell.day, period_id: activeCell.period.id, entry_type: "free", subject_id: "", staff_id: "", room_name: "" };
    } else {
      if (!slotDraft.subject_id || !slotDraft.staff_id) {
        setError("Choose both a subject and an active staff member for a class period.");
        return;
      }
      next[key] = { ...slotDraft, day: activeCell.day, period_id: activeCell.period.id, entry_type: "class" };
    }
    setSlots(next);
    setActiveCell(null);
    setError("");
  }

  function removeCell() {
    const next = { ...slots };
    delete next[`${activeCell.day}|${activeCell.period.id}`];
    setSlots(next);
    setActiveCell(null);
  }

  function toggleWorkingDay(day) {
    if (form.working_days.includes(day)) {
      const hasSlots = Object.values(slots).some((slot) => slot.day === day);
      if (hasSlots && !window.confirm(`Remove ${day} and clear its timetable assignments?`)) return;
      setSlots((current) => Object.fromEntries(Object.entries(current).filter(([, slot]) => slot.day !== day)));
    }
    const next = form.working_days.includes(day)
      ? form.working_days.filter((item) => item !== day)
      : TIMETABLE_DAYS.filter((item) => [...form.working_days, day].includes(item));
    setForm({ ...form, working_days: next });
  }

  async function saveDraft(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const payload = {
      ...form,
      academic_year_id: Number(form.academic_year_id),
      course_id: Number(form.course_id),
      degree_id: Number(form.degree_id),
      year_id: Number(form.year_id),
      semester_id: Number(form.semester_id),
      working_days: form.working_days,
      slots: Object.values(slots),
    };
    try {
      if (editor.mode === "copy") {
        await send(`timetable/plans/${editor.id}/copy`, "POST", payload);
      } else {
        await send(editor.id ? `timetable/plans/${editor.id}` : "timetable/plans", editor.id ? "PUT" : "POST", payload);
      }
      setEditor(null);
      setRefreshKey((key) => key + 1);
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }

  async function publish(row) {
    if (!window.confirm(`Publish the timetable for ${row.course_name} - ${row.degree_name} - ${row.year_name} - ${row.semester_name}, ${row.class_name} ${row.section}?`)) return;
    try {
      await send(`timetable/plans/${row.id}/publish`, "POST", {});
      setRefreshKey((key) => key + 1);
    } catch (issue) { setError(issue.message); }
  }

  async function remove(row) {
    if (!window.confirm(`Delete the ${row.status.toLowerCase()} timetable for ${row.class_name} ${row.section}?`)) return;
    try {
      await send(`timetable/plans/${row.id}`, "DELETE");
      setRefreshKey((key) => key + 1);
    } catch (issue) { setError(issue.message); }
  }

  const group = selectedTimetableGroup(master.groups, form);
  const subjectOptions = master.subjects
    .filter((subject) => String(subject.academic_year_id) === String(form.academic_year_id) && String(subject.semester_id) === String(form.semester_id))
    .map((subject) => ({ value: String(subject.id), label: `${subject.code} - ${subject.name}` }));
  const staffOptions = master.staff.map((member) => ({ value: String(member.id), label: `${member.name}${member.employee_no ? ` (${member.employee_no})` : ""}` }));
  const totalPages = Math.max(1, Math.ceil(total / 25));

  return <>
    <PageHeader eyebrow="TIME TABLE" title="Time Table" description="Build and publish weekly schedules for each class and section." action={!editor && <button className="button primary" onClick={openNew}>＋ Add Time Table</button>} />
    <ErrorMessage>{masterError || error}</ErrorMessage>
    {editor && <section className="panel timetable-editor">
      <div className="section-heading">
        <div><h2>{editor.mode === "copy" ? "Copy Timetable" : editor.id ? "Edit Draft Timetable" : "Add Timetable"}</h2><p className="muted">Choose the academic hierarchy, working days, and class assignments.</p></div>
        <button type="button" className="button secondary" onClick={() => setEditor(null)}>Back to timetables</button>
      </div>
      <form onSubmit={saveDraft}>
        <div className="timetable-header-grid">
          <TimetableGroupFields groups={master.groups} form={form} setForm={setForm} />
        </div>
        <fieldset className="working-day-picker">
          <legend>Working Days</legend>
          {TIMETABLE_DAYS.map((day) => <label key={day}><input type="checkbox" checked={form.working_days.includes(day)} disabled={editor.mode === "copy"} onChange={() => toggleWorkingDay(day)} />{day}</label>)}
        </fieldset>
        {group && <div className="timetable-context"><strong>{group.course_name} - {group.degree_name} - {group.year_name} - {group.semester_name}</strong><span>{group.class_name} · Section {group.section}</span></div>}
        {!masterLoading && !master.groups.length && <p className="field-hint">Active student sections with complete academic details are required before timetables can be created.</p>}
        {!form.academic_year_id && <p className="field-hint">Select an academic year to load its active period timings.</p>}
        {form.academic_year_id && !periods.length && <p className="field-hint">No active periods are configured for this academic year. Add period timings first.</p>}
        {editor.mode === "copy" && <p className="timetable-copy-hint">The source slots will be copied as a draft. Periods are matched by period number in the target session.</p>}
        {periods.length > 0 && editor.mode !== "copy" && <div className="table-wrap matrix-panel timetable-edit-grid">
          <table className="matrix-table">
            <thead><tr><th>Day</th>{periods.map((period) => <th key={period.id}>Period {period.period_number}<small>{period.name} · {period.from_time}–{period.to_time}</small></th>)}</tr></thead>
            <tbody>{TIMETABLE_DAYS.map((day) => <tr key={day}><th>{day}</th>{periods.map((period) => {
              const slot = slots[`${day}|${period.id}`];
              const disabled = !form.working_days.includes(day) || period.is_break || editor.mode === "copy" || (!period.is_active && !slot);
              const subject = master.subjects.find((item) => Number(item.id) === Number(slot?.subject_id));
              const staffMember = master.staff.find((item) => Number(item.id) === Number(slot?.staff_id));
              return <td key={period.id}>
                {period.is_break
                  ? <span className="period-break">{period.name}</span>
                  : <button type="button" className={`timetable-slot-button${disabled ? " disabled" : ""}`} disabled={disabled} onClick={() => openCell(day, period)}>
                    {slot?.entry_type === "free" ? <span className="free-slot-label">Free Period</span>
                      : slot ? <span><strong>{subject?.name || "Selected subject"}</strong><small>{staffMember?.name || "Staff not selected"}{slot.room_name ? ` · ${slot.room_name}` : ""}{!period.is_active ? " · Inactive period" : ""}</small></span>
                        : <span className="empty-slot">+ Add class</span>}
                  </button>}
              </td>;
            })}</tr>)}</tbody>
          </table>
        </div>}
        <div className="timetable-save-actions">
          <button type="button" className="button secondary" onClick={() => setEditor(null)}>Cancel</button>
          <button className="button primary" disabled={busy || masterLoading || !periods.length}>
            {busy ? "Saving…" : editor.mode === "copy" ? "Save Copy as Draft" : "Save as Draft"}
          </button>
        </div>
      </form>
    </section>}
    {activeCell && <Modal title={`${activeCell.day} · ${activeCell.period.name}`} onClose={() => setActiveCell(null)}>
      <form className="modal-form" onSubmit={saveCell}>
        <SelectField label="Slot Type" value={slotDraft.entry_type} onChange={(entry_type) => setSlotDraft({ ...slotDraft, entry_type })} options={[
          { value: "class", label: "Subject Class" }, { value: "free", label: "Free Period" },
        ]} />
        {slotDraft.entry_type === "class" && <>
          <SelectField label="Subject" value={slotDraft.subject_id} onChange={(subject_id) => setSlotDraft({ ...slotDraft, subject_id })} options={subjectOptions} required />
          <SelectField label="Staff Member" value={slotDraft.staff_id} onChange={(staff_id) => setSlotDraft({ ...slotDraft, staff_id })} options={staffOptions} required />
          <Field label="Classroom / Room" value={slotDraft.room_name} onChange={(room_name) => setSlotDraft({ ...slotDraft, room_name })} maxLength="80" />
          {!subjectOptions.length && <p className="field-hint">No active subjects are assigned to this semester and academic year.</p>}
          {!staffOptions.length && <p className="field-hint">No active staff members are available.</p>}
        </>}
        <div className="editor-actions">
          <button type="button" className="button secondary danger-text" onClick={removeCell}>Clear Slot</button>
          <button className="button primary">Save Slot</button>
        </div>
      </form>
    </Modal>}
    {!editor && <section className="panel timetable-list-panel">
      <form className="filter-bar" onSubmit={(event) => { event.preventDefault(); setPage(1); setSearch(searchText); }}>
        <Field label="Search" value={searchText} onChange={setSearchText} placeholder="Search course, session, class…" />
        <SelectField label="Status" value={statusFilter} onChange={(value) => { setStatusFilter(value); setPage(1); }} options={[
          { value: "Draft", label: "Draft" }, { value: "Published", label: "Published" },
        ]} placeholder="All statuses" />
        <button className="button primary">Filter</button>
      </form>
      {loading ? <p className="loading">Loading timetables…</p> : <DataTable columns={[
        { key: "academic_year_name", label: "Academic Year" },
        { key: "course_name", label: "Course" },
        { key: "degree_name", label: "Degree" },
        { key: "year_name", label: "Year" },
        { key: "semester_name", label: "Semester" },
        { key: "class_name", label: "Class / Section", render: (row) => `${row.class_name} · ${row.section}` },
        { key: "slot_count", label: "Slots" },
        { key: "status", label: "Status" },
        { key: "actions", label: "Actions", render: (row) => <div className="row-actions">
          {row.status === "Draft" && <button className="text-button" onClick={() => openSchedule(row)}>Edit</button>}
          {row.status === "Draft" && <button className="text-button" onClick={() => publish(row)}>Publish</button>}
          <button className="text-button" onClick={() => openSchedule(row, "copy")}>Copy</button>
          <button className="text-button danger-text" onClick={() => remove(row)}>Delete</button>
        </div> },
      ]} rows={schedules} emptyText="Add a timetable draft for a class and section." />}
      <div className="pagination">
        <span>Showing {total ? (page - 1) * 25 + 1 : 0}–{Math.min(page * 25, total)} of {total}</span>
        <button className="button secondary" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
        <span>Page {page} of {totalPages}</span>
        <button className="button secondary" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>Next</button>
      </div>
    </section>}
  </>;
}

function TimetableMatrix({ slots = [], periods = [], staff = false, workingDays = TIMETABLE_DAYS, view = false }) {
  const days = TIMETABLE_DAYS.filter((day) => workingDays.includes(day));
  const hasClass = slots.some((slot) => slot.entry_type === "class");
  if (!periods.length || !hasClass) return <section className="panel"><EmptyState title="No published timetable found" text="This class or staff member has no published timetable for the selected academic session." /></section>;
  return <section className="panel table-wrap matrix-panel"><table className="matrix-table">
    <thead><tr><th>Day</th>{periods.map((period) => <th key={period.id}>Period {period.period_number}<small>{period.name} · {period.from_time}–{period.to_time}</small></th>)}</tr></thead>
    <tbody>{days.map((day) => <tr key={day}><th>{day}</th>{periods.map((period) => {
      const slot = slots.find((item) => item.day === day && Number(item.period_id) === Number(period.id));
      if (period.is_break) return <td key={period.id}><span className="period-break">{period.name}</span></td>;
      if (slot?.entry_type === "free") return <td key={period.id}><span className="free-slot-label">Free Period</span></td>;
      return <td key={period.id}>{slot ? <div className="matrix-cell">
        {staff
          ? <><strong>{[slot.course_name, slot.degree_name, slot.year_name, slot.semester_name].filter(Boolean).join(" - ")}</strong><span>{slot.subject_name}</span></>
          : <><strong>{slot.subject_name || "Subject"}</strong><span>{view ? `${slot.staff_name || ""}${slot.room_name ? ` · ${slot.room_name}` : ""}` : ""}</span></>}
        {staff && <small className="schedule-section">{slot.class_name}{slot.section ? ` · Section ${slot.section}` : ""}{slot.room_name ? ` · ${slot.room_name}` : ""}</small>}
      </div> : <span className="empty-slot">—</span>}</td>;
    })}</tr>)}</tbody>
  </table></section>;
}

function TimetableViewPage({ staff = false }) {
  const [master, setMaster] = useState({ academic_years: [], groups: [], staff: [] });
  const [filters, setFilters] = useState({ academic_year_id: "", course_id: "", degree_id: "", year_id: "", semester_id: "", class_name: "", section: "", staff_id: "" });
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(false);
  useEffect(() => {
    api("timetable/options").then(setMaster).catch((issue) => setError(issue.message));
  }, []);
  async function search(event) {
    event.preventDefault();
    setError("");
    const query = staff
      ? `timetable/staff-view?staff_id=${encodeURIComponent(filters.staff_id)}&academic_year_id=${encodeURIComponent(filters.academic_year_id)}`
      : `timetable/published?${new URLSearchParams({
        academic_year_id: filters.academic_year_id, course_id: filters.course_id,
        degree_id: filters.degree_id, year_id: filters.year_id, semester_id: filters.semester_id,
        class_name: filters.class_name, section: filters.section,
      })}`;
    try { setResult(await api(query)); setSearched(true); }
    catch (issue) { setError(issue.message); setSearched(false); }
  }
  const title = staff ? "Staff Time Table" : "View Time Table";
  const staffOptions = master.staff.map((member) => ({ value: String(member.id), label: member.name }));
  return <>
    <PageHeader eyebrow="TIME TABLE" title={title} description={staff ? "View a staff member's published weekly schedule." : "View a published schedule by Course, Degree, Year, Semester, and Section."} action={searched && <button className="button secondary" onClick={() => window.print()}>Print / Save PDF</button>} />
    <form className="filter-bar timetable-filters" onSubmit={search}>
      {staff
        ? <>
          <SelectField label="Academic Year" value={filters.academic_year_id} onChange={(academic_year_id) => setFilters({ ...filters, academic_year_id })} options={master.academic_years.map((year) => ({ value: String(year.id), label: year.name }))} required />
          <SelectField label="Staff Member" value={filters.staff_id} onChange={(staff_id) => setFilters({ ...filters, staff_id })} options={staffOptions} required />
        </>
        : <TimetableGroupFields groups={master.groups} form={filters} setForm={setFilters} />}
      <button className="button primary">View Time Table</button>
    </form>
    <ErrorMessage>{error}</ErrorMessage>
    {searched && result && <TimetableMatrix slots={result.slots} periods={result.periods} staff={staff} workingDays={result.timetable?.working_days || TIMETABLE_DAYS} view={!staff} />}
  </>;
}

function PersonalTimetablePage({ staff }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api(`timetable/my-${staff ? "staff" : "student"}`)
      .then(setResult)
      .catch((issue) => setError(issue.message));
  }, [staff]);
  return <>
    <PageHeader eyebrow={staff ? "STAFF PORTAL" : "STUDENT PORTAL"} title="My Time Table" description="Your published weekly schedule by day and period." action={result?.slots?.length > 0 && <button className="button secondary" onClick={() => window.print()}>Print / Save PDF</button>} />
    <ErrorMessage>{error}</ErrorMessage>
    {result && <TimetableMatrix slots={result.slots} periods={result.periods} staff={staff} workingDays={result.timetable?.working_days || TIMETABLE_DAYS} />}
  </>;
}

function Dashboard({ user, menu, onNavigate }) {
  const pageCount = menu.reduce((total, module) => total + module.pages.length, 0);
  return <>
    <PageHeader eyebrow="OVERVIEW" title={`Good day, ${user.name.split(" ")[0]}`} description="Welcome to your CollegeERP workspace." />
    <section className="metric-grid">
      <article className="metric-card"><span>YOUR ROLE</span><strong>{user.role_name}</strong><small>Access managed by your administrator</small></article>
      <article className="metric-card"><span>AVAILABLE PAGES</span><strong>{pageCount}</strong><small>Pages enabled for your account</small></article>
      <article className="metric-card"><span>WORKSPACE</span><strong>CollegeERP</strong><small>Academic administration</small></article>
    </section>
    <div className="section-heading"><div><h2>Quick access</h2><p className="muted">Open a section you have permission to use.</p></div></div>
    <div className="quick-grid">{menu.flatMap((module) => module.pages).slice(0, 6).map((page) => <button className="quick-card" key={page.id} onClick={() => onNavigate(page.slug)}><span className="quick-icon">{page.name.slice(0, 1)}</span><strong>{page.name}</strong><span>Open page <b>→</b></span></button>)}</div>
  </>;
}

function StudentPicker({ students, onSelect, title = "Choose a student" }) {
  return <>
    <PageHeader eyebrow="STUDENT PORTAL" title={title} description="Select a student to open their attendance, timetable, exams, and marks." />
    {!students.length
      ? <EmptyState title="No linked students" text="Ask your college administrator to link student profiles to this parent account." />
      : <section className="student-card-grid">{students.map((student) => (
        <button className="student-card" key={student.id} onClick={() => onSelect(student)}>
          {student.image_data_url ? <img src={student.image_data_url} alt="" /> : <span className="student-card-avatar">{(student.first_name || student.name || "?").slice(0, 1).toUpperCase()}</span>}
          <strong>{student.first_name || student.name} {student.last_name || ""}</strong>
          <span>Student ID: {student.student_no}</span>
          <small>{[student.course_name, student.degree_name, student.year_name, student.semester_name].filter(Boolean).join(" - ") || "Academic details not assigned"}</small>
        </button>
      ))}</section>}
  </>;
}

function NotificationBell({ enabled }) {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    if (!enabled) return;
    try {
      const result = await api("notifications");
      setNotifications(result.notifications || []);
      setUnread(Number(result.unread_count) || 0);
      setError("");
    } catch (issue) { setError(issue.message); }
  }, [enabled]);
  useEffect(() => { refresh(); }, [refresh]);
  async function markRead(id) {
    try {
      await send("notifications/read", "POST", id ? { notification_id: id } : {});
      await refresh();
    } catch (issue) { setError(issue.message); }
  }
  if (!enabled) return null;
  return <div className="notification-center">
    <button className="notification-bell" type="button" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} onClick={() => { setOpen((value) => !value); if (!open) refresh(); }}>
      <span aria-hidden="true">🔔</span>{unread > 0 && <small>{unread > 99 ? "99+" : unread}</small>}
    </button>
    {open && <section className="notification-panel" aria-label="Notifications">
      <header><strong>Notifications</strong><button className="text-button" type="button" onClick={() => markRead(null)}>Mark all read</button></header>
      {error && <p className="notification-error">{error}</p>}
      {!notifications.length ? <p className="notification-empty">You’re all caught up.</p> : notifications.map((item) => <article key={item.id} className={`notification-item ${item.is_read ? "" : "unread"}`}>
        <div><strong>{item.title}</strong><p>{item.message}</p><small>{new Date(item.created_at).toLocaleString()}</small></div>
        {!item.is_read && <button className="text-button" type="button" onClick={() => markRead(item.id)}>Mark read</button>}
      </article>)}
    </section>}
  </div>;
}

function NotificationsPage() {
  const data = useRecords("notifications", "notifications");
  const [busy, setBusy] = useState(false);
  async function markRead(id = null) {
    setBusy(true);
    try {
      await send("notifications/read", "POST", id ? { notification_id: id } : {});
      await data.reload();
    } catch (issue) {
      data.setError(issue.message);
    } finally {
      setBusy(false);
    }
  }
  return <>
    <PageHeader eyebrow="PORTAL" title="Notifications" description="Attendance, coursework, club, exam, and message updates." action={
      <button className="button secondary" onClick={() => markRead()} disabled={busy}>Mark all read</button>
    } />
    <ErrorMessage>{data.error}</ErrorMessage>
    {data.loading ? <section className="panel"><p className="loading">Loading notifications…</p></section>
      : !data.rows.length ? <section className="panel"><EmptyState title="You’re all caught up" text="New updates will appear here." /></section>
        : <section className="portal-notifications">{data.rows.map((item) => <article key={item.id} className={`portal-notification-card ${item.is_read ? "" : "unread"}`}>
          <div className="portal-notification-heading"><strong>{item.title}</strong><span>{item.notification_type.replaceAll("_", " ")}</span></div>
          <p>{item.message}</p><small>{new Date(item.created_at).toLocaleString()}</small>
          {!item.is_read && <button className="text-button" type="button" onClick={() => markRead(item.id)} disabled={busy}>Mark as read</button>}
        </article>)}</section>}
  </>;
}

export default function App() {
  const [user, setUser] = useState(null);
  const [menu, setMenu] = useState([]);
  const [parentStudents, setParentStudents] = useState([]);
  const [activeStudent, setActiveStudent] = useState(null);
  const [activePage, setActivePage] = useState("");
  const [setup, setSetup] = useState(false);
  const [checking, setChecking] = useState(true);
  const [authError, setAuthError] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try { return localStorage.getItem("collegeerp-sidebar") !== "expanded"; }
    catch { return true; }
  });

  const loadWorkspace = useCallback(async (signedInUser) => {
    setUser(signedInUser);
    const result = await api("menu");
    setMenu(result.modules || []);
    setActiveStudentContext(null);
    setActiveStudent(null);
    if (!signedInUser.is_system_admin && signedInUser.college_id) {
      const portal = await api("portal/students");
      const students = portal.students || [];
      setParentStudents(students);
      if (students.length) {
        setActivePage("student-selector");
        return;
      }
    } else {
      setParentStudents([]);
    }
    const availablePages = (result.modules || []).flatMap((module) => module.pages);
    const landingPage = availablePages.find((page) => page.slug === signedInUser.landing_page_slug);
    setActivePage(signedInUser.is_system_admin ? "organization" : landingPage?.slug || "");
  }, []);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const status = await api("auth/setup-status");
        if (!active) return;
        setSetup(status.needs_setup);
        if (!status.needs_setup) {
          try {
            const result = await api("auth/me");
            if (active) {
              if (result.user.must_change_password) setUser(result.user);
              else await loadWorkspace(result.user);
            }
          } catch {
            if (active) setUser(null);
          }
        }
      } catch (issue) {
        if (active) setAuthError(issue.message);
      } finally {
        if (active) setChecking(false);
      }
    }
    initialize();
    return () => { active = false; };
  }, [loadWorkspace]);

  const allPages = useMemo(() => menu.flatMap((module) => module.pages), [menu]);
  async function logout() {
    await send("auth/logout", "POST");
    setActiveStudentContext(null);
    setUser(null);
    setMenu([]);
    setParentStudents([]);
    setActiveStudent(null);
    setActivePage("");
  }
  function navigate(slug) { setActivePage(slug); setSidebarOpen(false); }
  function chooseStudent(student) {
    setActiveStudentContext(student.id);
    setActiveStudent(student);
    const landingPage = allPages.find((page) => page.slug === user.landing_page_slug);
    setActivePage(landingPage?.slug || "");
  }
  function switchStudent() {
    setActiveStudentContext(null);
    setActiveStudent(null);
    navigate("student-selector");
  }
  function toggleSidebar() {
    if (window.matchMedia("(max-width: 680px)").matches) {
      setSidebarOpen((open) => !open);
      return;
    }
    setSidebarCollapsed((collapsed) => {
      const next = !collapsed;
      try { localStorage.setItem("collegeerp-sidebar", next ? "expanded" : "collapsed"); }
      catch { /* Storage is optional; the in-memory preference still applies. */ }
      return next;
    });
  }
  if (checking) return <div className="initial-loading"><div className="spinner" /><span>Loading CollegeERP…</span></div>;
  if (authError) return <main className="auth-page"><section className="auth-card"><h1>Unable to connect</h1><p className="muted">Check your Vercel API and TiDB configuration.</p><ErrorMessage>{authError}</ErrorMessage></section></main>;
  if (!user) return <AuthScreen setup={setup} onComplete={(signedInUser) => {
    if (signedInUser.must_change_password) setUser(signedInUser);
    else loadWorkspace(signedInUser).catch((issue) => setAuthError(issue.message));
  }} />;
  if (user.must_change_password) return <PasswordChange user={user} onChanged={() => loadWorkspace({ ...user, must_change_password: false }).catch((issue) => setAuthError(issue.message))} />;

  const selected = allPages.find((page) => page.slug === activePage);
  const currentModule = menu.find((module) => module.pages.some((page) => page.slug === activePage));
  let content = <Dashboard user={user} menu={menu} onNavigate={navigate} />;
  if (activePage === "student-selector") content = <StudentPicker students={parentStudents} onSelect={chooseStudent} />;
  if (activePage === "organization") content = <OrganizationsPage />;
  else if (activePage === "college") content = <CollegesPage />;
  else if (activePage === "modules") content = <ModulesPage />;
  else if (activePage === "master-data") content = <MasterDataPage />;
  else if (activePage === "roles") content = <RolesPage />;
  else if (activePage === "users") content = <UsersPage currentUser={user} />;
  else if (activePage === "period-timings") content = <PeriodTimingsPage />;
  else if (activePage === "time-table-entry") content = <TimetableEntriesPage />;
  else if (activePage === "view-time-table") content = <TimetableViewPage />;
  else if (activePage === "staff-time-table") content = <TimetableViewPage staff />;
  else if (activePage === "student-my-time-table") content = <PersonalTimetablePage staff={false} />;
  else if (activePage === "staff-my-time-table") content = <PersonalTimetablePage staff />;
  else if (activePage === "student-my-attendance") content = <MyAttendancePage />;
  else if (activePage === "staff-my-attendance") content = <MyAttendancePage staff />;
  else if (activePage === "student-my-exam-timetable") content = <StudentExamsPage />;
  else if (activePage === "staff-my-exam-timetable") content = <StaffExamsPage />;
  else if (activePage === "student-my-marksheet") content = <StudentMarksheetPage />;
  else if (activePage === "student-notifications" || activePage === "staff-notifications") content = <NotificationsPage />;
  else if (activePage === "teacher-message") content = <MessagesPage audience="student" />;
  else if (activePage === "student-message") content = <MessagesPage audience="staff" />;
  else if (activePage === "student-my-assignments") content = <StudentClassroomPage key={activePage} type="assignment" />;
  else if (activePage === "student-my-notes") content = <StudentClassroomPage key={activePage} type="note" />;
  else if (activePage === "student-my-activities") content = <StudentClassroomPage key={activePage} type="activity" />;
  else if (activePage === "assign-assignments") content = <StaffClassroomPage key={activePage} type="assignment" />;
  else if (activePage === "assign-notes") content = <StaffClassroomPage key={activePage} type="note" />;
  else if (activePage === "assign-activities") content = <StaffClassroomPage key={activePage} type="activity" />;
  else if (activePage === "assignment") content = <ManagementClassroomPage key={activePage} type="assignment" />;
  else if (activePage === "activity") content = <ManagementClassroomPage key={activePage} type="activity" />;
  else if (activePage === "notes") content = <ManagementClassroomPage key={activePage} type="note" />;
  else if (activePage === "clubs") content = <AdminClubsPage />;
  else if (activePage === "club-activity") content = <ClubActivitiesPage />;
  else if (activePage === "club-attendance") content = <ClubAttendancePage />;
  else if (activePage === "club-achievements") content = <ClubAchievementsPage />;
  else if (activePage === "staff-my-clubs") content = <StaffClubsPage />;
  else if (activePage === "staff-my-club-activities") content = <ClubActivitiesPage audience="staff" />;
  else if (activePage === "staff-club-attendance") content = <ClubAttendancePage audience="staff" />;
  else if (activePage === "staff-club-achievements") content = <ClubAchievementsPage audience="staff" />;
  else if (activePage === "student-my-clubs") content = <StudentClubsPage />;
  else if (activePage === "student-my-club-activities") content = <StudentClubActivitiesPage />;
  else if (activePage === "student-my-club-achievements") content = <StudentClubsPage achievementsOnly />;
  else if (activePage === "student-attendance-entry") content = <StudentAttendancePage view="entry" />;
  else if (activePage === "student-attendance-view") content = <StudentAttendancePage view="view" />;
  else if (activePage === "student-attendance-monthly-view") content = <StudentAttendancePage view="report" />;
  else if (activePage === "student-attendance-report") content = <StudentAttendancePage view="report" />;
  else if (activePage === "staff-attendance-entry") content = <StaffAttendancePage view="entry" />;
  else if (activePage === "staff-attendance-view") content = <StaffAttendancePage view="view" />;
  else if (activePage === "staff-attendance-monthly-view") content = <StaffAttendancePage view="report" />;
  else if (activePage === "staff-attendance-report") content = <StaffAttendancePage view="report" />;
  else if (activePage === "staff-student-attendance") content = <StudentAttendancePage view="entry" staff />;
  else if (activePage === "staff-sem-allocation") content = <StaffSemesterAllocationPage />;
  else if (activePage === "staff-subject-allocation") content = <StaffSubjectDirectoryPage />;
  else if (activePage === "grading-systems") content = <GradingSystemsPage />;
  else if (activePage === "exams-list") content = <ExamsPage />;
  else if (activePage === "exam-schedule") content = <ExamsPage />;
  else if (activePage === "mark-entry") content = <MarkSheetsPage />;
  else if (activePage === "mark-sheet") content = <MarkSheetsPage />;
  else if (activePage === "staffs") content = <ProfilePage kind="staff" onNavigate={navigate} />;
  else if (activePage === "add-staff") content = <ProfilePage kind="staff" addOnly onNavigate={navigate} />;
  else if (activePage === "student") content = <ProfilePage kind="students" onNavigate={navigate} />;
  else if (activePage === "view-students") content = <ViewStudentsPage />;
  else if (activePage === "add-student") content = <ProfilePage kind="students" addOnly onNavigate={navigate} />;
  else if (["department", "course", "degree", "year", "semester", "semester-subject-allocation", "academic-year", "academic-batch", "regulation", "holidays", "subjects"].includes(activePage)) {
    const resource = {
      department: "departments", course: "courses", degree: "degrees", year: "years",
      semester: "semesters", "semester-subject-allocation": "semesters", "academic-year": "academic-years", "academic-batch": "academic-batches",
      regulation: "regulations", holidays: "holidays", subjects: "subjects",
    }[activePage];
    content = <CatalogPage resource={resource} />;
  }
  else if (selected) content = <><PageHeader eyebrow={currentModule?.name.toUpperCase()} title={selected.name} description="This page is available in your CollegeERP workspace." /><section className="panel"><EmptyState title="Page ready to configure" text="Add the page's workflow as your next step." /></section></>;

  return (
    <div className={`app-shell ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
      {sidebarOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? "open" : ""} ${sidebarCollapsed ? "collapsed" : ""}`}>
        <div className="sidebar-brand"><div className="brand-mark small">C</div><div><strong>CollegeERP</strong><span>ACADEMIC PORTAL</span></div><button className="sidebar-collapse-toggle" onClick={toggleSidebar} aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"} title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}>{sidebarCollapsed ? "›" : "‹"}</button><button className="sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Close menu">×</button></div>
        {!user.is_system_admin && <button title="Overview" className={`nav-home ${!activePage ? "active" : ""}`} onClick={() => navigate("")}><span>⌂</span><span className="nav-label">Overview</span></button>}
        {parentStudents.length > 0 && <button title="Switch Students" className={`nav-link student-switch-link ${activePage === "student-selector" ? "active" : ""}`} onClick={switchStudent}><span className="nav-symbol">⇄</span><span className="nav-label">Switch Students</span></button>}
        <div className="nav-scroll">{parentStudents.length > 0 && !activeStudent ? null : user.is_system_admin
          ? menu.flatMap((module) => module.pages).map((page) => <button key={page.id} title={page.name} className={`nav-link platform-nav-link ${activePage === page.slug ? "active" : ""}`} onClick={() => navigate(page.slug)}><span className="nav-symbol">{page.name.slice(0, 1)}</span><span className="nav-label">{page.name}</span></button>)
          : menu.map((module) => <section className="nav-group" key={module.id}>
            <p title={module.name}>{module.name}</p>
            {module.pages.map((page) => <button key={page.id} title={page.name} className={`nav-link ${activePage === page.slug ? "active" : ""}`} onClick={() => navigate(page.slug)}><span className="nav-symbol">{page.name.slice(0, 1)}</span><span className="nav-dot" /><span className="nav-label">{page.name}</span></button>)}
          </section>)}</div>
        <div className="sidebar-bottom"><span className="online-dot" /><span className="nav-label">Workspace connected</span></div>
      </aside>
      <main className="main-area">
        <header className="topbar"><button className="sidebar-toggle" onClick={toggleSidebar} aria-label="Toggle sidebar">☰</button><div className="breadcrumb">CollegeERP <span>/</span> {selected?.name || (activePage === "student-selector" ? "Choose a student" : "Overview")}{activeStudent && <small className="active-student-label"> · {activeStudent.first_name || activeStudent.name} {activeStudent.last_name || ""}</small>}</div><div className="profile">{parentStudents.length > 0 && <button className="student-switch-button" onClick={switchStudent} title="Switch Students">⇄ <span>Switch Students</span></button>}<NotificationBell enabled={Boolean(user.college_id)} /><div className="avatar">{user.name.slice(0, 1).toUpperCase()}</div><div className="profile-copy"><strong>{user.name}</strong><span>{user.role_name}</span></div><button className="logout-button" onClick={logout}>Sign out</button></div></header>
        <div className="content-area"><PageErrorBoundary key={activePage}>{content}</PageErrorBoundary></div>
        <footer className="app-footer">CollegeERP <span>·</span> Academic administration</footer>
      </main>
    </div>
  );
}
