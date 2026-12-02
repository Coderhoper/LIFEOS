import { useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { useAuth } from '../auth/AuthContext'
import { useApplicationSettings, type ApplicationSettings } from '../hooks/useApplicationSettings'
import { CrudSection, type FieldConfig } from '../components/CrudSection'
import { DataTable, type DataColumn } from '../components/DataTable'
import { IntegrationStatusBadge } from '../components/IntegrationStatusBadge'
import { supabase } from '../integrations/supabase/client'
import { usePwaInstall } from '../pwa/PwaInstallContext'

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
  const { canInstall, isInstalled, promptInstall } = usePwaInstall()
  const settings = useApplicationSettings()
  const [message, setMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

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
        <div className="settings-list">{integrations.map(([key,label]) => {
          const item = statusByKey.get(key)
          const displayStatus = key === 'scheduler'
            ? item?.heartbeat_at ? 'connected' : 'not_configured'
            : item?.status ?? 'not_configured'
          return <div className="settings-row" key={key}><span>{label}</span><div className="status-detail"><IntegrationStatusBadge status={displayStatus}/>{key === 'scheduler' && item?.heartbeat_at && <small>Last heartbeat: {new Date(item.heartbeat_at).toLocaleString()}</small>}</div></div>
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
        <p className="field-hint">Export becomes available in Stage 8 when the data-rights workflow is implemented.</p>
        <button className="secondary-button" disabled>Export account data — unavailable until Stage 8</button>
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
