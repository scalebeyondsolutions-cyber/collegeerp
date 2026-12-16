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
  if (!supabaseUrl || !anonKey || !serviceRoleKey) return respond({ error: 'Required function secrets are not configured.' }, 500)

  const callerClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } } })
  const { data: callerData, error: callerError } = await callerClient.auth.getUser()
  if (callerError || !callerData.user) return respond({ error: 'Invalid authentication.' }, 401)

  let newPassword: string
  try {
    const body = await request.json()
    newPassword = String(body.newPassword ?? '')
  } catch {
    return respond({ error: 'Invalid request body.' }, 400)
  }
  if (newPassword.length < 8) return respond({ error: 'Use at least 8 characters for your new password.' }, 400)
  if (callerData.user.app_metadata.must_change_password !== true) return respond({ error: 'A temporary password is not pending for this account.' }, 409)

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } })
  const { error: updateError } = await admin.auth.admin.updateUserById(callerData.user.id, {
    password: newPassword,
    app_metadata: { ...callerData.user.app_metadata, must_change_password: false },
  })
  if (updateError) return respond({ error: `Unable to update password: ${updateError.message}` }, 500)
  return respond({ updated: true }, 200)
})

function respond(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}
