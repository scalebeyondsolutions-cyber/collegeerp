import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return respond({ error: 'Method not allowed' }, 405)

  const authorization = request.headers.get('Authorization')
  if (!authorization) return respond({ error: 'Authentication required' }, 401)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const initialPassword = Deno.env.get('COLLEGE_INITIAL_PASSWORD')
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !initialPassword) {
    return respond({ error: 'Required function secrets are not configured.' }, 500)
  }

  const callerClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } } })
  const { data: callerData, error: callerError } = await callerClient.auth.getUser()
  if (callerError || !callerData.user) return respond({ error: 'Invalid authentication.' }, 401)

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } })
  const { data: callerProfile, error: profileError } = await admin.from('profiles').select('role').eq('id', callerData.user.id).single()
  if (profileError || callerProfile.role !== 'super_admin') return respond({ error: 'Only a super administrator can provision college accounts.' }, 403)

  let collegeId: string
  try {
    const body = await request.json()
    collegeId = String(body.collegeId ?? '')
  } catch {
    return respond({ error: 'Invalid request body.' }, 400)
  }

  const { data: college, error: collegeError } = await admin.from('colleges').select('id,code,name,modules').eq('id', collegeId).single()
  if (collegeError || !college) return respond({ error: 'College was not found.' }, 404)

  const email = `admin.${college.code.toLowerCase().replace(/[^a-z0-9.-]/g, '-')}@collegeerp.app`
  const { data: globalRole, error: globalRoleError } = await admin.from('roles').select('id').eq('role_key', 'college_admin').is('college_id', null).single()
  if (globalRoleError || !globalRole) return respond({ error: 'The College Admin role is missing.' }, 500)

  const { data: role, error: roleError } = await admin.from('roles').upsert(
    { college_id: college.id, name: 'Administration', role_key: 'administration' },
    { onConflict: 'college_id,role_key' },
  ).select('id').single()
  if (roleError || !role) return respond({ error: `Unable to create the Administration role: ${roleError?.message ?? 'unknown error'}` }, 500)

  const existingUsers = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
  if (existingUsers.error) return respond({ error: `Unable to check college admin account: ${existingUsers.error.message}` }, 500)
  let authUser = existingUsers.data.users.find((item) => item.email?.toLowerCase() === email)
  if (!authUser) {
    const created = await admin.auth.admin.createUser({
      email,
      password: initialPassword,
      email_confirm: true,
      user_metadata: { full_name: `${college.name} Administrator`, role: 'college_admin', college_id: college.id, must_change_password: true },
      app_metadata: { role: 'college_admin', college_id: college.id, must_change_password: true },
    })
    if (created.error) return respond({ error: `Unable to create college admin account: ${created.error.message}` }, 500)
    authUser = created.data.user
  } else {
    const { error: metadataError } = await admin.auth.admin.updateUserById(authUser.id, {
      user_metadata: { ...authUser.user_metadata, role: 'college_admin', college_id: college.id, must_change_password: authUser.user_metadata.must_change_password ?? true },
      app_metadata: { ...authUser.app_metadata, role: 'college_admin', college_id: college.id, must_change_password: authUser.app_metadata.must_change_password ?? true },
    })
    if (metadataError) return respond({ error: `Unable to update college admin account: ${metadataError.message}` }, 500)
  }

  const { error: userProfileError } = await admin.from('profiles').upsert({
    id: authUser.id,
    full_name: `${college.name} Administrator`,
    role: 'college_admin',
    role_id: role.id,
    college_id: college.id,
  })
  if (userProfileError) return respond({ error: `Unable to assign college admin role: ${userProfileError.message}` }, 500)

  const moduleNames = Array.isArray(college.modules) ? college.modules : []
  const { data: selectedModules, error: modulesError } = await admin.from('modules').select('id').in('name', moduleNames)
  if (modulesError) return respond({ error: `Unable to load enabled modules: ${modulesError.message}` }, 500)
  const { error: clearPagesError } = await admin.from('role_pages').delete().eq('role_id', role.id)
  if (clearPagesError) return respond({ error: `Unable to clear old Administration permissions: ${clearPagesError.message}` }, 500)
  if (selectedModules?.length) {
    const { data: pages, error: pagesError } = await admin.from('module_pages').select('module_id,page_name').in('module_id', selectedModules.map((item) => item.id))
    if (pagesError) return respond({ error: `Unable to load module pages: ${pagesError.message}` }, 500)
    if (pages?.length) {
      const { error: assignError } = await admin.from('role_pages').insert(pages.map((page) => ({ role_id: role.id, module_id: page.module_id, page_name: page.page_name })))
      if (assignError) return respond({ error: `Unable to assign pages to the Administration role: ${assignError.message}` }, 500)
    }
  }

  return respond({ email, username: `admin.${college.code}`, role: 'Administration', mustChangePassword: true }, 200)
})

function respond(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}
