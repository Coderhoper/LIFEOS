import { useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { useAuth } from '../auth/AuthContext'
import { useApplicationSettings, type ApplicationSettings } from '../hooks/useApplicationSettings'
import { CrudSection, type FieldConfig } from '../components/CrudSection'
import { DataTable, type DataColumn } from '../components/DataTable'
import { IntegrationStatusBadge } from '../components/IntegrationStatusBadge'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { supabase } from '../integrations/supabase/client'
import { usePwaInstall } from '../pwa/PwaInstallContext'
import { getSchedulerStatus } from '../features/integrations/status'

type Integration = { integration: string; status: string; heartbeat_at: string | null }
type AuditEntry = { id: string; table_name: string; action: string; created_at: string; record_id: string | null }

const integrations = [
  ['scheduler','Scheduler'], ['email','Email'], ['fx_api','FX API'], ['market_data','Market data'],
  ['broker_api','Broker API'], ['calendar','Calendar'], ['ai','AI'],
] as const
const exchangeRateFields: FieldConfig[] = [
  { key: 'base', label: 'Base currency', type: 'select', required: true, options: ['KES','USD','EUR','GBP'] },
  { key: 'quote', label: 'Quote currency', type: 'select', required: true, options: ['KES','USD','EUR','GBP'] },
  { key: 'rate', label: 'Rate', type: 'number', required: true }, { key: 'rate_date', label: 'Rate date', type: 'date', required: true },
  { key: 'source', label: 'Source', type: 'select', options: ['manual'] },
]
const notificationRuleFields: FieldConfig[] = [
  { key: 'name', label: 'Preference name', required: true },
  { key: 'event_type', label: 'Event type', type: 'select', required: true, options: ['goal_deadline','goal_milestone','activity','habit','personal_event'] },
  { key: 'minutes_before', label: 'Notify minutes before', type: 'number', required: true },
  { key: 'enabled', label: 'Enabled', type: 'checkbox' },
  { key: 'channel', label: 'Channel', type: 'select', required: true, options: ['in_app'] },
]
const auditColumns: DataColumn<AuditEntry>[] = [
  { key: 'created_at', label: 'When', render: (row) => new Date(row.created_at).toLocaleString() },
  { key: 'table_name', label: 'Area' }, { key: 'action', label: 'Action' }, { key: 'record_id', label: 'Record ID' },
]

export function SettingsPage() {
  const { session } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { canInstall, isInstalled, promptInstall } = usePwaInstall()
  const settings = useApplicationSettings()
  const [message, setMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [deletePassword, setDeletePassword] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [exportDownload, setExportDownload] = useState<{ url: string; expiresAt: string } | null>(null)

  const exportData = useMutation({
    mutationFn: async () => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      const { data, error } = await supabase.functions.invoke('export-user-data')
      if (error) throw error
      if (!data?.data || typeof data.documents_download_url !== 'string' || typeof data.link_expires_at !== 'string') {
        throw new Error('The export function returned an incomplete response.')
      }
      return data as { job_id: string; data: Record<string, unknown>; documents_download_url: string; link_expires_at: string; documents_without_files: number }
    },
    onSuccess: (result) => {
      const blob = new Blob([JSON.stringify(result.data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'lifeos-user-data.json'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setExportDownload({ url: result.documents_download_url, expiresAt: result.link_expires_at })
      setMessage(result.documents_without_files
        ? `Your JSON and documents ZIP are ready. ${result.documents_without_files} document record(s) had no stored file; the ZIP includes a manifest.`
        : 'Your JSON data export is ready. Download the documents ZIP before its link expires.')
      setErrorMessage('')
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Account data could not be exported.'),
  })

  const deleteAccount = useMutation({
    mutationFn: async (passwordValue: string) => {
      if (!supabase || !session?.user.email) throw new Error('A sign-in email is required to re-authenticate.')
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: session.user.email,
        password: passwordValue,
      })
      if (authError) throw new Error(`Re-authentication failed: ${authError.message}`)
      const { error } = await supabase.functions.invoke('delete-account')
      if (error) throw error
    },
    onSuccess: async () => {
      if (supabase) {
        const { error } = await supabase.auth.signOut({ scope: 'local' })
        if (error) throw error
      }
      navigate('/login', { replace: true })
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Account could not be deleted.'),
  })

  const toggleAiAnalyst = useMutation({
    mutationFn: async (enabled: boolean) => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      const { error } = await supabase.from('application_settings')
        .update({ ai_enabled: enabled })
        .eq('user_id', session.user.id)
        .select('user_id')
        .single()
      if (error) throw error
    },
    onSuccess: async () => {
      setMessage('AI analyst preference saved.')
      setErrorMessage('')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['application-settings', session?.user.id] }),
        queryClient.invalidateQueries({ queryKey: ['ai-function-status', session?.user.id] }),
      ])
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'AI analyst setting could not be saved.'),
  })

  async function installApp() {
    setErrorMessage('')
    if (!canInstall) {
      setMessage(isInstalled
        ? 'LIFEOS is already installed.'
        : 'To install, use your browser menu and choose “Install app” or “Add to Home Screen”.')
      return
    }
    try {
      const choice = await promptInstall()
      setMessage(choice?.outcome === 'accepted' ? 'LIFEOS installation started.' : 'Installation was not completed.')
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'The install prompt could not be opened.')
    }
  }

  const statusQuery = useQuery({
    queryKey: ['integration-status', session?.user.id],
    enabled: Boolean(supabase && session?.user.id),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('integration_status').select('integration,status,heartbeat_at')
      if (error) throw error
      return data as Integration[]
    },
  })

  const aiStatusQuery = useQuery({
    queryKey: ['ai-function-status', session?.user.id],
    enabled: Boolean(supabase && session?.user.id),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.functions.invoke('ai-analyst', { body: { action: 'status' } })
      if (error) throw error
      const parsed = z.object({
        state: z.enum(['not_configured', 'disabled', 'ready']),
        enabled: z.boolean(),
        configured: z.boolean(),
      }).safeParse(data)
      if (!parsed.success) throw new Error('AI status response was invalid.')
      return parsed.data
    },
  })

  const auditQuery = useQuery({
    queryKey: ['audit-logs', session?.user.id],
    enabled: Boolean(supabase && session?.user.id),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('audit_logs').select('id,table_name,action,created_at,record_id').order('created_at', { ascending: false }).limit(50)
      if (error) throw error
      return data as AuditEntry[]
    },
  })

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsed = z.object({
      password: z.string().min(8, 'Password must be at least 8 characters'),
      confirmPassword: z.string(),
    }).refine((value) => value.password === value.confirmPassword, { message: 'Passwords do not match.', path: ['confirmPassword'] }).safeParse({ password, confirmPassword })
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Check the password.')
      return
    }
    if (!supabase) return
    const { error } = await supabase.auth.updateUser({ password: parsed.data.password })
    if (error) setErrorMessage(error.message)
    else {
      setMessage('Password updated.')
      setErrorMessage('')
      setPassword('')
      setConfirmPassword('')
    }
  }

  const statusByKey = new Map((statusQuery.data ?? []).map((row) => [row.integration, row]))
  return (
    <div>
      <div className="page-heading"><div><p className="eyebrow">Control</p><h1>Settings</h1><p className="page-subtitle">Preferences and account integrations.</p></div></div>
      {settings.data && <PreferencesForm settings={settings.data} onMessage={setMessage} onError={setErrorMessage}/>}
      {message && <p className="inline-success" role="status">{message}</p>}
      {errorMessage && <p className="inline-error" role="alert">{errorMessage}</p>}
      {settings.isError && <p className="inline-error" role="alert">{settings.error.message}</p>}
      <section className="panel settings-panel stage7-ai-setting">
        <div className="panel-heading"><h2>AI Personal Analyst</h2><span className={`status-badge ${settings.data?.ai_enabled ? '' : 'neutral'}`}>{settings.data?.ai_enabled ? 'Enabled' : 'Disabled'}</span></div>
        <label className="stage7-toggle-row">
          <span><strong>Allow AI analysis for this account</strong><small className="field-hint">The Edge Function checks this setting for every request. It can be enabled independently of other preferences.</small></span>
          <input
            type="checkbox"
            checked={settings.data?.ai_enabled ?? false}
            disabled={!settings.data || toggleAiAnalyst.isPending}
            onChange={(event) => toggleAiAnalyst.mutate(event.target.checked)}
          />
        </label>
        <p className="field-hint">The provider key belongs in Supabase Edge Function secrets as <code>OPENAI_API_KEY</code>, never in this app or a browser variable.</p>
        {toggleAiAnalyst.isPending && <p className="field-hint">Saving AI analyst setting…</p>}
      </section>
      <section className="panel settings-panel install-settings">
        <div className="panel-heading"><h2>Install LIFEOS</h2><span className="status-badge neutral">{isInstalled ? 'Installed' : 'Web app'}</span></div>
        <p className="field-hint">Install LIFEOS on this device for a standalone app experience.</p>
        <button className="secondary-button" onClick={() => void installApp()} disabled={isInstalled}>Install app</button>
      </section>
      <section className="panel settings-panel">
        <div className="panel-heading"><h2>Change password</h2></div>
        <form className="form-grid" onSubmit={(event) => void changePassword(event)}>
          <label>New password<input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} /></label>
          <label>Confirm password<input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required minLength={8} /></label>
          <div className="form-actions"><button className="secondary-button">Update password</button></div>
        </form>
      </section>
      <section className="panel settings-panel">
        <div className="panel-heading"><h2>Integration status</h2>{statusQuery.isPending && <span className="field-hint">Loading from your account…</span>}</div>
        {statusQuery.isError && <p className="inline-error">{statusQuery.error.message}</p>}
        {aiStatusQuery.isError && <p className="inline-error">AI status is unavailable: {aiStatusQuery.error.message}</p>}
        <div className="settings-list">{integrations.map(([key,label]) => {
          const item = statusByKey.get(key)
          const displayStatus = key === 'scheduler'
            ? statusQuery.isError ? 'unknown' : statusQuery.isPending ? 'checking' : getSchedulerStatus(item?.heartbeat_at)
            : key === 'ai'
              ? aiStatusQuery.data?.state ?? (aiStatusQuery.isPending ? 'checking' : 'unknown')
              : statusQuery.isError ? 'unknown' : statusQuery.isPending ? 'checking' : item?.status ?? 'not_configured'
          const heartbeatAt = item?.heartbeat_at
          const validHeartbeat = heartbeatAt && Number.isFinite(Date.parse(heartbeatAt))
          return <div className="settings-row" key={key}><span>{label}</span><div className="status-detail"><IntegrationStatusBadge status={displayStatus}/>{key === 'scheduler' && validHeartbeat && <small>Last heartbeat: {new Date(heartbeatAt).toLocaleString()}</small>}</div></div>
        })}</div>
      </section>
      <section className="panel settings-panel">
        <div className="panel-heading"><h2>In-app notification preferences</h2></div>
        <p className="push-status">Push: not configured</p>
        <p className="field-hint">Email notifications are not configured. The scheduler stays “Not configured” until its first successful heartbeat.</p>
        <CrudSection title="Reminder rules" table="notification_rules" fields={notificationRuleFields} requiredFields={['name']} />
      </section>
      <CrudSection title="Manual exchange rates" table="exchange_rates" fields={exchangeRateFields} requiredFields={['base','quote']} offlineSensitive />
      <section className="panel settings-panel">
        <div className="panel-heading"><h2>Data export</h2></div>
        <p className="field-hint">Download a JSON export of your account data and a ZIP of your private documents. The ZIP link expires after 60 seconds.</p>
        <button className="secondary-button" disabled={exportData.isPending} onClick={() => exportData.mutate()}>
          {exportData.isPending ? 'Preparing export…' : 'Export account data'}
        </button>
        {exportDownload && <p className="field-hint">Documents ZIP link expires {new Date(exportDownload.expiresAt).toLocaleTimeString()}.
          {' '}<a href={exportDownload.url} download>Download documents ZIP</a></p>}
      </section>
      <section className="panel settings-panel">
        <div className="panel-heading"><h2>Delete account</h2></div>
        <p className="field-hint">Permanently remove your account, records, and private storage. This cannot be undone. Your password is required again.</p>
        <label>Re-enter your password<input type="password" autoComplete="current-password" value={deletePassword} onChange={(event) => setDeletePassword(event.target.value)} /></label>
        <button className="danger-button" disabled={!deletePassword || deleteAccount.isPending} onClick={() => setConfirmDelete(true)}>Delete my account</button>
        <ConfirmDialog
          open={confirmDelete}
          title="Permanently delete your account?"
          description="All account records and private files will be removed. This action cannot be undone."
          confirmLabel="Delete account"
          busy={deleteAccount.isPending}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            setConfirmDelete(false)
            deleteAccount.mutate(deletePassword)
          }}
        />
      </section>
      <section className="panel settings-panel">
        <div className="panel-heading"><h2>Audit log</h2><span className="field-hint">Latest 50 changes</span></div>
        {auditQuery.isError && <p className="inline-error" role="alert">{auditQuery.error.message}</p>}
        {auditQuery.data && <DataTable rows={auditQuery.data} columns={auditColumns} filename="lifeos-audit-log.csv" />}
      </section>
    </div>
  )
}

function PreferencesForm({ settings, onMessage, onError }: { settings: ApplicationSettings; onMessage: (value: string) => void; onError: (value: string) => void }) {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const [values, setValues] = useState({
    theme: settings.theme,
    base_currency: settings.base_currency,
    timezone: settings.timezone,
    session_timeout_minutes: settings.session_timeout_minutes,
    monthly_snapshot_enabled: settings.monthly_snapshot_enabled,
  })

  useEffect(() => {
    document.documentElement.classList.toggle('light', values.theme === 'light')
  }, [values.theme])

  const saveSettings = useMutation({
    mutationFn: async (next: typeof values) => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      const profileResult = await supabase.from('profiles').update({ base_currency: next.base_currency, timezone: next.timezone }).eq('user_id', session.user.id)
      if (profileResult.error) throw profileResult.error
      const settingsResult = await supabase.from('application_settings').upsert({ user_id: session.user.id, ...next }, { onConflict: 'user_id' })
      if (settingsResult.error) throw settingsResult.error
    },
    onSuccess: async () => {
      onMessage('Settings saved.')
      onError('')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['application-settings', session?.user.id] }),
        queryClient.invalidateQueries({ queryKey: ['profile', session?.user.id] }),
      ])
    },
    onError: (error) => onError(error instanceof Error ? error.message : 'Settings could not be saved.'),
  })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsed = z.object({
      theme: z.enum(['dark','light']),
      base_currency: z.enum(['KES','USD','EUR','GBP']),
      timezone: z.string().trim().min(1, 'Timezone is required'),
      session_timeout_minutes: z.number().int().min(0).max(1440),
      monthly_snapshot_enabled: z.boolean(),
    }).safeParse(values)
    if (!parsed.success) {
      onError(parsed.error.issues[0]?.message ?? 'Check your settings.')
      return
    }
    onMessage('')
    saveSettings.mutate(parsed.data)
  }

  return <section className="panel settings-panel">
    <div className="panel-heading"><h2>Appearance & regional settings</h2></div>
    <form className="form-grid" onSubmit={submit}>
      <label>Appearance<select value={values.theme} onChange={(event) => setValues((old) => ({ ...old, theme: event.target.value as 'dark' | 'light' }))}><option value="dark">Dark</option><option value="light">Light</option></select></label>
      <label>Base currency<select value={values.base_currency} onChange={(event) => setValues((old) => ({ ...old, base_currency: event.target.value as ApplicationSettings['base_currency'] }))}>{['KES','USD','EUR','GBP'].map((currency) => <option key={currency}>{currency}</option>)}</select></label>
      <label>Timezone<input value={values.timezone} onChange={(event) => setValues((old) => ({ ...old, timezone: event.target.value }))} required /></label>
      <label>Auto-lock after inactivity<select value={values.session_timeout_minutes} onChange={(event) => setValues((old) => ({ ...old, session_timeout_minutes: Number(event.target.value) }))}>{[[0,'Never'],[5,'5 minutes'],[10,'10 minutes'],[15,'15 minutes'],[30,'30 minutes'],[60,'60 minutes']].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <div className="form-actions"><button className="primary-button" disabled={saveSettings.isPending}>{saveSettings.isPending ? 'Saving…' : 'Save settings'}</button></div>
    </form>
  </section>
}
