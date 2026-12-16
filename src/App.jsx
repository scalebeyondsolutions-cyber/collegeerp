import { useCallback, useEffect, useMemo, useState } from "react";
import { api, send } from "./api.js";

function ErrorMessage({ children }) {
  return children ? <div className="alert" role="alert">{children}</div> : null;
}

function AuthScreen({ setup, onComplete }) {
  const [values, setValues] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { user } = await send(setup ? "auth/bootstrap" : "auth/login", "POST", values);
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
        <p className="muted">{setup ? "Create the first administrator account to get started." : "Sign in with your CollegeERP account."}</p>
        <ErrorMessage>{error}</ErrorMessage>
        <form className="form-stack" onSubmit={submit}>
          {setup && <Field label="Full name" value={values.name} onChange={(name) => setValues({ ...values, name })} required autoComplete="name" />}
          <Field label="Email address" type="email" value={values.email} onChange={(email) => setValues({ ...values, email })} required autoComplete="email" />
          <Field label="Password" type="password" value={values.password} onChange={(password) => setValues({ ...values, password })} required minLength={setup ? 10 : undefined} autoComplete={setup ? "new-password" : "current-password"} />
          {setup && <p className="field-hint">Use at least 10 characters.</p>}
          <button className="button primary wide" disabled={busy}>{busy ? "Please wait…" : setup ? "Create administrator" : "Sign in"}</button>
        </form>
        <p className="auth-foot">Secure role-based access for your college.</p>
      </section>
    </main>
  );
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
    setEditing(role);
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
    setEditing(user);
    setForm(user ? { ...user, password: "" } : { name: "", email: "", password: "", role_id: "", is_active: true });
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
        <Field label="Email" type="email" value={form.email} onChange={(email) => setForm({ ...form, email })} required />
        <Field label={editing?.id ? "New password (optional)" : "Temporary password"} type="password" value={form.password} onChange={(password) => setForm({ ...form, password })} required={!editing?.id} minLength={10} autoComplete="new-password" />
        <SelectField label="Role" value={form.role_id} onChange={(role_id) => setForm({ ...form, role_id })} options={roles.map((role) => ({ value: role.id, label: role.name }))} />
        <label className="check-row"><input type="checkbox" checked={form.is_active !== false} onChange={(event) => setForm({ ...form, is_active: event.target.checked })} /><span>Account active</span></label>
      </Editor>}
      <section className="panel">
        {loading ? <p className="loading">Loading users…</p> : <DataTable columns={[
          { key: "name", label: "Name" }, { key: "email", label: "Email" }, { key: "role_name", label: "Role" },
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
  function startEdit(row = null) { setEditing(row); setForm(row ? { ...row } : { code: "", name: "", description: "" }); setError(""); }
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
    setEditing(student);
    setForm(student ? { ...student, course_id: student.course_id || "", email: student.email || "" } : { student_no: "", name: "", email: "", course_id: "", status: "Active" });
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
      <SelectField label="Course" value={form.course_id} onChange={(course_id) => setForm({ ...form, course_id })} options={courses.map((course) => ({ value: course.id, label: `${course.code} · ${course.name}` }))} placeholder="No course assigned" />
      <SelectField label="Status" value={form.status} onChange={(status) => setForm({ ...form, status })} options={[{ value: "Active", label: "Active" }, { value: "Inactive", label: "Inactive" }]} />
    </Editor>}
    {!addOnly && <section className="panel">{loading ? <p className="loading">Loading students…</p> : <DataTable columns={[
      { key: "student_no", label: "Student ID" }, { key: "name", label: "Student" }, { key: "email", label: "Email" }, { key: "course_name", label: "Course" },
      { key: "status", label: "Status", render: (row) => <span className={`status ${row.status === "Active" ? "active" : "inactive"}`}>{row.status}</span> },
    ]} rows={students} onEdit={startEdit} onDelete={remove} emptyText="Student records will appear here." />}</section>}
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

  const loadWorkspace = useCallback(async (signedInUser) => {
    setUser(signedInUser);
    const result = await api("menu");
    setMenu(result.modules || []);
    setActivePage("");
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
            if (active) await loadWorkspace(result.user);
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
  if (checking) return <div className="initial-loading"><div className="spinner" /><span>Loading CollegeERP…</span></div>;
  if (authError) return <main className="auth-page"><section className="auth-card"><h1>Unable to connect</h1><p className="muted">Check your Vercel API and TiDB configuration.</p><ErrorMessage>{authError}</ErrorMessage></section></main>;
  if (!user) return <AuthScreen setup={setup} onComplete={(signedInUser) => loadWorkspace(signedInUser).catch((issue) => setAuthError(issue.message))} />;

  const selected = allPages.find((page) => page.slug === activePage);
  const currentModule = menu.find((module) => module.pages.some((page) => page.slug === activePage));
  let content = <Dashboard user={user} menu={menu} onNavigate={navigate} />;
  if (activePage === "roles") content = <RolesPage />;
  else if (activePage === "users") content = <UsersPage currentUser={user} />;
  else if (activePage === "master-data") content = <MasterDataPage />;
  else if (activePage === "course") content = <CoursePage />;
  else if (activePage === "add-student") content = <StudentPage addOnly />;
  else if (activePage === "student") content = <StudentPage />;
  else if (selected) content = <><PageHeader eyebrow={currentModule?.name.toUpperCase()} title={selected.name} description="This page is available in your CollegeERP workspace." /><section className="panel"><EmptyState title="Page ready to configure" text="Add the page's workflow as your next step." /></section></>;

  return (
    <div className="app-shell">
      {sidebarOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="sidebar-brand"><div className="brand-mark small">C</div><div><strong>CollegeERP</strong><span>ACADEMIC PORTAL</span></div><button className="sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Close menu">×</button></div>
        <button className={`nav-home ${!activePage ? "active" : ""}`} onClick={() => navigate("")}><span>⌂</span> Overview</button>
        <div className="nav-scroll">{menu.map((module) => <section className="nav-group" key={module.id}>
          <p>{module.name}</p>
          {module.pages.map((page) => <button key={page.id} className={`nav-link ${activePage === page.slug ? "active" : ""}`} onClick={() => navigate(page.slug)}><span className="nav-dot" />{page.name}</button>)}
        </section>)}</div>
        <div className="sidebar-bottom"><span className="online-dot" /> Workspace connected</div>
      </aside>
      <main className="main-area">
        <header className="topbar"><button className="menu-toggle" onClick={() => setSidebarOpen(true)} aria-label="Open menu">☰</button><div className="breadcrumb">CollegeERP <span>/</span> {selected?.name || "Overview"}</div><div className="profile"><div className="avatar">{user.name.slice(0, 1).toUpperCase()}</div><div className="profile-copy"><strong>{user.name}</strong><span>{user.role_name}</span></div><button className="logout-button" onClick={logout}>Sign out</button></div></header>
        <div className="content-area">{content}</div>
        <footer className="app-footer">CollegeERP <span>·</span> Academic administration</footer>
      </main>
    </div>
  );
}
