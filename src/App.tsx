import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import {
  ArrowDown, ArrowLeft, ArrowRight, Bell, Building2, CalendarDays, Check,
  ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight,
  CircleHelp, Clock3, GraduationCap, LayoutDashboard, LogOut, Menu, Plus,
  Search, Settings2, ShieldCheck, SlidersHorizontal, Users, X,
} from 'lucide-react'
import { initialColleges, initialOrganizations, initialPeriods, initialTimetable, menuGroups, moduleNames } from './data'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import type { AppUser, College, Organization, PeriodTiming, TimetableEntry } from './types'
import './App.css'

type ModuleItem = { id: string; name: string; pages: string[] }
type PageKey = 'Organizations' | 'College' | 'Modules' | string
const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const fields = [
  ['code', 'Code'], ['name', 'Name'], ['addressLine1', 'Address Line 1'], ['addressLine2', 'Address Line 2'],
  ['location', 'Location'], ['country', 'Country'], ['state', 'State'], ['district', 'District'],
  ['pinCode', 'PinCode'], ['mobileNo', 'Mobile No'], ['email', 'Email Id'], ['contactPerson', 'Contact Person'],
  ['contactNo', 'Contact No'], ['gst', 'GST'], ['pan', 'PAN'], ['msme', 'MSME'],
] as const

function useLocalState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(key)
      return saved ? JSON.parse(saved) as T : initial
    } catch {
      return initial
    }
  })
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(value))
  }, [key, value])
  return [value, setValue] as const
}

function orgFromDb(row: Record<string, unknown>): Organization {
  return {
    id: String(row.id), code: String(row.code ?? ''), name: String(row.name ?? ''),
    addressLine1: String(row.address_line_1 ?? ''), addressLine2: String(row.address_line_2 ?? ''),
    location: String(row.location ?? ''), country: String(row.country ?? ''), state: String(row.state ?? ''),
    district: String(row.district ?? ''), pinCode: String(row.pin_code ?? ''), mobileNo: String(row.mobile_no ?? ''),
    email: String(row.email ?? ''), contactPerson: String(row.contact_person ?? ''), contactNo: String(row.contact_no ?? ''),
    gst: String(row.gst ?? ''), pan: String(row.pan ?? ''), msme: String(row.msme ?? ''),
    modules: Array.isArray(row.modules) ? row.modules.map(String) : [], logo: String(row.logo ?? ''), isActive: Boolean(row.is_active),
  }
}

function orgToDb(record: Organization) {
  return {
    code: record.code, name: record.name, address_line_1: record.addressLine1, address_line_2: record.addressLine2,
    location: record.location, country: record.country, state: record.state, district: record.district,
    pin_code: record.pinCode, mobile_no: record.mobileNo, email: record.email, contact_person: record.contactPerson,
    contact_no: record.contactNo, gst: record.gst, pan: record.pan, msme: record.msme, modules: record.modules,
    logo: record.logo, is_active: record.isActive,
  }
}

function collegeFromDb(row: Record<string, unknown>): College {
  return {
    ...orgFromDb(row), organizationId: String(row.organization_id ?? ''),
    licenseValidFrom: String(row.license_valid_from ?? ''), licenseValidTo: String(row.license_valid_to ?? ''),
  }
}

function collegeToDb(record: College) {
  return { ...orgToDb(record), organization_id: record.organizationId, license_valid_from: record.licenseValidFrom || null, license_valid_to: record.licenseValidTo || null }
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function App() {
  const [user, setUser] = useState<AppUser | null>(null)
  const [mustChangePassword, setMustChangePassword] = useState(false)
  const [loginError, setLoginError] = useState('')
  const [page, setPage] = useState<PageKey>('Organizations')
  const [collapsed, setCollapsed] = useState(true)
  const [expanded, setExpanded] = useState('TIME TABLE')
  const [search, setSearch] = useState('')
  const [pageNumber, setPageNumber] = useState(1)
  const [editing, setEditing] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [organizations, setOrganizations] = useLocalState<Organization[]>('collegeerp-organizations', initialOrganizations)
  const [colleges, setColleges] = useLocalState<College[]>('collegeerp-colleges', initialColleges as College[])
  const [periods, setPeriods] = useLocalState<PeriodTiming[]>('collegeerp-periods', initialPeriods)
  const [timetable, setTimetable] = useLocalState<TimetableEntry[]>('collegeerp-timetable', initialTimetable)
  const [modules, setModules] = useLocalState<ModuleItem[]>('collegeerp-modules', moduleNames.map((name, index) => ({ id: `module-${index + 1}`, name, pages: menuGroups.find((group) => group.name === name)?.items ?? [] })))
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const client = supabase
    if (!client || !user) return
    let active = true
    const load = async () => {
      setLoading(true)
      try {
        const [orgResult, collegeResult, periodResult, timetableResult, moduleResult] = await Promise.all([
          client.from('organizations').select('*').order('name'),
          client.from('colleges').select('*').order('name'),
          client.from('period_timings').select('*').order('from_time'),
          client.from('timetable_entries').select('*'),
          client.from('modules').select('id,name,pages:module_pages(page_name)').order('name'),
        ])
        if (!active) return
        const firstError = orgResult.error ?? collegeResult.error ?? periodResult.error ?? timetableResult.error ?? moduleResult.error
        if (firstError) {
          setNotice(`Supabase could not load records: ${firstError.message}`)
        } else {
          if (orgResult.data) setOrganizations(orgResult.data.map(orgFromDb))
          if (collegeResult.data) setColleges(collegeResult.data.map(collegeFromDb))
          if (periodResult.data) setPeriods(periodResult.data.map((row) => ({ id: row.id, name: row.name, fromTime: String(row.from_time).slice(0, 5), toTime: String(row.to_time).slice(0, 5) })))
          if (timetableResult.data) setTimetable(timetableResult.data.map((row) => ({
            id: row.id, academicYear: row.academic_year, className: row.class_name, section: row.section,
            day: row.day, periodId: row.period_id, subject: row.subject, teacher: row.teacher,
          })))
          if (moduleResult.data) setModules(moduleResult.data.map((row) => ({
            id: row.id, name: row.name, pages: Array.isArray(row.pages) ? (row.pages as { page_name: string }[]).map((item) => item.page_name) : [],
          })))
        }
      } catch (caught) {
        if (active) setNotice(`Supabase could not load records: ${caught instanceof Error ? caught.message : 'Unexpected connection error.'}`)
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [user, setColleges, setModules, setOrganizations, setPeriods, setTimetable])

  useEffect(() => {
    const client = supabase
    if (!client) return
    client.auth.getSession().then(async ({ data, error: sessionError }) => {
      if (sessionError) {
        setLoginError(`Unable to restore your session: ${sessionError.message}`)
        return
      }
      const session = data.session
      if (!session) return
      const { data: profile, error } = await client.from('profiles').select('full_name,role,role_id,college_id,class_name,section').eq('id', session.user.id).single()
      if (error) {
        setLoginError(`Unable to load your profile: ${error.message}`)
        await client.auth.signOut()
        return
      }
      const { data: rolePages, error: rolePagesError } = profile.role_id
        ? await client.from('role_pages').select('page_name').eq('role_id', profile.role_id)
        : { data: [], error: null }
      if (rolePagesError) {
        setLoginError(`Unable to load your role permissions: ${rolePagesError.message}`)
        await client.auth.signOut()
        return
      }
      const allowedPages = rolePages?.map((row) => row.page_name) ?? []
      const role = profile.role === 'super_admin' ? 'Super Admin' : profile.role === 'teacher' ? 'Teacher' : profile.role === 'student' ? 'Student' : 'College Admin'
      setMustChangePassword(session.user.app_metadata.must_change_password === true)
      setUser({ name: profile.full_name || session.user.email || 'User', role, college: profile.college_id, className: profile.class_name, section: profile.section, allowedPages, roleId: profile.role_id })
      setPage(role === 'Super Admin' ? 'Organizations' : 'Dashboard')
    })
  }, [])

  const isSuperAdmin = user?.role === 'Super Admin'
  const login = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setLoginError('')
    const form = new FormData(event.currentTarget)
    if (!supabase) {
      const selectedRole = String(form.get('role'))
      const role = selectedRole === 'college_admin' ? 'College Admin' : selectedRole === 'teacher' ? 'Teacher' : selectedRole === 'student' ? 'Student' : 'Super Admin'
      const name = role === 'Super Admin' ? 'Alex Morgan' : role === 'Teacher' ? 'Meera Iyer' : role === 'Student' ? 'Aarav Sharma' : role
      setUser({ name, role, college: 'college-1', className: 'I B.Sc Computer Science', section: 'A' })
      setPage(role === 'Super Admin' ? 'Organizations' : 'Dashboard')
      return
    }
    const enteredLogin = String(form.get('email')).trim()
    const email = enteredLogin.includes('@') ? enteredLogin : `admin.${enteredLogin.replace(/^admin\./i, '').toLowerCase().replace(/[^a-z0-9.-]/g, '-') }@collegeerp.app`
    const { error } = await supabase.auth.signInWithPassword({ email, password: String(form.get('password')) })
    if (error) {
      setLoginError(error.message)
      return
    }
    const { data: authData } = await supabase.auth.getUser()
    const { data: profile, error: profileError } = await supabase.from('profiles').select('full_name,role,role_id,college_id,class_name,section').eq('id', authData.user?.id).single()
    if (profileError || !profile) {
      setLoginError(profileError?.message ?? 'Your account does not have an assigned role.')
      await supabase.auth.signOut()
      return
    }
    const { data: rolePages, error: rolePagesError } = profile.role_id
      ? await supabase.from('role_pages').select('page_name').eq('role_id', profile.role_id)
      : { data: [], error: null }
    if (rolePagesError) {
      setLoginError(`Unable to load your role permissions: ${rolePagesError.message}`)
      await supabase.auth.signOut()
      return
    }
    const allowedPages = rolePages?.map((row) => row.page_name) ?? []
    const role = profile.role === 'super_admin' ? 'Super Admin' : profile.role === 'teacher' ? 'Teacher' : profile.role === 'student' ? 'Student' : 'College Admin'
    setMustChangePassword(authData.user?.app_metadata.must_change_password === true)
    setUser({ name: profile.full_name || enteredLogin, role, college: profile.college_id, className: profile.class_name, section: profile.section, allowedPages, roleId: profile.role_id })
    setPage(role === 'Super Admin' ? 'Organizations' : 'Dashboard')
  }

  const signOut = async () => {
    if (supabase) await supabase.auth.signOut()
    setUser(null)
    setMustChangePassword(false)
    setPage('Organizations')
  }

  const changeTemporaryPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    const form = new FormData(event.currentTarget)
    const password = String(form.get('newPassword'))
    const confirmation = String(form.get('confirmPassword'))
    if (password.length < 8) {
      setLoginError('Use at least 8 characters for your new password.')
      return
    }
    if (password !== confirmation) {
      setLoginError('The passwords do not match.')
      return
    }
    const { error } = await supabase.functions.invoke('change-own-password', { body: { newPassword: password } })
    if (error) {
      setLoginError(error.message)
      return
    }
    const { error: refreshError } = await supabase.auth.refreshSession()
    if (refreshError) {
      setLoginError(`Password changed, but session refresh failed: ${refreshError.message}`)
      return
    }
    if (user?.roleId) {
      const { data: pages, error: pagesError } = await supabase.from('role_pages').select('page_name').eq('role_id', user.roleId)
      if (pagesError) {
        setLoginError(`Password changed, but permissions could not be loaded: ${pagesError.message}`)
        return
      }
      setUser((current) => current ? { ...current, allowedPages: pages?.map((row) => row.page_name) ?? [] } : current)
    }
    setLoginError('')
    setMustChangePassword(false)
  }

  const showNotice = (message: string) => {
    setNotice(message)
    window.setTimeout(() => setNotice(''), 4500)
  }

  const saveOrganization = async (record: Organization, isNew: boolean) => {
    let id = record.id
    if (supabase) {
      if (!isNew) {
        const { error } = await supabase.from('organizations').update(orgToDb(record)).eq('id', id)
        if (error) throw new Error(error.message)
      } else {
        const { data, error } = await supabase.from('organizations').insert({ id, ...orgToDb(record) }).select('id').single()
        if (error) throw new Error(error.message)
        id = data.id
      }
    } else if (!id) id = makeId()
    const saved = { ...record, id }
    setOrganizations((current) => !isNew
      ? current.map((item) => item.id === record.id ? saved : item)
      : [saved, ...current])
  }

  const saveCollege = async (record: College, isNew: boolean) => {
    let id = record.id
    if (supabase) {
      if (!isNew) {
        const { error } = await supabase.from('colleges').update(collegeToDb(record)).eq('id', id)
        if (error) throw new Error(error.message)
      } else {
        const { data, error } = await supabase.from('colleges').upsert({ id, ...collegeToDb(record) }, { onConflict: 'id' }).select('id').single()
        if (error) throw new Error(error.message)
        id = data.id
      }
    } else if (!id) id = makeId()
    const saved = { ...record, id }
    setColleges((current) => !isNew ? current.map((item) => item.id === record.id ? saved : item) : [saved, ...current.filter((item) => item.id !== saved.id)])
    if (isNew) {
      if (supabase) {
        const { error: provisionError } = await supabase.functions.invoke('create-college-admin', { body: { collegeId: saved.id, code: saved.code } })
        if (provisionError) throw new Error(`College saved, but admin account setup failed: ${provisionError.message}`)
        showNotice(`College added. Its admin can sign in as ${saved.code} using the configured temporary password and must change it on first login.`)
      } else {
        showNotice(`College added. Demo login username: ${saved.code}; production account provisioning requires Supabase setup.`)
      }
    }
  }

  const savePeriod = async (period: PeriodTiming) => {
    const payload = { name: period.name, from_time: period.fromTime, to_time: period.toTime }
    let id = period.id
    if (supabase) {
      if (id) {
        const { error } = await supabase.from('period_timings').update(payload).eq('id', id)
        if (error) throw new Error(error.message)
      } else {
        const { data, error } = await supabase.from('period_timings').insert(payload).select('id').single()
        if (error) throw new Error(error.message)
        id = data.id
      }
    } else if (!id) id = makeId()
    setPeriods((current) => period.id
      ? current.map((item) => item.id === period.id ? { ...period, id } : item)
      : [...current, { ...period, id }].sort((a, b) => a.fromTime.localeCompare(b.fromTime)))
  }

  const saveTimetable = async (entry: TimetableEntry) => {
    const payload = { academic_year: entry.academicYear, class_name: entry.className, section: entry.section, day: entry.day, period_id: entry.periodId, subject: entry.subject, teacher: entry.teacher }
    let id = entry.id
    if (supabase) {
      if (id) {
        const { error } = await supabase.from('timetable_entries').update(payload).eq('id', id)
        if (error) throw new Error(error.message)
      } else {
        const { data, error } = await supabase.from('timetable_entries').insert(payload).select('id').single()
        if (error) throw new Error(error.message)
        id = data.id
      }
    } else if (!id) id = makeId()
    setTimetable((current) => entry.id ? current.map((item) => item.id === entry.id ? { ...entry, id } : item) : [...current, { ...entry, id }])
  }

  const updateModule = async (module: ModuleItem, selectedPages: string[]) => {
    if (supabase) {
      const { error } = await supabase.rpc('set_module_pages', { p_module_id: module.id, p_page_names: selectedPages })
      if (error) throw new Error(error.message)
    }
    setModules((current) => current.map((item) => item.id === module.id ? { ...item, pages: selectedPages } : item))
    showNotice(`${module.name} pages updated.`)
  }

  if (user && mustChangePassword) {
    return <div className="login-shell"><div className="login-brand"><span className="brand-icon"><GraduationCap size={24} /></span><span>Campus<span className="brand-accent">Flow</span></span></div>
      <section className="login-card"><div className="eyebrow">SECURE YOUR ACCOUNT</div><h1>Update your password</h1><p>Your college administrator account uses a temporary password. Set a new password to continue.</p>
        <form onSubmit={changeTemporaryPassword} className="login-form"><label>New password<input name="newPassword" type="password" minLength={8} required /></label><label>Confirm new password<input name="confirmPassword" type="password" minLength={8} required /></label>{loginError && <div className="form-error">{loginError}</div>}<button className="button button-primary full-button">Save password <ArrowRight size={16} /></button></form>
        <button className="login-signout" onClick={() => void signOut()}>Sign out</button>
      </section></div>
  }

  if (!user) {
    return (
      <div className="login-shell">
        <div className="login-brand"><span className="brand-icon"><GraduationCap size={24} /></span><span>Campus<span className="brand-accent">Flow</span></span></div>
        <section className="login-card">
          <div className="eyebrow">COLLEGE MANAGEMENT PLATFORM</div>
          <h1>Welcome back</h1>
          <p>Sign in to your campus workspace.</p>
          <form onSubmit={login} className="login-form">
            {isSupabaseConfigured ? <>
              <label>Email or admin code<input name="email" type="text" placeholder="you@college.edu or admin.collegecode" required /></label>
              <label>Password<input name="password" type="password" placeholder="Enter your password" required /></label>
            </> : <>
              <label>Preview role<select name="role"><option value="super_admin">Super Admin</option><option value="college_admin">College Admin</option><option value="teacher">Teacher</option><option value="student">Student</option></select></label>
              <div className="demo-hint"><ShieldCheck size={16} /> Demo mode — connect Supabase to enable secure sign-in.</div>
            </>}
            {loginError && <div className="form-error">{loginError}</div>}
            <button className="button button-primary full-button" type="submit">Sign in <ArrowRight size={16} /></button>
          </form>
          <div className="login-foot"><ShieldCheck size={15} /> Secure access for your campus community</div>
        </section>
        <div className="login-legal">CampusFlow · College ERP</div>
      </div>
    )
  }

  const navGroups = isSuperAdmin
    ? [{ name: 'ADMINISTRATION', items: ['Organizations', 'College', 'Modules'] }]
    : menuGroups.map((group) => ({ name: group.name.toUpperCase(), items: user.allowedPages ? group.items.filter((item) => user.allowedPages?.includes(item)) : group.items })).filter((group) => group.items.length > 0)
  const pageTitle = page.startsWith('New ') ? page.slice(4) : page.startsWith('Edit ') ? page.slice(5) : page
  const preferredPortal = user.role === 'Teacher' ? 'STAFF PORTAL' : user.role === 'Student' ? 'STUDENT PORTAL' : ''
  const currentGroup = navGroups.find((group) => group.items.includes(page) && (!page.startsWith('My ') || !preferredPortal || group.name === preferredPortal))
    ?? navGroups.find((group) => group.items.includes(page))
  const setCurrentPage = (nextPage: string) => {
    setPage(nextPage)
    setSearch('')
    setPageNumber(1)
    setEditing(null)
  }
  const openNew = (label: string) => { setEditing(null); setPage(`New ${label}`) }
  const openEdit = (label: string, id: string) => { setEditing(id); setPage(`Edit ${label}`) }

  return (
    <div className={`app-shell ${collapsed ? 'sidebar-collapsed' : ''}`}>
      <aside className="sidebar">
        <div className="sidebar-brand">
          <span className="brand-icon"><GraduationCap size={22} /></span>
          {!collapsed && <span className="brand-word">Campus<span className="brand-accent">Flow</span></span>}
        </div>
        <button className="sidebar-toggle" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          {collapsed ? <Menu size={19} /> : <ArrowLeft size={18} />}
        </button>
        <div className="sidebar-scroll">
          {navGroups.map((group) => {
            const isExpanded = isSuperAdmin || expanded === group.name
            return <div className="nav-group" key={group.name}>
              {!isSuperAdmin && <button className="nav-group-title" onClick={() => setExpanded(isExpanded ? '' : group.name)} title={group.name}>
                <span>{group.name}</span><ChevronDown size={14} className={isExpanded ? '' : 'chevron-closed'} />
              </button>}
              {isExpanded && group.items.map((item, index) => {
                const active = page === item || pageTitle === item
                const Icon = isSuperAdmin ? [Building2, GraduationCap, Settings2][index] : iconForGroup(group.name)
                return <button key={`${group.name}-${item}`} className={`nav-item ${active ? 'active' : ''}`} onClick={() => setCurrentPage(item)} title={collapsed ? item : undefined}>
                  <Icon size={18} /><span>{item}</span>
                </button>
              })}
            </div>
          })}
        </div>
        <div className="sidebar-user">
          <div className="avatar">{user.name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</div>
          {!collapsed && <div className="user-copy"><strong>{user.name}</strong><span>{user.role}</span></div>}
          <button className="icon-button logout-button" onClick={signOut} title="Sign out"><LogOut size={17} /></button>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
        <div className="topbar-left"><button className="mobile-menu icon-button" onClick={() => setCollapsed(false)} aria-label="Open navigation"><Menu size={19} /></button><div className="breadcrumb"><span>Workspace</span><ChevronRight size={14} /><strong>{pageTitle}</strong></div></div>
          <div className="topbar-actions"><span className={`connection ${isSupabaseConfigured ? 'connected' : ''}`}><i />{isSupabaseConfigured ? 'Connected' : 'Demo data'}</span><button className="icon-button" aria-label="Notifications"><Bell size={18} /></button><div className="top-avatar">{user.name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</div></div>
        </header>

        <div className="content-area">
          {notice && <div className="toast"><Check size={16} />{notice}<button onClick={() => setNotice('')} aria-label="Dismiss"><X size={15} /></button></div>}
          {loading && <div className="loading-bar" />}
          <div className="page-heading">
            <div><div className="eyebrow">{currentGroup?.name ?? 'CAMPUS MANAGEMENT'}</div><h1>{pageTitle}</h1><p>{descriptionFor(pageTitle, user)}</p></div>
            {page === 'Organizations' && <button className="button button-primary" onClick={() => openNew('Organization')}><Plus size={17} /> Add Organization</button>}
            {page === 'College' && <button className="button button-primary" onClick={() => openNew('College')}><Plus size={17} /> Add College</button>}
            {page === 'Period Timings' && <button className="button button-primary" onClick={() => openNew('Period')}><Plus size={17} /> Add Period</button>}
            {page === 'Time Table' && <button className="button button-primary" onClick={() => openNew('Time Table')}><Plus size={17} /> Add Time Table</button>}
          </div>

          {(page === 'Organizations' || page === 'College') && <RecordList
            kind={page} organizations={organizations} colleges={colleges} search={search}
            pageNumber={pageNumber} setSearch={(value) => { setSearch(value); setPageNumber(1) }}
            setPageNumber={setPageNumber} onEdit={openEdit} />
          }
          {(page === 'New Organization' || page === 'Edit Organization') && <OrganizationForm
            initial={editing ? organizations.find((item) => item.id === editing) : undefined}
            onCancel={() => setCurrentPage('Organizations')}
            onSave={async (record, isNew) => { await saveOrganization(record, isNew); setCurrentPage('Organizations'); showNotice('Organization saved successfully.') }} />}
          {(page === 'New College' || page === 'Edit College') && <CollegeForm
            organizations={organizations} initial={editing ? colleges.find((item) => item.id === editing) : undefined}
            onCancel={() => setCurrentPage('College')}
            onSave={async (record, isNew) => { await saveCollege(record, isNew); setCurrentPage('College') }} />}
          {page === 'Modules' && <ModulesPage modules={modules} onSave={updateModule} />}
          {(page === 'Period Timings' || page === 'New Period' || page === 'Edit Period') && (page === 'Period Timings'
            ? <PeriodList periods={periods} onEdit={(id) => openEdit('Period', id)} />
            : <PeriodForm initial={editing ? periods.find((item) => item.id === editing) : undefined} onCancel={() => setCurrentPage('Period Timings')} onSave={async (record) => { await savePeriod(record); setCurrentPage('Period Timings'); showNotice('Period timing saved.') }} />)}
          {(page === 'Time Table' || page === 'New Time Table' || page === 'Edit Time Table') && (page === 'Time Table'
            ? <TimetableList entries={timetable} periods={periods} colleges={colleges} onEdit={(id) => openEdit('Time Table', id)} />
            : <TimetableForm initial={editing ? timetable.find((item) => item.id === editing) : undefined} periods={periods} onCancel={() => setCurrentPage('Time Table')} onSave={async (record) => { await saveTimetable(record); setCurrentPage('Time Table'); showNotice('Timetable entry saved.') }} />)}
          {page === 'View Time Table' && <ViewTimetable entries={timetable} periods={periods} user={user} />}
          {page === 'Staff Time Table' && <StaffTimetable entries={timetable} periods={periods} />}
          {page.startsWith('My ') && page.toLowerCase().includes('time table') && <ViewTimetable entries={timetable} periods={periods} user={user} />}
          {page !== 'Organizations' && page !== 'College' && page !== 'Modules' && !['New Organization', 'Edit Organization', 'New College', 'Edit College', 'Period Timings', 'New Period', 'Edit Period', 'Time Table', 'New Time Table', 'Edit Time Table', 'View Time Table', 'Staff Time Table'].includes(page) && !(page.startsWith('My ') && page.toLowerCase().includes('time table')) && <Placeholder page={pageTitle} group={currentGroup?.name ?? 'CAMPUS MANAGEMENT'} />}
        </div>
      </main>
    </div>
  )
}

function iconForGroup(group: string) {
  if (group.includes('STUDENT')) return Users
  if (group.includes('STAFF')) return GraduationCap
  if (group.includes('TIME TABLE')) return CalendarDays
  if (group.includes('ATTENDANCE')) return Check
  if (group.includes('EXAM')) return SlidersHorizontal
  if (group.includes('SYSTEM')) return Settings2
  if (group.includes('APP SETTINGS')) return LayoutDashboard
  return Building2
}

function descriptionFor(page: string, user: AppUser) {
  const descriptions: Record<string, string> = {
    Organizations: 'Manage your organization profile, modules, and access.',
    College: 'Manage colleges and the campuses associated with your organization.',
    Modules: 'Configure the modules and pages available to each organization.',
    'Period Timings': 'Set up the teaching periods used across your timetable.',
    'Time Table': 'Create and manage class, section, and teacher schedules.',
    'View Time Table': 'Review the weekly schedule by academic year and class.',
    'Staff Time Table': 'Review weekly teaching schedules by staff member.',
  }
  return descriptions[page] ?? (user.role === 'Super Admin' ? 'Manage your CollegeERP workspace.' : 'Your campus workspace at a glance.')
}

function RecordList({ kind, organizations, colleges, search, pageNumber, setSearch, setPageNumber, onEdit }: {
  kind: 'Organizations' | 'College'; organizations: Organization[]; colleges: College[]; search: string
  pageNumber: number; setSearch: (value: string) => void; setPageNumber: (value: number) => void
  onEdit: (kind: string, id: string) => void
}) {
  const rows = kind === 'Organizations' ? organizations : colleges
  const filtered = (kind === 'Organizations' ? organizations : colleges).filter((row) => row.name.toLowerCase().includes(search.toLowerCase()))
  const pageSize = 25
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const currentRows = filtered.slice((pageNumber - 1) * pageSize, pageNumber * pageSize)
  return <section className="panel data-panel">
    <div className="table-toolbar"><div><h2>{kind === 'Organizations' ? 'Organizations' : 'Colleges'} <span className="count-pill">{filtered.length}</span></h2><p>All {kind.toLowerCase()} in your workspace</p></div>
      <label className="search-box"><Search size={16} /><input placeholder={`Search ${kind === 'Organizations' ? 'organization' : 'college'} name`} value={search} onChange={(event) => setSearch(event.target.value)} /><kbd>⌘ K</kbd></label>
    </div>
    {rows.length === 0 ? <EmptyState title={`No ${kind.toLowerCase()} yet`} text={`Add your first ${kind === 'Organizations' ? 'organization' : 'college'} to get started.`} /> : filtered.length === 0 ? <EmptyState title="No results found" text="Try another search term." /> :
      <div className="table-scroll"><table><thead><tr><th>CODE</th><th>NAME</th>{kind === 'College' && <th>COMPANY</th>}<th>{kind === 'College' ? 'ORGANIZATION' : 'ORGANISATION'}</th><th>EMAIL ID</th><th>STATUS</th><th></th></tr></thead>
        <tbody>{currentRows.map((row) => {
          const college = row as College
          const organization = organizations.find((item) => item.id === college.organizationId)
          return <tr key={row.id}><td><span className="code-label">{row.code || '—'}</span></td><td><div className="name-cell"><span className="table-avatar">{row.name.slice(0, 1).toUpperCase()}</span><strong>{row.name}</strong></div></td>
            {kind === 'College' && <td>{row.location || '—'}</td>}<td>{kind === 'College' ? organization?.name ?? '—' : row.name}</td><td>{row.email || '—'}</td><td><span className={`status ${row.isActive ? 'status-active' : 'status-inactive'}`}><i />{row.isActive ? 'Active' : 'Inactive'}</span></td>
            <td><button className="button button-quiet button-small" onClick={() => onEdit(kind === 'Organizations' ? 'Organization' : 'College', row.id)}>Edit <ArrowRight size={14} /></button></td></tr>
        })}</tbody></table></div>}
    <div className="table-footer"><span>Showing <strong>{filtered.length ? (pageNumber - 1) * pageSize + 1 : 0}–{Math.min(pageNumber * pageSize, filtered.length)}</strong> of <strong>{filtered.length}</strong> records · 25 per page</span>
      <div className="pagination"><button aria-label="First page" disabled={pageNumber === 1} onClick={() => setPageNumber(1)}><ChevronsLeft size={16} /></button><button aria-label="Previous page" disabled={pageNumber === 1} onClick={() => setPageNumber(pageNumber - 1)}><ChevronLeft size={16} /></button><span>Page <strong>{pageNumber}</strong> of <strong>{pageCount}</strong></span><button aria-label="Next page" disabled={pageNumber >= pageCount} onClick={() => setPageNumber(pageNumber + 1)}><ChevronRight size={16} /></button><button aria-label="Last page" disabled={pageNumber >= pageCount} onClick={() => setPageNumber(pageCount)}><ChevronsRight size={16} /></button></div>
    </div>
  </section>
}

function OrganizationForm({ initial, onCancel, onSave }: { initial?: Organization; onCancel: () => void; onSave: (record: Organization, isNew: boolean) => Promise<void> }) {
  return <EntityForm title="Organization details" subtitle="Fill in the organization profile and choose which modules to enable." initial={initial} organizations={[]} kind="organization" onCancel={onCancel} onSave={onSave} />
}

function CollegeForm({ organizations, initial, onCancel, onSave }: { organizations: Organization[]; initial?: College; onCancel: () => void; onSave: (record: College, isNew: boolean) => Promise<void> }) {
  return <EntityForm title="College details" subtitle="Add a college under an organization and configure its access." initial={initial} organizations={organizations} kind="college" onCancel={onCancel} onSave={onSave} />
}

function EntityForm({ title, subtitle, initial, organizations, kind, onCancel, onSave }: {
  title: string; subtitle: string; initial?: Organization | College; organizations: Organization[]; kind: 'organization' | 'college'
  onCancel: () => void; onSave: (record: never, isNew: boolean) => Promise<void>
}) {
  const [recordId] = useState(() => initial?.id ?? (supabase ? globalThis.crypto.randomUUID() : makeId()))
  const [selectedModules, setSelectedModules] = useState<string[]>(initial?.modules ?? [])
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const saveForm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const common = Object.fromEntries(fields.map(([key]) => [key, String(form.get(key) ?? '')])) as Record<string, string>
    const id = recordId
    if (logoFile && logoFile.size > 2 * 1024 * 1024) {
      setError('Logo file must be 2 MB or smaller.')
      return
    }
    const organizationId = String(form.get('organizationId') ?? '')
    if (kind === 'college' && !organizationId) {
      setError('Select an organization before saving this college.')
      return
    }
    setSaving(true)
    setError('')
    try {
      let logo = logoFile?.name ?? initial?.logo ?? ''
      if (logoFile && supabase) {
        const safeName = logoFile.name.replace(/[^a-zA-Z0-9._-]/g, '-')
        const path = `${kind}/${id}/${safeName}`
        const { error: uploadError } = await supabase.storage.from('college-logos').upload(path, logoFile, { upsert: true, contentType: logoFile.type })
        if (uploadError) throw new Error(`Logo upload failed: ${uploadError.message}`)
        logo = path
      }
      const base = { ...common, id, modules: selectedModules, logo, isActive: form.get('isActive') === 'on' }
      const record = kind === 'college'
        ? { ...base, organizationId, licenseValidFrom: String(form.get('licenseValidFrom') ?? ''), licenseValidTo: String(form.get('licenseValidTo') ?? '') }
        : base
      await onSave(record as never, !initial)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to save this record.')
    } finally {
      setSaving(false)
    }
  }
  return <form className="panel entity-form" onSubmit={saveForm}>
    <div className="form-section-heading"><div><h2>{title}</h2><p>{subtitle}</p></div><span className="required-note"><i /> Required fields</span></div>
    <div className="form-grid">
      {kind === 'college' && <label className="field"><span>Organization <b>*</b></span><select name="organizationId" defaultValue={(initial as College | undefined)?.organizationId ?? ''} required><option value="">Select organization</option>{organizations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}</select></label>}
      {fields.map(([key, label]) => <label className="field" key={key}><span>{label}{['code', 'name', 'email'].includes(key) && <b> *</b>}</span><input name={key} type={key === 'email' ? 'email' : 'text'} defaultValue={String((initial as unknown as Record<string, unknown> | undefined)?.[key] ?? '')} required={['code', 'name', 'email'].includes(key)} placeholder={key === 'email' ? 'name@college.edu' : `Enter ${label.toLowerCase()}`} /></label>)}
      {kind === 'college' && <>
        <label className="field"><span>License Valid From</span><input name="licenseValidFrom" type="date" defaultValue={(initial as College | undefined)?.licenseValidFrom ?? ''} /></label>
        <label className="field"><span>License Valid To</span><input name="licenseValidTo" type="date" defaultValue={(initial as College | undefined)?.licenseValidTo ?? ''} /></label>
      </>}
      <div className="field full-span"><span>Modules</span><div className="module-chips">{moduleNames.map((name) => <label key={name} className={`check-chip ${selectedModules.includes(name) ? 'checked' : ''}`}><input type="checkbox" checked={selectedModules.includes(name)} onChange={(event) => setSelectedModules(event.target.checked ? [...selectedModules, name] : selectedModules.filter((item) => item !== name))} /><span>{name}</span>{selectedModules.includes(name) && <Check size={13} />}</label>)}</div></div>
      <label className="field"><span>Logo</span><span className="file-control"><input type="file" accept="image/*" onChange={(event) => setLogoFile(event.target.files?.[0] ?? null)} /><span>{logoFile?.name ?? initial?.logo ?? 'Choose an image file'} <ArrowDown size={14} /></span></span><small>PNG or JPG, up to 2 MB</small></label>
      <label className="field"><span>Record status</span><span className="switch-line"><input name="isActive" type="checkbox" defaultChecked={initial?.isActive ?? true} /><span>Active</span></span></label>
    </div>
    {error && <div className="form-error">{error}</div>}
    <div className="form-actions"><button type="button" className="button button-secondary" onClick={onCancel}>Cancel</button><button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Saving…' : initial ? 'Save changes' : `Add ${kind === 'organization' ? 'organization' : 'college'}`} <ArrowRight size={15} /></button></div>
  </form>
}

function ModulesPage({ modules, onSave }: { modules: ModuleItem[]; onSave: (module: ModuleItem, pages: string[]) => Promise<void> }) {
  const [selected, setSelected] = useState<ModuleItem | null>(null)
  const [checked, setChecked] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const pageMap = new Map(menuGroups.map((group) => [group.name, group.items]))
  const filtered = modules.filter((item) => item.name.toLowerCase().includes(query.toLowerCase()))
  const editModule = (module: ModuleItem) => { setSelected(module); setChecked(module.pages); setError('') }
  const save = async () => {
    if (!selected) return
    setSaving(true)
    setError('')
    try { await onSave(selected, checked); setSelected(null) } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to update module pages.') } finally { setSaving(false) }
  }
  return <section className="panel data-panel">
    <div className="table-toolbar"><div><h2>Application modules <span className="count-pill">{modules.length}</span></h2><p>Choose the pages available within each module.</p></div><label className="search-box"><Search size={16} /><input placeholder="Search modules" value={query} onChange={(event) => setQuery(event.target.value)} /></label></div>
    <div className="module-grid">{filtered.map((module, index) => <article className="module-card" key={module.id}><div className="module-card-top"><div className={`module-icon module-tone-${index % 5}`}>{module.name.slice(0, 1)}</div><span className="module-count">{module.pages.length} pages</span></div><h3>{module.name}</h3><p>Access and pages available to this module.</p><div className="module-card-bottom"><span>{module.pages.slice(0, 2).join(' · ') || 'No pages assigned'}</span><button className="button button-secondary button-small" onClick={() => editModule(module)}>Manage pages <ArrowRight size={14} /></button></div></article>)}</div>
    {selected && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null) }}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-heading"><div className="modal-heading"><div><div className="eyebrow">MODULE CONFIGURATION</div><h2 id="modal-heading">Manage pages</h2><p>Choose the pages enabled for <strong>{selected.name}</strong>.</p></div><button className="icon-button" onClick={() => setSelected(null)} aria-label="Close dialog"><X size={18} /></button></div>
      <div className="page-select-list"><table className="page-select-table"><thead><tr><th>PAGE NAME</th><th>ASSIGNED</th></tr></thead><tbody>{(pageMap.get(selected.name) ?? selected.pages).map((page) => <tr key={page}><td>{page}</td><td><label className="page-select"><span className="fake-checkbox">{checked.includes(page) && <Check size={13} />}</span><input aria-label={`Assign ${page}`} type="checkbox" checked={checked.includes(page)} onChange={(event) => setChecked(event.target.checked ? [...checked, page] : checked.filter((item) => item !== page))} /></label></td></tr>)}</tbody></table></div>
      {error && <div className="form-error">{error}</div>}<div className="modal-actions"><button className="button button-secondary" onClick={() => setSelected(null)}>Cancel</button><button className="button button-primary" onClick={() => void save()} disabled={saving}>{saving ? 'Saving…' : 'Save pages'} <Check size={15} /></button></div></section></div>}
  </section>
}

function PeriodList({ periods, onEdit }: { periods: PeriodTiming[]; onEdit: (id: string) => void }) {
  return <section className="panel data-panel"><div className="table-toolbar"><div><h2>Period timings <span className="count-pill">{periods.length}</span></h2><p>Teaching periods configured for the campus.</p></div></div>
    {periods.length ? <div className="table-scroll"><table><thead><tr><th>PERIOD NAME</th><th>FROM TIME</th><th>TO TIME</th><th></th></tr></thead><tbody>{periods.map((period) => <tr key={period.id}><td><div className="name-cell"><span className="table-icon"><Clock3 size={16} /></span><strong>{period.name}</strong></div></td><td>{formatTime(period.fromTime)}</td><td>{formatTime(period.toTime)}</td><td><button className="button button-quiet button-small" onClick={() => onEdit(period.id)}>Edit <ArrowRight size={14} /></button></td></tr>)}</tbody></table></div> : <EmptyState title="No periods created" text="Add a period to use it in your timetable." />}
    <div className="table-footer"><span>{periods.length} period timings</span><span>Times are shown in local campus time</span></div></section>
}

function PeriodForm({ initial, onCancel, onSave }: { initial?: PeriodTiming; onCancel: () => void; onSave: (record: PeriodTiming) => Promise<void> }) {
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const fromTime = String(form.get('fromTime'))
    const toTime = String(form.get('toTime'))
    if (fromTime >= toTime) { setError('End time must be later than start time.'); return }
    setSaving(true)
    try { await onSave({ id: initial?.id ?? '', name: String(form.get('name')), fromTime, toTime }) } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to save period.') } finally { setSaving(false) }
  }
  return <form className="panel entity-form compact-form" onSubmit={submit}><div className="form-section-heading"><div><h2>{initial ? 'Edit period' : 'Add period'}</h2><p>Set a name and time range for this teaching period.</p></div></div><div className="form-grid compact-grid">
    <label className="field"><span>Period Name <b>*</b></span><input name="name" required defaultValue={initial?.name ?? ''} placeholder="e.g. Period 1" /></label>
    <label className="field"><span>From Time <b>*</b></span><input name="fromTime" type="time" required defaultValue={initial?.fromTime ?? ''} /></label>
    <label className="field"><span>To Time <b>*</b></span><input name="toTime" type="time" required defaultValue={initial?.toTime ?? ''} /></label>
  </div>{error && <div className="form-error">{error}</div>}<div className="form-actions"><button type="button" className="button button-secondary" onClick={onCancel}>Cancel</button><button className="button button-primary" disabled={saving}>{saving ? 'Saving…' : 'Save period'} <ArrowRight size={15} /></button></div></form>
}

function TimetableList({ entries, periods, colleges, onEdit }: { entries: TimetableEntry[]; periods: PeriodTiming[]; colleges: College[]; onEdit: (id: string) => void }) {
  const [query, setQuery] = useState('')
  const filtered = entries.filter((entry) => `${entry.academicYear} ${entry.className} ${entry.section} ${entry.day} ${entry.subject} ${entry.teacher}`.toLowerCase().includes(query.toLowerCase()))
  return <section className="panel data-panel"><div className="table-toolbar"><div><h2>Class timetable <span className="count-pill">{entries.length}</span></h2><p>Schedule subjects and teachers for each class and day.</p></div><label className="search-box"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search timetable" /></label></div>
    {filtered.length ? <div className="table-scroll"><table><thead><tr><th>ACADEMIC YEAR</th><th>CLASS</th><th>SECTION</th><th>DAY</th><th>PERIOD NAME</th><th>SUBJECT / TEACHER</th><th></th></tr></thead><tbody>{filtered.map((entry) => <tr key={entry.id}><td>{entry.academicYear}</td><td><strong>{entry.className}</strong></td><td>{entry.section}</td><td>{entry.day}</td><td>{periods.find((period) => period.id === entry.periodId)?.name ?? '—'}</td><td><strong>{entry.subject}</strong><small className="cell-subtext">{entry.teacher}</small></td><td><button className="button button-quiet button-small" onClick={() => onEdit(entry.id)}>Edit <ArrowRight size={14} /></button></td></tr>)}</tbody></table></div> : <EmptyState title="No timetable entries" text="Create an entry to start building a class schedule." />}
    <div className="table-footer"><span>{filtered.length} timetable entries</span><span>{colleges.length} colleges</span></div></section>
}

function TimetableForm({ initial, periods, onCancel, onSave }: { initial?: TimetableEntry; periods: PeriodTiming[]; onCancel: () => void; onSave: (record: TimetableEntry) => Promise<void> }) {
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setSaving(true)
    try {
      await onSave({ id: initial?.id ?? '', academicYear: String(form.get('academicYear')), className: String(form.get('className')), section: String(form.get('section')), day: String(form.get('day')), periodId: String(form.get('periodId')), subject: String(form.get('subject')), teacher: String(form.get('teacher')) })
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to save timetable entry.') } finally { setSaving(false) }
  }
  return <form className="panel entity-form compact-form" onSubmit={submit}><div className="form-section-heading"><div><h2>{initial ? 'Edit timetable entry' : 'Add timetable entry'}</h2><p>Schedule one subject and teacher for a class period.</p></div></div>
    <div className="form-grid compact-grid"><label className="field"><span>Academic year <b>*</b></span><input name="academicYear" required defaultValue={initial?.academicYear ?? '2025-2026'} /></label><label className="field"><span>Class <b>*</b></span><input name="className" required defaultValue={initial?.className ?? ''} placeholder="e.g. I B.Sc Computer Science" /></label><label className="field"><span>Section <b>*</b></span><input name="section" required defaultValue={initial?.section ?? ''} /></label>
      <label className="field"><span>Day <b>*</b></span><select name="day" defaultValue={initial?.day ?? 'Monday'}>{days.map((day) => <option key={day}>{day}</option>)}</select></label><label className="field"><span>Period Name <b>*</b></span><select name="periodId" defaultValue={initial?.periodId ?? ''} required><option value="">Select period</option>{periods.map((period) => <option key={period.id} value={period.id}>{period.name} · {formatTime(period.fromTime)}–{formatTime(period.toTime)}</option>)}</select></label><label className="field"><span>Subject Name <b>*</b></span><input name="subject" required defaultValue={initial?.subject ?? ''} /></label><label className="field"><span>Teacher <b>*</b></span><input name="teacher" required defaultValue={initial?.teacher ?? ''} /></label></div>
    {error && <div className="form-error">{error}</div>}<div className="form-actions"><button type="button" className="button button-secondary" onClick={onCancel}>Cancel</button><button className="button button-primary" disabled={saving}>{saving ? 'Saving…' : 'Save timetable'} <ArrowRight size={15} /></button></div></form>
}

function ViewTimetable({ entries, periods, user }: { entries: TimetableEntry[]; periods: PeriodTiming[]; user: AppUser }) {
  const [academicYear, setAcademicYear] = useState('2025-2026')
  const [className, setClassName] = useState(user.role === 'Student' ? user.className ?? '' : '')
  const [section, setSection] = useState(user.role === 'Student' ? user.section ?? '' : '')
  const [applied, setApplied] = useState(user.role === 'Student' || user.role === 'Teacher')
  const classes = Array.from(new Set(entries.map((entry) => entry.className)))
  const visible = entries.filter((entry) => entry.academicYear === academicYear && (!className || entry.className === className) && (!section || entry.section === section) && (user.role !== 'Teacher' || entry.teacher === user.name))
  const activeDays = days.filter((day) => visible.some((entry) => entry.day === day))
  const orderedPeriods = [...periods].sort((a, b) => a.fromTime.localeCompare(b.fromTime))
  return <section className="panel schedule-panel"><div className="filter-bar"><label className="field"><span>Academic year</span><select value={academicYear} onChange={(event) => setAcademicYear(event.target.value)}><option>2025-2026</option>{Array.from(new Set(entries.map((entry) => entry.academicYear))).filter((year) => year !== '2025-2026').map((year) => <option key={year}>{year}</option>)}</select></label>
    <label className="field"><span>Class</span><select value={className} onChange={(event) => setClassName(event.target.value)}><option value="">All classes</option>{classes.map((name) => <option key={name}>{name}</option>)}</select></label>
    <label className="field"><span>Section</span><input value={section} onChange={(event) => setSection(event.target.value)} placeholder="All sections" /></label><button className="button button-primary filter-button" onClick={() => setApplied(true)}><SlidersHorizontal size={15} /> Apply filters</button></div>
    {applied && visible.length > 0 ? <div className="schedule-scroll"><table className="schedule-table"><thead><tr><th>DAY</th>{orderedPeriods.map((period) => <th key={period.id}>{period.name}<small>{formatTime(period.fromTime)}</small></th>)}</tr></thead><tbody>{activeDays.map((day) => <tr key={day}><th>{day}</th>{orderedPeriods.map((period) => { const entry = visible.find((item) => item.day === day && item.periodId === period.id); return <td key={period.id}>{entry ? <div className="schedule-cell"><strong>{entry.subject}</strong><span>{entry.teacher}</span></div> : <span className="empty-period">—</span>}</td> })}</tr>)}</tbody></table></div> : <EmptyState title={applied ? 'No timetable found' : 'Set your filters'} text={applied ? 'No scheduled classes match the selected filters.' : 'Choose an academic year, class, and section to view a timetable.'} />}
    <div className="schedule-note"><CalendarDays size={15} /> Unscheduled periods are shown as dashes.</div>
  </section>
}

function StaffTimetable({ entries, periods }: { entries: TimetableEntry[]; periods: PeriodTiming[] }) {
  const [teacher, setTeacher] = useState('')
  const [applied, setApplied] = useState(false)
  const teachers = Array.from(new Set(entries.map((entry) => entry.teacher)))
  const visible = entries.filter((entry) => entry.teacher === teacher)
  const activeDays = days.filter((day) => visible.some((entry) => entry.day === day))
  const orderedPeriods = [...periods].sort((a, b) => a.fromTime.localeCompare(b.fromTime))
  return <section className="panel schedule-panel"><div className="filter-bar staff-filter"><label className="field"><span>Teacher</span><select value={teacher} onChange={(event) => setTeacher(event.target.value)}><option value="">Select a teacher</option>{teachers.map((name) => <option key={name}>{name}</option>)}</select></label><button className="button button-primary filter-button" onClick={() => setApplied(true)}><SlidersHorizontal size={15} /> Apply filter</button></div>
    {applied && visible.length ? <div className="schedule-scroll"><table className="schedule-table"><thead><tr><th>DAY</th>{orderedPeriods.map((period) => <th key={period.id}>{period.name}<small>{formatTime(period.fromTime)}</small></th>)}</tr></thead><tbody>{activeDays.map((day) => <tr key={day}><th>{day}</th>{orderedPeriods.map((period) => { const entry = visible.find((item) => item.day === day && item.periodId === period.id); return <td key={period.id}>{entry ? <div className="schedule-cell"><strong>{entry.subject}</strong><span>{entry.className} · {entry.section}</span></div> : <span className="empty-period">—</span>}</td> })}</tr>)}</tbody></table></div> : <EmptyState title={applied ? 'No timetable found' : 'Choose a teacher'} text={applied ? 'There are no scheduled classes for this teacher.' : 'Select a teacher to view their weekly timetable.'} />}
    <div className="schedule-note"><CalendarDays size={15} /> Unscheduled periods are shown as dashes.</div>
  </section>
}

function Placeholder({ page, group }: { page: string; group: string }) {
  return <section className="placeholder-panel"><div className="placeholder-illustration"><LayoutDashboard size={30} /></div><div className="eyebrow">{group}</div><h2>{page}</h2><p>This page is ready for the next implementation phase. Navigation and role-based access are in place.</p><span className="coming-soon"><CircleHelp size={14} /> Module workspace</span></section>
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return <div className="empty-state"><div className="empty-icon"><Search size={20} /></div><strong>{title}</strong><span>{text}</span></div>
}

function formatTime(value: string) {
  const [hour, minute] = value.split(':').map(Number)
  if (Number.isNaN(hour) || Number.isNaN(minute)) return value
  const suffix = hour >= 12 ? 'PM' : 'AM'
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${suffix}`
}

export default App
