import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { zipSync } from 'https://esm.sh/fflate@0.8.2'

const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
  'content-type': 'application/json',
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders })
}

function safeFileName(value: string) {
  return value.replace(/[\\/:*?"<>|]/g, '_').slice(0, 180) || 'document'
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405)

  const authorization = request.headers.get('authorization')
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return jsonResponse({ error: 'Authentication required' }, 401)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error('Data export secrets are not configured.')
    return jsonResponse({ error: 'Data export is not configured' }, 503)
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: userData, error: authError } = await userClient.auth.getUser(token)
  if (authError || !userData.user) return jsonResponse({ error: 'Invalid authentication token' }, 401)

  const { data: exportData, error: exportError } = await userClient.rpc('rpc_export_user_data')
  if (exportError) {
    console.error('User export query failed:', exportError.message)
    return jsonResponse({ error: 'Could not export account data' }, 500)
  }
  const fullExportData = {
    _account: {
      id: userData.user.id,
      email: userData.user.email,
      created_at: userData.user.created_at,
      last_sign_in_at: userData.user.last_sign_in_at,
      user_metadata: userData.user.user_metadata,
    },
    ...exportData,
  }
  const { data: documents, error: documentsError } = await userClient.from('documents')
    .select('id,name,storage_path')
    .eq('user_id', userData.user.id)
  if (documentsError) {
    console.error('Export document listing failed:', documentsError.message)
    return jsonResponse({ error: 'Could not export account documents' }, 500)
  }
  const { data: job, error: jobError } = await userClient.from('data_export_jobs')
    .insert({ user_id: userData.user.id, status: 'processing', document_count: documents.length })
    .select('id')
    .single()
  if (jobError) {
    console.error('Could not create export job:', jobError.message)
    return jsonResponse({ error: 'Could not start data export' }, 500)
  }
  const markFailed = async (reason: string) => {
    const { error } = await userClient.from('data_export_jobs').update({
      status: 'failed',
      error_message: reason,
    }).eq('id', job.id)
    if (error) console.error('Could not mark data export job failed:', error.message)
  }

  const files: Record<string, Uint8Array> = {
    'user-data.json': new TextEncoder().encode(JSON.stringify(fullExportData, null, 2)),
  }
  const missingFiles = documents.filter((document) => !document.storage_path)
  if (missingFiles.length) {
    files['documents/missing-storage-paths.json'] = new TextEncoder().encode(JSON.stringify(
      missingFiles.map(({ id, name }) => ({ id, name, reason: 'No stored file path is recorded.' })),
      null,
      2,
    ))
  }
  for (const document of documents) {
    if (!document.storage_path) continue
    const { data: file, error: downloadError } = await userClient.storage
      .from('documents')
      .download(document.storage_path)
    if (downloadError) {
      await markFailed('A stored document could not be downloaded.')
      console.error(`Export document download failed for ${document.id}:`, downloadError.message)
      return jsonResponse({ error: 'A stored document could not be included in the export' }, 500)
    }
    files[`documents/${document.id}-${safeFileName(document.name)}`] = new Uint8Array(await file.arrayBuffer())
  }

  const archive = zipSync(files, { level: 6 })
  const archivePath = `${userData.user.id}/${job.id}.zip`
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { error: uploadError } = await adminClient.storage.from('data-exports')
    .upload(archivePath, archive, { contentType: 'application/zip', upsert: false })
  if (uploadError) {
    await markFailed('The export archive could not be stored.')
    console.error('Export archive upload failed:', uploadError.message)
    return jsonResponse({ error: 'Could not store the export archive' }, 500)
  }

  const { data: signed, error: signedError } = await adminClient.storage
    .from('data-exports')
    .createSignedUrl(archivePath, 60, { download: `lifeos-export-${job.id}.zip` })
  if (signedError) {
    await markFailed('A short-lived download link could not be created.')
    const { error: cleanupError } = await adminClient.storage.from('data-exports').remove([archivePath])
    if (cleanupError) console.error('Could not remove unsigned export archive:', cleanupError.message)
    console.error('Export archive signing failed:', signedError.message)
    return jsonResponse({ error: 'Could not create a secure export link' }, 500)
  }

  const expiresAt = new Date(Date.now() + 60_000).toISOString()
  const { error: updateError } = await userClient.from('data_export_jobs').update({
    status: 'completed',
    archive_path: archivePath,
    completed_at: new Date().toISOString(),
    expires_at: expiresAt,
  }).eq('id', job.id)
  if (updateError) {
    console.error('Export job update failed:', updateError.message)
    const { error: cleanupError } = await adminClient.storage.from('data-exports').remove([archivePath])
    if (cleanupError) console.error('Could not remove untracked export archive:', cleanupError.message)
    return jsonResponse({ error: 'Could not finish the export job' }, 500)
  }

  return jsonResponse({
    job_id: job.id,
    data: fullExportData,
    documents_download_url: signed.signedUrl,
    link_expires_at: expiresAt,
    documents_without_files: missingFiles.length,
  })
})
