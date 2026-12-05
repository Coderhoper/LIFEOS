import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { supabase } from '../integrations/supabase/client'
import { EmptyState } from './EmptyState'
import { ConfirmDialog } from './ConfirmDialog'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { useAuth } from '../auth/AuthContext'
import { AttachmentPanel } from './AttachmentPanel'
import type { DocumentEntityTable } from '../features/documents/catalog'

export type FieldConfig = {
  key: string
  label: string
  type?: 'text' | 'textarea' | 'date' | 'number' | 'checkbox' | 'select' | 'array'
  required?: boolean
  options?: string[]
  optionLabels?: Record<string, string>
}

type Props = {
  title: string
  table: string
  fields: FieldConfig[]
  requiredFields: string[]
  offlineSensitive?: boolean
  initiallyCreating?: boolean
  attachmentEntityTable?: DocumentEntityTable
}

type Row = Record<string, unknown> & { id: string }

function display(value: unknown) {
  if (value === null || value === undefined || value === '') return 'Not set'
  if (Array.isArray(value)) return value.join(', ')
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return String(value)
}

function defaultValues(fields: FieldConfig[], table: string) {
  return Object.fromEntries(fields.map((field) => [
    field.key,
    field.type === 'checkbox'
      ? (table === 'notification_rules' && field.key === 'enabled')
        || (table === 'income_sources' && field.key === 'is_active')
      : table === 'skills' && field.key === 'learning_status' ? 'unset'
        : table === 'exchange_rates' && field.key === 'source' ? 'manual'
          : table === 'notification_rules' && field.key === 'channel' ? 'in_app'
            : table === 'notification_rules' && field.key === 'minutes_before' ? '10'
              : ['trading_accounts','trading_instruments','trading_strategies'].includes(table) && field.key === 'is_active' ? true : '',
  ]))
}

export function CrudSection({ title, table, fields, requiredFields, offlineSensitive = false, initiallyCreating = false, attachmentEntityTable }: Props) {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const isOnline = useOnlineStatus()
  const [editing, setEditing] = useState<Row | null>(null)
  const [creating, setCreating] = useState(initiallyCreating)
  const [pendingDelete, setPendingDelete] = useState<Row | null>(null)
  const [attachmentRecordId, setAttachmentRecordId] = useState<string | null>(null)
  const [values, setValues] = useState<Record<string, string | boolean>>(() => defaultValues(fields, table))
  const [errorMessage, setErrorMessage] = useState('')

  const records = useQuery({
    queryKey: ['profile-records', session?.user.id, table],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from(table).select('*').order('created_at', { ascending: true })
      if (error) throw error
      return (data ?? []) as Row[]
    },
  })

  const save = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      if (offlineSensitive && !isOnline) throw new Error('Connect to the internet before changing financial records.')
      const request = editing
        ? supabase.from(table).update(payload).eq('id', editing.id)
        : supabase.from(table).insert(payload)
      const { error } = await request
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['profile-records', session?.user.id, table] })
      if (table === 'trading_accounts') {
        await queryClient.invalidateQueries({ queryKey: ['trading-account-balances', session?.user.id] })
      }
      setEditing(null)
      setCreating(false)
      setValues({})
      setErrorMessage('')
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Could not save this record.'),
  })

  const remove = useMutation({
    mutationFn: async (record: Row) => {
      if (offlineSensitive && !isOnline) throw new Error('Connect to the internet before changing financial records.')
      if (!supabase) throw new Error('Supabase is not configured.')
      const { error } = await supabase.from(table).delete().eq('id', record.id)
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['profile-records', session?.user.id, table] })
      if (table === 'trading_accounts') {
        await queryClient.invalidateQueries({ queryKey: ['trading-account-balances', session?.user.id] })
      }
      setPendingDelete(null)
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Could not delete this record.'),
  })

  function startCreate() {
    setEditing(null)
    setValues(defaultValues(fields, table))
    setErrorMessage('')
    setCreating(true)
  }

  function startEdit(record: Row) {
    setEditing(record)
    setValues(Object.fromEntries(fields.map((field) => {
      const value = record[field.key]
      if (field.type === 'checkbox') return [field.key, value === true]
      if (field.type === 'array') return [field.key, Array.isArray(value) ? value.join(', ') : '']
      return [field.key, value === null || value === undefined ? '' : String(value)]
    })))
    setErrorMessage('')
    setCreating(false)
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (offlineSensitive && !isOnline) {
      setErrorMessage('Connect to the internet before changing financial records.')
      return
    }
    const schema = z.object(Object.fromEntries(fields.map((field) => [
      field.key,
      field.type === 'checkbox'
        ? z.boolean()
        : field.required || requiredFields.includes(field.key)
          ? z.string().trim().min(1, `${field.label} is required`)
          : z.string(),
    ])))
    const parsed = schema.safeParse(values)
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Check the form values.')
      return
    }

    const payload: Record<string, unknown> = {}
    for (const field of fields) {
      const value = values[field.key]
      if (field.type === 'checkbox') payload[field.key] = Boolean(value)
      else if (field.type === 'array') payload[field.key] = String(value ?? '').split(',').map((item) => item.trim()).filter(Boolean)
      else if (field.type === 'number') payload[field.key] = value === '' ? null : Number(value)
      else payload[field.key] = value === '' ? null : value
    }
    if (table === 'skills' && payload.proficiency === null) delete payload.proficiency
    void save.mutateAsync(payload)
  }

  const formOpen = creating || Boolean(editing)
  return (
    <section className={`panel crud-section ${formOpen ? 'mobile-sheet-open' : ''}`}>
      <div className="panel-heading"><h2>{title}</h2><button className="secondary-button compact" onClick={startCreate}>Add</button></div>
      <p className="field-hint">Use <strong>Edit</strong> on any record to change its details, then save your changes.</p>
      {records.isPending && <div className="skeleton-list"><span /><span /></div>}
      {records.isError && <p className="inline-error" role="alert">{records.error.message}</p>}
      {records.data?.length === 0 && !formOpen && <EmptyState title={`No ${title.toLowerCase()} records`} action={`Add ${title.toLowerCase()}`} onAction={startCreate} />}
      {!!records.data?.length && <div className="record-list">{records.data.map((record) => (
        <article className="record-card" key={record.id}>
          <div className="record-card-main"><strong>{display(record[requiredFields[0]])}</strong>
            <div className="record-meta">{fields.slice(1, 4).map((field) => <span key={field.key}>{field.label}: {display(record[field.key])}</span>)}</div>
          </div>
          <div className="record-actions"><button onClick={() => startEdit(record)}>Edit</button>{attachmentEntityTable && <button onClick={() => setAttachmentRecordId(record.id)}>Attachments</button>}<button className="danger-link" disabled={offlineSensitive && !isOnline} onClick={() => setPendingDelete(record)}>Delete</button></div>
        </article>
      ))}</div>}
      {attachmentEntityTable && attachmentRecordId && <AttachmentPanel
        compact
        entityTable={attachmentEntityTable}
        entityId={attachmentRecordId}
        onClose={() => setAttachmentRecordId(null)}
      />}
      {formOpen && <form className="record-form" onSubmit={submit}>
        <div className="form-grid">
          {fields.map((field) => (
            <label key={field.key} className={field.type === 'textarea' ? 'span-two' : ''}>
              {field.label}
              {field.type === 'checkbox' ? <input type="checkbox" checked={Boolean(values[field.key])} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.checked }))} /> :
                field.type === 'textarea' ? <textarea value={String(values[field.key] ?? '')} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))} /> :
                field.type === 'select' ? <select value={String(values[field.key] ?? '')} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}>
                  <option value="">Not set</option>{field.options?.map((option) => <option key={option} value={option}>{field.optionLabels?.[option] ?? option}</option>)}
                </select> :
                <input type={field.type === 'date' ? 'date' : field.type === 'number' ? 'number' : 'text'} min={field.type === 'number' ? 0 : undefined} value={String(values[field.key] ?? '')} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))} />}
            </label>
          ))}
        </div>
        {errorMessage && <p className="inline-error" role="alert">{errorMessage}</p>}
        <div className="form-actions"><button type="button" className="secondary-button" onClick={() => { setEditing(null); setCreating(false); setErrorMessage('') }}>Cancel</button><button type="submit" className="primary-button" disabled={save.isPending || (offlineSensitive && !isOnline)}>{save.isPending ? 'Saving…' : 'Save record'}</button></div>
      </form>}
      <ConfirmDialog open={Boolean(pendingDelete)} title="Delete this record?" description="This record will be permanently removed." confirmLabel="Delete" onCancel={() => setPendingDelete(null)} onConfirm={() => pendingDelete && remove.mutate(pendingDelete)} busy={remove.isPending} />
    </section>
  )
}
