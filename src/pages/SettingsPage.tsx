import { useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { useAuth } from '../auth/AuthContext'
import { useApplicationSettings, type ApplicationSettings } from '../hooks/useApplicationSettings'
import { CrudSection, type FieldConfig } from '../components/CrudSection'
import { DataTable, type DataColumn } from '../components/DataTable'
import { IntegrationStatusBadge } from '../components/IntegrationStatusBadge'
import { supabase } from '../integrations/supabase/client'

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
const auditColumns: DataColumn<AuditEntry>[] = [
  { key: 'created_at', label: 'When', render: (row) => new Date(row.created_at).toLocaleString() },
  { key: 'table_name', label: 'Area' }, { key: 'action', label: 'Action' }, { key: 'record_id', label: 'Record ID' },
]

export function SettingsPage() {
  const { session } = useAuth()
  const settings = useApplicationSettings()
  const [message, setMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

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
          return <div className="settings-row" key={key}><span>{label}</span><div className="status-detail"><IntegrationStatusBadge status={item?.status ?? 'not_configured'}/>{key === 'scheduler' && item?.heartbeat_at && <small>Last heartbeat: {new Date(item.heartbeat_at).toLocaleString()}</small>}</div></div>
        })}</div>
      </section>
      <CrudSection title="Manual exchange rates" table="exchange_rates" fields={exchangeRateFields} requiredFields={['base','quote']} />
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
  const [values, setValues] = useState({ theme: settings.theme, base_currency: settings.base_currency, timezone: settings.timezone })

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
      <div className="form-actions"><button className="primary-button" disabled={saveSettings.isPending}>{saveSettings.isPending ? 'Saving…' : 'Save settings'}</button></div>
    </form>
  </section>
}
