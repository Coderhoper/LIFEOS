import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
  'content-type': 'application/json',
}
const storageBuckets = ['avatars', 'documents', 'project-media', 'trade-media', 'data-exports']

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders })
}

function decodeClaims(token: string): Record<string, unknown> | null {
  const payload = token.split('.')[1]
  if (!payload) return null
  try {
    const normalized = payload.replaceAll('-', '+').replaceAll('_', '/')
    return JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')))
  } catch {
    return null
  }
}

function hasRecentPasswordAuth(claims: Record<string, unknown>) {
  const methods = claims.amr
  if (!Array.isArray(methods)) return false
  const now = Math.floor(Date.now() / 1000)
  return methods.some((entry) => {
    if (!entry || typeof entry !== 'object') return false
    const method = entry as { method?: unknown; timestamp?: unknown }
    return method.method === 'password'
      && typeof method.timestamp === 'number'
      && method.timestamp <= now
      && now - method.timestamp <= 300
  })
}

async function listFiles(
  client: ReturnType<typeof createClient>,
  bucket: string,
  folder: string,
): Promise<string[]> {
  const files: string[] = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client.storage.from(bucket).list(folder, { limit: 1000, offset })
    if (error) throw new Error(`Could not list ${bucket} objects: ${error.message}`)
    for (const item of data) {
      const path = `${folder}/${item.name}`
      if (item.id === null) files.push(...await listFiles(client, bucket, path))
      else files.push(path)
    }
    if (data.length < 1000) break
  }
  return files
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405)

  const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return jsonResponse({ error: 'Authentication required' }, 401)
  const claims = decodeClaims(token)
  if (!claims || !hasRecentPasswordAuth(claims)) {
    return jsonResponse({ error: 'Re-authenticate with your password before deleting your account' }, 403)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error('Account deletion secrets are not configured.')
    return jsonResponse({ error: 'Account deletion is not configured' }, 503)
  }

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: userData, error: authError } = await callerClient.auth.getUser(token)
  if (authError || !userData.user) return jsonResponse({ error: 'Invalid authentication token' }, 401)

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const filesByBucket = new Map<string, string[]>()
  for (const bucket of storageBuckets) {
    try {
      filesByBucket.set(bucket, await listFiles(adminClient, bucket, userData.user.id))
    } catch (error) {
      console.error(`Account storage listing failed for ${bucket}:`, error)
      return jsonResponse({ error: 'Could not verify private storage cleanup; the account was not deleted' }, 500)
    }
  }

  for (const [bucket, files] of filesByBucket) {
    for (let offset = 0; offset < files.length; offset += 1000) {
      const { error } = await adminClient.storage.from(bucket).remove(files.slice(offset, offset + 1000))
      if (error) {
        console.error(`Account storage cleanup failed for ${bucket}:`, error.message)
        return jsonResponse({ error: 'Could not remove all private files; the account was not deleted' }, 500)
      }
    }
  }

  const { error: linksError } = await adminClient.from('document_links')
    .delete()
    .eq('user_id', userData.user.id)
  if (linksError) {
    console.error('Could not remove document links before account deletion:', linksError.message)
    return jsonResponse({ error: 'Could not prepare linked documents for account deletion' }, 500)
  }

  const { error: deleteError } = await adminClient.auth.admin.deleteUser(userData.user.id)
  if (deleteError) {
    console.error('Account deletion failed:', deleteError.message)
    return jsonResponse({ error: 'Account could not be deleted' }, 500)
  }

  return jsonResponse({ deleted: true })
})
