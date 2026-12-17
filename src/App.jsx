import { useCallback, useEffect, useMemo, useState } from "react";
import { api, send } from "./api.js";

function ErrorMessage({ children }) {
  return children ? <div className="alert" role="alert">{children}</div> : null;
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

function SelectField({ label, value, onChange, options, placeholder = "Select an option" }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value ?? ""} onChange={(event) => onChange(event.target.value)}>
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
    setForm(role ? { ...role, page_ids: role.page_ids || [] } : { name: "", description: "", page_ids: [] });
    setError("");
  }
  function togglePage(pageId) {
    const hasPage = form.page_ids.includes(pageId);
    setForm({ ...form, page_ids: hasPage ? form.page_ids.filter((id) => id !== pageId) : [...form.page_ids, pageId] });
  }
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await send(editing?.id ? `roles/${editing.id}` : "roles", editing?.id ? "PUT" : "POST", form);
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
  const modules = useRecords("modules", "modules");
  const pages = useRecords("pages", "pages");
  const [tab, setTab] = useState("modules");
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const records = tab === "modules" ? modules : pages;
  const endpoint = tab;
  function startEdit(row = null) {
    setEditing(row);
    setForm(row ? { ...row } : tab === "modules" ? { name: "", slug: "", sort_order: 0 } : { name: "", slug: "", path: "", module_id: "", sort_order: 0 });
    setError("");
  }
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const body = { ...form, sort_order: Number(form.sort_order) || 0 };
      if (tab === "pages") body.module_id = Number(form.module_id);
      await send(editing?.id ? `${endpoint}/${editing.id}` : endpoint, editing?.id ? "PUT" : "POST", body);
      setEditing(null);
      await records.reload();
      if (tab === "modules") await pages.reload();
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }
  async function remove(row) {
    if (!window.confirm(`Delete ${row.name}?`)) return;
    try { await send(`${endpoint}/${row.id}`, "DELETE"); await records.reload(); }
    catch (issue) { setError(issue.message); }
  }
  return (
    <>
      <PageHeader eyebrow="SYSTEM SETTINGS" title="Master Data" description="Organize the application menu with modules and pages." action={<button className="button primary" onClick={() => startEdit()}>＋ New {tab === "modules" ? "module" : "page"}</button>} />
      <ErrorMessage>{error || records.error}</ErrorMessage>
      <div className="tabs"><button className={tab === "modules" ? "selected" : ""} onClick={() => { setTab("modules"); setEditing(null); }}>Modules</button><button className={tab === "pages" ? "selected" : ""} onClick={() => { setTab("pages"); setEditing(null); }}>Pages</button></div>
      {editing && <Editor title={`${editing.id ? "Edit" : "Create"} ${tab === "modules" ? "module" : "page"}`} onSubmit={submit} onCancel={() => setEditing(null)} busy={busy} saveLabel={editing.id ? "Save changes" : "Create"}>
        <Field label="Name" value={form.name} onChange={(name) => setForm({ ...form, name })} required />
        <Field label="Slug" value={form.slug} onChange={(slug) => setForm({ ...form, slug })} required />
        {tab === "pages" && <>
          <SelectField label="Module" value={form.module_id} onChange={(module_id) => setForm({ ...form, module_id })} options={modules.rows.map((module) => ({ value: module.id, label: module.name }))} />
          <Field label="URL path" value={form.path} onChange={(path) => setForm({ ...form, path })} required placeholder="/example" />
        </>}
        <Field label="Sort order" type="number" value={form.sort_order} onChange={(sort_order) => setForm({ ...form, sort_order })} />
      </Editor>}
      <section className="panel">
        {records.loading ? <p className="loading">Loading {tab}…</p> : tab === "modules" ? <DataTable columns={[
          { key: "name", label: "Module" }, { key: "slug", label: "Slug" }, { key: "sort_order", label: "Order" },
        ]} rows={modules.rows} onEdit={startEdit} onDelete={remove} /> : <DataTable columns={[
          { key: "name", label: "Page" }, { key: "module_name", label: "Module" }, { key: "slug", label: "Slug" }, { key: "path", label: "Path" },
        ]} rows={pages.rows} onEdit={startEdit} onDelete={remove} />}
      </section>
    </>
  );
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
      <SelectField label="Course" value={form.course_id} onChange={(course_id) => setForm({ ...form, course_id })} options={courses.map((course) => ({ value: course.id, label: `${course.code} · ${course.name}` }))} placeholder="No course assigned" />
      <SelectField label="Status" value={form.status} onChange={(status) => setForm({ ...form, status })} options={[{ value: "Active", label: "Active" }, { value: "Inactive", label: "Inactive" }]} />
    </Editor>}
    {!addOnly && <section className="panel">{loading ? <p className="loading">Loading students…</p> : <DataTable columns={[
      { key: "student_no", label: "Student ID" }, { key: "name", label: "Student" }, { key: "email", label: "Email" }, { key: "class_name", label: "Class" }, { key: "section", label: "Section" }, { key: "course_name", label: "Course" },
      { key: "status", label: "Status", render: (row) => <span className={`status ${row.status === "Active" ? "active" : "inactive"}`}>{row.status}</span> },
    ]} rows={students} onEdit={startEdit} onDelete={remove} emptyText="Student records will appear here." />}</section>}
  </>;
}

function LogoField({ value, onChange }) {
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
    <span>Logo - File Upload</span>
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

function usePagedRows(resource, key, search, page) {
  const [result, setResult] = useState({ rows: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api(`${resource}?search=${encodeURIComponent(search)}&page=${page}`);
      setResult({ rows: response[key] || [], total: response.total || 0 });
      setError("");
    } catch (issue) { setError(issue.message); }
    finally { setLoading(false); }
  }, [resource, key, search, page]);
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
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  function startEdit(period = null) {
    setEditing(period || {});
    setForm(period ? { ...period } : { name: "", from_time: "", to_time: "", sort_order: 0 });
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
    <PageHeader eyebrow="TIME TABLE" title="Period Timings" description="Set the teaching periods used in college timetables." action={<button className="button primary" onClick={() => startEdit()}>＋ Add Period</button>} />
    <ErrorMessage>{error}</ErrorMessage>
    {editing && <Editor title={editing.id ? "Edit Period" : "Add Period"} onSubmit={submit} onCancel={() => setEditing(null)} busy={busy} saveLabel="Save period">
      <Field label="Period Name" value={form.name} onChange={(name) => setForm({ ...form, name })} required />
      <Field label="From Time" type="time" value={form.from_time} onChange={(from_time) => setForm({ ...form, from_time })} required />
      <Field label="To Time" type="time" value={form.to_time} onChange={(to_time) => setForm({ ...form, to_time })} required />
      <Field label="Order" type="number" value={form.sort_order} onChange={(sort_order) => setForm({ ...form, sort_order })} />
    </Editor>}
    <section className="panel">{loading ? <p className="loading">Loading periods…</p> : <DataTable columns={[
      { key: "name", label: "Period Name" },
      { key: "from_time", label: "From Time" },
      { key: "to_time", label: "To Time" },
    ]} rows={rows} onEdit={startEdit} emptyText="Add the college's period timings to begin." />}</section>
  </>;
}

function TimeTableEntriesPage() {
  const { rows, error, setError, loading, reload } = useRecords("timetable", "entries");
  const { rows: periods } = useRecords("periods", "periods");
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({});
  function startEdit(entry = null) {
    setEditing(entry || {});
    setForm(entry ? { ...entry } : {
      academic_year: "", class_name: "", section: "", day: "Monday",
      period_id: "", subject_name: "", teacher_name: "",
    });
    setError("");
  }
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await send(editing?.id ? `timetable/${editing.id}` : "timetable", editing?.id ? "PUT" : "POST", {
        ...form, period_id: Number(form.period_id),
      });
      setEditing(null);
      await reload();
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }
  async function remove(entry) {
    if (!window.confirm(`Remove ${entry.period_name} from ${entry.day}?`)) return;
    try { await send(`timetable/${entry.id}`, "DELETE"); await reload(); }
    catch (issue) { setError(issue.message); }
  }
  return <>
    <PageHeader eyebrow="TIME TABLE" title="Time Table" description="Assign subjects and teachers to class periods." action={<button className="button primary" onClick={() => startEdit()}>＋ Add Time Table</button>} />
    <ErrorMessage>{error}</ErrorMessage>
    {editing && <Editor title={editing.id ? "Edit Time Table Entry" : "Add Time Table Entry"} onSubmit={submit} onCancel={() => setEditing(null)} busy={busy} saveLabel="Save entry">
      <Field label="Academic year" value={form.academic_year} onChange={(academic_year) => setForm({ ...form, academic_year })} required placeholder="2026-2027" />
      <Field label="Class" value={form.class_name} onChange={(class_name) => setForm({ ...form, class_name })} required />
      <Field label="Section" value={form.section} onChange={(section) => setForm({ ...form, section })} required />
      <SelectField label="Day" value={form.day} onChange={(day) => setForm({ ...form, day })} options={["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((day) => ({ value: day, label: day }))} />
      <SelectField label="Period Name" value={form.period_id} onChange={(period_id) => setForm({ ...form, period_id })} options={periods.map((period) => ({ value: period.id, label: `${period.name} (${period.from_time}–${period.to_time})` }))} />
      <Field label="Subject Name" value={form.subject_name} onChange={(subject_name) => setForm({ ...form, subject_name })} required />
      <Field label="Teacher" value={form.teacher_name} onChange={(teacher_name) => setForm({ ...form, teacher_name })} required />
      {!periods.length && <p className="field-hint">Add Period Timings before creating a timetable entry.</p>}
    </Editor>}
    <section className="panel">{loading ? <p className="loading">Loading timetable…</p> : <DataTable columns={[
      { key: "academic_year", label: "Academic year" }, { key: "class_name", label: "Class" },
      { key: "section", label: "Section" }, { key: "day", label: "Day" },
      { key: "period_name", label: "Period Name" }, { key: "subject_name", label: "Subject" },
      { key: "teacher_name", label: "Teacher" },
    ]} rows={rows} onEdit={startEdit} onDelete={remove} emptyText="Add a timetable entry to start building class schedules." />}</section>
  </>;
}

function TimetableMatrix({ entries, periods, staff = false }) {
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    .filter((day) => entries.some((entry) => entry.day === day));
  if (!days.length) return <section className="panel"><EmptyState title="No timetable found" text="Add timetable entries or choose different filters." /></section>;
  return <section className="panel table-wrap matrix-panel"><table className="matrix-table">
    <thead><tr><th>Day</th>{periods.map((period) => <th key={period.id}>{period.name}<small>{period.from_time}–{period.to_time}</small></th>)}</tr></thead>
    <tbody>{days.map((day) => <tr key={day}><th>{day}</th>{periods.map((period) => {
      const entry = entries.find((item) => item.day === day && Number(item.period_id) === Number(period.id));
      return <td key={period.id}>{entry ? <div className="matrix-cell">
        <strong>{entry.subject_name || "—"}</strong>
        <span>{staff ? `${entry.class_name} - ${entry.section}` : entry.teacher_name}</span>
      </div> : <span className="empty-slot">-</span>}</td>;
    })}</tr>)}</tbody>
  </table></section>;
}

function TimetableViewPage({ staff = false }) {
  const { rows: allEntries } = useRecords("timetable", "entries");
  const { rows: periods } = useRecords("periods", "periods");
  const [filters, setFilters] = useState({ academic_year: "", class_name: "", section: "", teacher: "" });
  const [result, setResult] = useState({ entries: [], periods: [] });
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(false);
  const years = [...new Set(allEntries.map((entry) => entry.academic_year))].sort().reverse();
  const classes = [...new Set(allEntries.map((entry) => entry.class_name))].sort();
  const sections = [...new Set(allEntries.filter((entry) => !filters.class_name || entry.class_name === filters.class_name).map((entry) => entry.section))].sort();
  const teachers = [...new Set(allEntries.map((entry) => entry.teacher_name))].sort();
  async function search(event) {
    event.preventDefault();
    setError("");
    const query = staff
      ? `timetable/staff-view?teacher=${encodeURIComponent(filters.teacher)}`
      : `timetable/view?academic_year=${encodeURIComponent(filters.academic_year)}&class_name=${encodeURIComponent(filters.class_name)}&section=${encodeURIComponent(filters.section)}`;
    try { setResult(await api(query)); setSearched(true); }
    catch (issue) { setError(issue.message); setSearched(false); }
  }
  const title = staff ? "Staff Time Table" : "View Time Table";
  return <>
    <PageHeader eyebrow="TIME TABLE" title={title} description={staff ? "View a teacher's schedule by day and period." : "Filter by academic year, class, and section."} />
    <form className="filter-bar" onSubmit={search}>
      {staff
        ? <SelectField label="Teacher" value={filters.teacher} onChange={(teacher) => setFilters({ ...filters, teacher })} options={teachers.map((teacher) => ({ value: teacher, label: teacher }))} />
        : <>
          <SelectField label="Academic year" value={filters.academic_year} onChange={(academic_year) => setFilters({ ...filters, academic_year })} options={years.map((year) => ({ value: year, label: year }))} />
          <SelectField label="Class" value={filters.class_name} onChange={(class_name) => setFilters({ ...filters, class_name, section: "" })} options={classes.map((class_name) => ({ value: class_name, label: class_name }))} />
          <SelectField label="Section" value={filters.section} onChange={(section) => setFilters({ ...filters, section })} options={sections.map((section) => ({ value: section, label: section }))} />
        </>}
      <button className="button primary">View Time Table</button>
    </form>
    <ErrorMessage>{error}</ErrorMessage>
    {searched && <TimetableMatrix entries={result.entries} periods={result.periods || periods} staff={staff} />}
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
    <PageHeader eyebrow={staff ? "STAFF PORTAL" : "STUDENT PORTAL"} title="My Time Table" description="Your current schedule by day and period." />
    <ErrorMessage>{error}</ErrorMessage>
    {result && <TimetableMatrix entries={result.entries} periods={result.periods} staff={staff} />}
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

export default function App() {
  const [user, setUser] = useState(null);
  const [menu, setMenu] = useState([]);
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
    setActivePage(signedInUser.is_system_admin ? "organization" : "");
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
    setUser(null);
    setMenu([]);
    setActivePage("");
  }
  function navigate(slug) { setActivePage(slug); setSidebarOpen(false); }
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
  if (activePage === "organization") content = <OrganizationsPage />;
  else if (activePage === "college") content = <CollegesPage />;
  else if (activePage === "modules") content = <ModulesPage />;
  else if (activePage === "roles") content = <RolesPage />;
  else if (activePage === "users") content = <UsersPage currentUser={user} />;
  else if (activePage === "period-timings") content = <PeriodTimingsPage />;
  else if (activePage === "time-table-entry") content = <TimeTableEntriesPage />;
  else if (activePage === "view-time-table") content = <TimetableViewPage />;
  else if (activePage === "staff-time-table") content = <TimetableViewPage staff />;
  else if (activePage === "student-my-time-table") content = <PersonalTimetablePage staff={false} />;
  else if (activePage === "staff-my-time-table") content = <PersonalTimetablePage staff />;
  else if (activePage === "course") content = <CoursePage />;
  else if (activePage === "add-student") content = <StudentPage addOnly />;
  else if (activePage === "student") content = <StudentPage />;
  else if (selected) content = <><PageHeader eyebrow={currentModule?.name.toUpperCase()} title={selected.name} description="This page is available in your CollegeERP workspace." /><section className="panel"><EmptyState title="Page ready to configure" text="Add the page's workflow as your next step." /></section></>;

  return (
    <div className={`app-shell ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
      {sidebarOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? "open" : ""} ${sidebarCollapsed ? "collapsed" : ""}`}>
        <div className="sidebar-brand"><div className="brand-mark small">C</div><div><strong>CollegeERP</strong><span>ACADEMIC PORTAL</span></div><button className="sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Close menu">×</button></div>
        {!user.is_system_admin && <button title="Overview" className={`nav-home ${!activePage ? "active" : ""}`} onClick={() => navigate("")}><span>⌂</span><span className="nav-label">Overview</span></button>}
        <div className="nav-scroll">{user.is_system_admin
          ? menu.flatMap((module) => module.pages).map((page) => <button key={page.id} title={page.name} className={`nav-link platform-nav-link ${activePage === page.slug ? "active" : ""}`} onClick={() => navigate(page.slug)}><span className="nav-symbol">{page.name.slice(0, 1)}</span><span className="nav-label">{page.name}</span></button>)
          : menu.map((module) => <section className="nav-group" key={module.id}>
            <p title={module.name}>{module.name}</p>
            {module.pages.map((page) => <button key={page.id} title={page.name} className={`nav-link ${activePage === page.slug ? "active" : ""}`} onClick={() => navigate(page.slug)}><span className="nav-symbol">{page.name.slice(0, 1)}</span><span className="nav-dot" /><span className="nav-label">{page.name}</span></button>)}
          </section>)}</div>
        <div className="sidebar-bottom"><span className="online-dot" /><span className="nav-label">Workspace connected</span></div>
      </aside>
      <main className="main-area">
        <header className="topbar"><button className="sidebar-toggle" onClick={toggleSidebar} aria-label="Toggle sidebar">☰</button><div className="breadcrumb">CollegeERP <span>/</span> {selected?.name || "Overview"}</div><div className="profile"><div className="avatar">{user.name.slice(0, 1).toUpperCase()}</div><div className="profile-copy"><strong>{user.name}</strong><span>{user.role_name}</span></div><button className="logout-button" onClick={logout}>Sign out</button></div></header>
        <div className="content-area">{content}</div>
        <footer className="app-footer">CollegeERP <span>·</span> Academic administration</footer>
      </main>
    </div>
  );
}
