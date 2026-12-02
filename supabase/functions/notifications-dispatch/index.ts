const jsonHeaders = { 'content-type': 'application/json' }

function hasServiceRole(authorization: string | null) {
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return false
  const payload = token.split('.')[1]
  if (!payload) return false

  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(atob(base64)).role === 'service_role'
  } catch {
    return false
  }
}

Deno.serve(async (request: Request) => {
  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: jsonHeaders,
    })
  }

  const projectUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!projectUrl || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: 'Notification dispatcher is not configured' }), {
      status: 503,
      headers: jsonHeaders,
    })
  }
  const authorization = request.headers.get('authorization')
  if (!authorization || !hasServiceRole(authorization)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: jsonHeaders,
    })
  }

  const response = await fetch(`${projectUrl.replace(/\/$/, '')}/rest/v1/rpc/dispatch_due_notifications`, {
    method: 'POST',
    headers: {
      apikey: serviceRoleKey,
      authorization,
      'content-type': 'application/json',
    },
    body: '{}',
  })
  if (!response.ok) {
    const body = await response.text()
    console.error(`Notification RPC failed (${response.status}): ${body}`)
    return new Response(JSON.stringify({ error: 'Notification dispatch failed' }), {
      status: 502,
      headers: jsonHeaders,
    })
  }

  const dispatched = await response.json()
  return new Response(JSON.stringify({ dispatched }), { status: 200, headers: jsonHeaders })
})
