import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { EmptyState } from '../components/EmptyState'
import { StatCard } from '../components/StatCard'
import { supabase } from '../integrations/supabase/client'
import { useAuth } from '../auth/AuthContext'
import { buildRRule, expandActivity, formatNairobiTime, nairobiDate, nairobiDateTime, type ActivityOccurrence } from '../features/activities/recurrence'

type FieldDefinition = { label: string; type: 'text' | 'number' | 'date' | 'select' | 'checkbox' | 'textarea'; options?: string[] }
type ActivityCategory = { id: string; name: string; colour: string | null; field_schema: Record<string, FieldDefinition>; is_system: boolean }
type Activity = {
  id: string
  title: string
  category_id: string
  activity_date: string
  starts_at: string | null
  ends_at: string | null
  duration_minutes: number | null
  priority: string
  status: string
  recurrence_rule: string | null
  reminder_minutes: number | null
  goal_id: string | null
  goal_task_id: string | null
  custom_fields: Record<string, string | number | boolean>
  notes: string | null
}
type Completion = { id: string; activity_id: string; occurrence_date: string; status: string; duration_minutes: number | null }
type Exception = { id: string; activity_id: string; occurrence_date: string; exception_type: string }
type GoalOption = { goal_id: string; title: string; measure: string }
type GoalTaskOption = { id: string; title: string; goal_id: string }
type ActivityData = { activities: Activity[]; completions: Completion[]; exceptions: Exception[] }
type Draft = {
  title: string; category_id: string; activity_date: string; start_time: string; end_time: string
  duration_minutes: string; priority: string; recurrence: string; recurrence_days: string[]
  reminder_minutes: string; goal_id: string; goal_task_id: string; notes: string
  custom_fields: Record<string, string | number | boolean>
}

const days = [['MO','Monday'],['TU','Tuesday'],['WE','Wednesday'],['TH','Thursday'],['FR','Friday'],['SA','Saturday'],['SU','Sunday']]
const activityStatuses = ['all', 'pending', 'completed', 'overdue', 'history'] as const
const today = () => nairobiDate(new Date())
const dateOnly = (value: string) => new Date(`${value}T00:00:00Z`)
const formatDate = (date: Date) => date.toISOString().slice(0, 10)
const addDate = (value: string, daysToAdd: number) => {
  const date = dateOnly(value)
  date.setUTCDate(date.getUTCDate() + daysToAdd)
  return formatDate(date)
}
const defaultDraft = (date: string, categoryId = ''): Draft => ({
  title: '', category_id: categoryId, activity_date: date, start_time: '', end_time: '',
  duration_minutes: '', priority: 'medium', recurrence: 'none', recurrence_days: [],
  reminder_minutes: '', goal_id: '', goal_task_id: '', notes: '', custom_fields: {},
})

function timeInput(value: string | null) {
  if (!value) return ''
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value))
}

function parseRule(rule: string | null) {
  if (!rule) return { recurrence: 'none', recurrence_days: [] as string[] }
  const frequency = rule.match(/FREQ=([A-Z]+)/)?.[1]?.toLowerCase() ?? 'none'
  const byday = rule.match(/BYDAY=([^;]+)/)?.[1]?.split(',') ?? []
  return { recurrence: frequency, recurrence_days: byday }
}

export function ActivitiesPage() {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [mode, setMode] = useState<'daily' | 'weekly' | 'list'>('daily')
  const [selectedDate, setSelectedDate] = useState(today())
  const [statusFilter, setStatusFilter] = useState<(typeof activityStatuses)[number]>('all')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [creating, setCreating] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [showCategories, setShowCategories] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState('')
  const [newField, setNewField] = useState({ categoryId: '', label: '', key: '', type: 'text', options: '' })
  const [errorMessage, setErrorMessage] = useState('')
  const [draft, setDraft] = useState<Draft>(defaultDraft(today()))

  const rangeStartDate = mode === 'weekly'
    ? addDate(selectedDate, -((dateOnly(selectedDate).getUTCDay() + 6) % 7))
    : mode === 'list' ? addDate(selectedDate, -30) : selectedDate
  const rangeEndDate = mode === 'weekly' ? addDate(rangeStartDate, 6) : mode === 'list' ? addDate(selectedDate, 30) : selectedDate
  const rangeStart = nairobiDateTime(rangeStartDate, '00:00')
  const rangeEnd = new Date(nairobiDateTime(addDate(rangeEndDate, 1), '00:00').getTime() - 1)

  const categoriesQuery = useQuery({
    queryKey: ['activity-categories', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('activity_categories').select('id,name,colour,field_schema,is_system').order('name')
      if (error) throw error
      return (data ?? []) as ActivityCategory[]
    },
  })
  const activityQuery = useQuery({
    queryKey: ['activities', session?.user.id, rangeEndDate],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('activities').select('*')
        .lte('activity_date', rangeEndDate).neq('status', 'cancelled')
        .order('activity_date', { ascending: false }).limit(1000)
      if (error) throw error
      const activities = (data ?? []) as Activity[]
      const ids = activities.map((item) => item.id)
      if (!ids.length) return { activities, completions: [], exceptions: [] } as ActivityData
      const [completions, exceptions] = await Promise.all([
        supabase.from('activity_completions').select('id,activity_id,occurrence_date,status,duration_minutes').in('activity_id', ids),
        supabase.from('recurrence_exceptions').select('id,activity_id,occurrence_date,exception_type').eq('exception_type', 'skip').in('activity_id', ids),
      ])
      if (completions.error) throw completions.error
      if (exceptions.error) throw exceptions.error
      return {
        activities,
        completions: (completions.data ?? []) as Completion[],
        exceptions: (exceptions.data ?? []) as Exception[],
      } satisfies ActivityData
    },
  })
  const goalsQuery = useQuery({
    queryKey: ['goal-progress', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_goal_progress').select('goal_id,title,measure').neq('status', 'archived')
      if (error) throw error
      return (data ?? []) as GoalOption[]
    },
  })
  const goalTasksQuery = useQuery({
    queryKey: ['goal-tasks-for-activity', session?.user.id, draft.goal_id],
    enabled: Boolean(supabase && session && draft.goal_id),
    queryFn: async () => {
      if (!supabase || !draft.goal_id) throw new Error('Select a goal first.')
      const { data, error } = await supabase.from('goal_tasks').select('id,title,goal_id').eq('goal_id', draft.goal_id).neq('status', 'completed')
      if (error) throw error
      return (data ?? []) as GoalTaskOption[]
    },
  })
  const analyticsQuery = useQuery({
    queryKey: ['activity-time', session?.user.id, rangeStartDate, rangeEndDate],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_activity_time').select('category_name,duration_minutes,completed_count')
        .gte('activity_date', rangeStartDate).lte('activity_date', rangeEndDate)
      if (error) throw error
      const totals = new Map<string, { category: string; minutes: number; completed: number }>()
      for (const row of data ?? []) {
        const current = totals.get(row.category_name) ?? { category: row.category_name, minutes: 0, completed: 0 }
        current.minutes += row.duration_minutes
        current.completed += row.completed_count
        totals.set(row.category_name, current)
      }
      return [...totals.values()]
    },
  })

  const isCreating = creating || searchParams.get('create') === '1'

  const refresh = async () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['activities', session?.user.id] }),
    queryClient.invalidateQueries({ queryKey: ['activity-time', session?.user.id] }),
    queryClient.invalidateQueries({ queryKey: ['goal-progress', session?.user.id] }),
    queryClient.invalidateQueries({ queryKey: ['goal-tasks-for-activity', session?.user.id] }),
  ])
  const saveActivity = useMutation({
    mutationFn: async () => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      const category = categoriesQuery.data?.find((item) => item.id === draft.category_id)
      if (!category) throw new Error('Choose an activity category.')
      const startsAt = draft.start_time ? nairobiDateTime(draft.activity_date, draft.start_time).toISOString() : null
      const endsAt = draft.end_time ? nairobiDateTime(draft.activity_date, draft.end_time).toISOString() : null
      if (startsAt && endsAt && endsAt < startsAt) throw new Error('End time must be after start time.')
      const customFields = Object.fromEntries(Object.entries(draft.custom_fields).map(([key, value]) => {
        const definition = category.field_schema[key]
        if (definition?.type === 'number' && value !== '') return [key, Number(value)]
        return [key, value]
      }))
      const payload = {
        user_id: session.user.id,
        title: draft.title.trim(),
        category_id: category.id,
        activity_date: draft.activity_date,
        starts_at: startsAt,
        ends_at: endsAt,
        duration_minutes: draft.duration_minutes === '' ? null : Number(draft.duration_minutes),
        priority: draft.priority,
        recurrence_rule: buildRRule(draft.recurrence, draft.recurrence_days),
        reminder_minutes: draft.reminder_minutes === '' ? null : Number(draft.reminder_minutes),
        goal_id: draft.goal_id || null,
        goal_task_id: draft.goal_task_id || null,
        custom_fields: customFields,
        notes: draft.notes.trim() || null,
      }
      const request = editingId
        ? supabase.from('activities').update(payload).eq('id', editingId)
        : supabase.from('activities').insert(payload)
      const { error } = await request
      if (error) throw error
    },
    onSuccess: async () => {
      await refresh()
      setCreating(false)
      setEditingId(null)
      setDraft(defaultDraft(selectedDate, categoriesQuery.data?.[0]?.id))
      setSearchParams({})
      setErrorMessage('')
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Activity could not be saved.'),
  })
  const saveCategory = useMutation({
    mutationFn: async () => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      const { error } = await supabase.from('activity_categories').insert({
        user_id: session.user.id, name: newCategoryName.trim(), is_system: false, field_schema: {},
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setNewCategoryName('')
      setErrorMessage('')
      await queryClient.invalidateQueries({ queryKey: ['activity-categories', session?.user.id] })
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Category could not be saved.'),
  })
  const addCategoryField = useMutation({
    mutationFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const category = categoriesQuery.data?.find((item) => item.id === newField.categoryId)
      if (!category) throw new Error('Choose a category.')
      const key = newField.key.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '')
      if (!key) throw new Error('Field key must contain letters or numbers.')
      if (category.field_schema[key]) throw new Error('That field already exists in this category.')
      const definition: FieldDefinition = {
        label: newField.label.trim(),
        type: newField.type as FieldDefinition['type'],
        ...(newField.type === 'select' ? { options: newField.options.split(',').map((option) => option.trim()).filter(Boolean) } : {}),
      }
      const { error } = await supabase.from('activity_categories')
        .update({ field_schema: { ...category.field_schema, [key]: definition } }).eq('id', category.id)
      if (error) throw error
    },
    onSuccess: async () => {
      setNewField({ categoryId: '', label: '', key: '', type: 'text', options: '' })
      await queryClient.invalidateQueries({ queryKey: ['activity-categories', session?.user.id] })
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Field could not be added.'),
  })
  const recordOccurrence = useMutation({
    mutationFn: async ({ occurrence, action }: { occurrence: ActivityOccurrence; action: 'complete' | 'skip' }) => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      if (action === 'skip') {
        const { error } = await supabase.from('recurrence_exceptions').upsert({
          user_id: session.user.id, activity_id: occurrence.activity.id,
          occurrence_date: occurrence.occurrenceDate, exception_type: 'skip',
        }, { onConflict: 'activity_id,occurrence_date' })
        if (error) throw error
      } else {
        const duration = occurrence.endsAt && occurrence.startsAt
          ? Math.max(0, Math.round((occurrence.endsAt.getTime() - occurrence.startsAt.getTime()) / 60000))
          : occurrence.activity.duration_minutes
        const { error } = await supabase.from('activity_completions').upsert({
          user_id: session.user.id, activity_id: occurrence.activity.id,
          occurrence_date: occurrence.occurrenceDate, status: 'completed', duration_minutes: duration,
        }, { onConflict: 'activity_id,occurrence_date' })
        if (error) throw error
      }
    },
    onSuccess: async () => {
      await refresh()
      setErrorMessage('')
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Occurrence could not be updated.'),
  })
  const cancelActivity = useMutation({
    mutationFn: async (id: string) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { error } = await supabase.from('activities').update({ status: 'cancelled' }).eq('id', id)
      if (error) throw error
    },
    onSuccess: refresh,
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Activity could not be cancelled.'),
  })

  const data = activityQuery.data ?? { activities: [], completions: [], exceptions: [] }
  const completionsByKey = new Map(data.completions.map((item) => [`${item.activity_id}:${item.occurrence_date}`, item]))
  const exceptionsByKey = new Map(data.exceptions.map((item) => [`${item.activity_id}:${item.occurrence_date}`, item]))
  const occurrences = data.activities.flatMap((activity) => expandActivity(activity, rangeStart, rangeEnd))
    .filter((occurrence) => categoryFilter === 'all' || occurrence.activity.category_id === categoryFilter)
    .filter((occurrence) => mode !== 'daily' || occurrence.occurrenceDate === selectedDate)
    .filter((occurrence) => mode !== 'weekly' || (occurrence.occurrenceDate >= rangeStartDate && occurrence.occurrenceDate <= rangeEndDate))
    .filter((occurrence) => mode !== 'list' || (occurrence.occurrenceDate >= rangeStartDate && occurrence.occurrenceDate <= rangeEndDate))
    .filter((occurrence) => !exceptionsByKey.has(`${occurrence.activity.id}:${occurrence.occurrenceDate}`))
    .sort((left, right) => left.startsAt.getTime() - right.startsAt.getTime())
  const visibleOccurrences = occurrences.filter((occurrence) => {
    const completion = completionsByKey.get(`${occurrence.activity.id}:${occurrence.occurrenceDate}`)
    const isComplete = completion?.status === 'completed' || (!occurrence.activity.recurrence_rule && occurrence.activity.status === 'completed')
    const isOverdue = !isComplete && occurrence.occurrenceDate < today()
    if (statusFilter === 'completed') return isComplete
    if (statusFilter === 'overdue') return isOverdue
    if (statusFilter === 'pending') return !isComplete && !isOverdue
    if (statusFilter === 'history') return occurrence.occurrenceDate < today()
    return true
  })
  const completionCount = occurrences.filter((occurrence) =>
    completionsByKey.get(`${occurrence.activity.id}:${occurrence.occurrenceDate}`)?.status === 'completed'
    || (!occurrence.activity.recurrence_rule && occurrence.activity.status === 'completed'),
  ).length
  const completionRate = occurrences.length ? Math.round(completionCount * 100 / occurrences.length) : 0
  const totalMinutes = (analyticsQuery.data ?? []).reduce((total, item) => total + item.minutes, 0)

  function startCreate() {
    setEditingId(null)
    setDraft(defaultDraft(selectedDate, categoriesQuery.data?.[0]?.id))
    setCreating(true)
    setSearchParams({ create: '1' })
    setErrorMessage('')
  }
  function startEdit(activity: Activity) {
    const recurrence = parseRule(activity.recurrence_rule)
    setEditingId(activity.id)
    setDraft({
      ...defaultDraft(activity.activity_date, activity.category_id),
      title: activity.title,
      start_time: timeInput(activity.starts_at),
      end_time: timeInput(activity.ends_at),
      duration_minutes: activity.duration_minutes?.toString() ?? '',
      priority: activity.priority,
      recurrence: recurrence.recurrence,
      recurrence_days: recurrence.recurrence_days,
      reminder_minutes: activity.reminder_minutes?.toString() ?? '',
      goal_id: activity.goal_id ?? '',
      goal_task_id: activity.goal_task_id ?? '',
      notes: activity.notes ?? '',
      custom_fields: activity.custom_fields ?? {},
    })
    setCreating(true)
    setErrorMessage('')
  }
  function submitActivity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage('')
    if (draft.recurrence === 'weekly' && !draft.recurrence_days.length) return setErrorMessage('Choose at least one weekday for a weekly recurrence.')
    saveActivity.mutate()
  }
  function categoryFor(categoryId: string) {
    return categoriesQuery.data?.find((category) => category.id === categoryId)
  }
  function updateDraftField(field: string, value: string | boolean | string[]) {
    setDraft((current) => ({ ...current, [field]: value }))
  }

  return <div>
    <div className="page-heading">
      <div><p className="eyebrow">Plan and review</p><h1>Activities</h1><p className="page-subtitle">A flexible activity engine powered by category field schemas.</p></div>
      <div className="heading-actions"><button className="secondary-button" onClick={() => setShowCategories((value) => !value)}>Categories & fields</button><button className="primary-button" onClick={startCreate}>Add activity</button></div>
    </div>
    {(activityQuery.isError || categoriesQuery.isError || goalsQuery.isError || analyticsQuery.isError) && <p className="inline-error" role="alert">{activityQuery.error?.message ?? categoriesQuery.error?.message ?? goalsQuery.error?.message ?? analyticsQuery.error?.message}</p>}
    {errorMessage && <p className="inline-error" role="alert">{errorMessage}</p>}
    <section className="stats-grid">
      <StatCard label="Activities in view" value={occurrences.length} />
      <StatCard label="Completion rate" value={`${completionRate}%`} />
      <StatCard label="Time logged" value={`${Math.round(totalMinutes / 60 * 10) / 10} h`} />
      <StatCard label="Categories" value={categoriesQuery.data?.length ?? 0} />
    </section>
    {showCategories && <section className="panel settings-panel">
      <div className="panel-heading"><h2>Activity categories</h2><span className="field-hint">Category fields are stored as data; adding them needs no code change.</span></div>
      <form className="inline-form" onSubmit={(event) => { event.preventDefault(); saveCategory.mutate() }}><label>New category<input value={newCategoryName} onChange={(event) => setNewCategoryName(event.target.value)} required maxLength={60} /></label><button className="secondary-button">Add category</button></form>
      <form className="inline-form category-field-form" onSubmit={(event) => { event.preventDefault(); addCategoryField.mutate() }}>
        <label>Category<select value={newField.categoryId} onChange={(event) => setNewField({ ...newField, categoryId: event.target.value })} required><option value="">Choose category</option>{categoriesQuery.data?.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
        <label>Field label<input value={newField.label} onChange={(event) => setNewField({ ...newField, label: event.target.value, key: event.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '_') })} required /></label>
        <label>Type<select value={newField.type} onChange={(event) => setNewField({ ...newField, type: event.target.value })}>{['text','number','date','select','checkbox','textarea'].map((type) => <option key={type}>{type}</option>)}</select></label>
        {newField.type === 'select' && <label>Options (comma separated)<input value={newField.options} onChange={(event) => setNewField({ ...newField, options: event.target.value })} required /></label>}
        <button className="secondary-button">Add field</button>
      </form>
      <div className="category-list">{categoriesQuery.data?.map((category) => <article key={category.id}><strong>{category.name}</strong><span>{Object.values(category.field_schema ?? {}).length} custom fields</span></article>)}</div>
    </section>}
    {isCreating && <section className="panel form-panel">
      <div className="panel-heading"><h2>{editingId ? 'Edit activity' : 'Create activity'}</h2><button className="text-button" onClick={() => { setCreating(false); setEditingId(null); setSearchParams({}) }}>Cancel</button></div>
      <form className="form-grid" onSubmit={submitActivity}>
        <label className="span-two">Activity title<input value={draft.title} onChange={(event) => updateDraftField('title', event.target.value)} required maxLength={180} /></label>
        <label>Category<select value={draft.category_id} onChange={(event) => setDraft((current) => ({ ...current, category_id: event.target.value, custom_fields: {} }))} required><option value="">Choose category</option>{categoriesQuery.data?.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
        <label>Date<input type="date" value={draft.activity_date} onChange={(event) => updateDraftField('activity_date', event.target.value)} required /></label>
        <label>Start time (Africa/Nairobi)<input type="time" value={draft.start_time} onChange={(event) => updateDraftField('start_time', event.target.value)} /></label>
        <label>End time<input type="time" value={draft.end_time} onChange={(event) => updateDraftField('end_time', event.target.value)} /></label>
        <label>Duration (minutes)<input type="number" min="0" value={draft.duration_minutes} onChange={(event) => updateDraftField('duration_minutes', event.target.value)} /></label>
        <label>Priority<select value={draft.priority} onChange={(event) => updateDraftField('priority', event.target.value)}>{['low','medium','high','critical'].map((value) => <option key={value}>{value}</option>)}</select></label>
        <label>Recurrence<select value={draft.recurrence} onChange={(event) => updateDraftField('recurrence', event.target.value)}>{[['none','Does not repeat'],['daily','Daily'],['weekly','Weekly'],['monthly','Monthly']].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        {draft.recurrence === 'weekly' && <fieldset className="weekday-picker span-two"><legend>Repeat on</legend>{days.map(([value,label]) => <label key={value}><input type="checkbox" checked={draft.recurrence_days.includes(value)} onChange={(event) => setDraft((current) => ({ ...current, recurrence_days: event.target.checked ? [...current.recurrence_days, value] : current.recurrence_days.filter((day) => day !== value) }))} />{label.slice(0, 2)}</label>)}</fieldset>}
        <label>Reminder (minutes before)<input type="number" min="0" value={draft.reminder_minutes} onChange={(event) => updateDraftField('reminder_minutes', event.target.value)} /></label>
        <label>Related goal<select value={draft.goal_id} onChange={(event) => setDraft((current) => ({ ...current, goal_id: event.target.value, goal_task_id: '' }))}><option value="">No linked goal</option>{goalsQuery.data?.map((goal) => <option key={goal.goal_id} value={goal.goal_id}>{goal.title}</option>)}</select></label>
        {draft.goal_id && <label>Linked goal task<select value={draft.goal_task_id} onChange={(event) => updateDraftField('goal_task_id', event.target.value)}><option value="">No linked task</option>{goalTasksQuery.data?.map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}</select></label>}
        {Object.entries(categoryFor(draft.category_id)?.field_schema ?? {}).map(([key, definition]) => <label key={key} className={definition.type === 'textarea' ? 'span-two' : ''}>
          {definition.label}
          {definition.type === 'checkbox'
            ? <input type="checkbox" checked={Boolean(draft.custom_fields[key])} onChange={(event) => setDraft((current) => ({ ...current, custom_fields: { ...current.custom_fields, [key]: event.target.checked } }))} />
            : definition.type === 'select'
              ? <select value={String(draft.custom_fields[key] ?? '')} onChange={(event) => setDraft((current) => ({ ...current, custom_fields: { ...current.custom_fields, [key]: event.target.value } }))}><option value="">Not set</option>{definition.options?.map((option) => <option key={option}>{option}</option>)}</select>
              : definition.type === 'textarea'
                ? <textarea value={String(draft.custom_fields[key] ?? '')} onChange={(event) => setDraft((current) => ({ ...current, custom_fields: { ...current.custom_fields, [key]: event.target.value } }))} />
                : <input type={definition.type} value={String(draft.custom_fields[key] ?? '')} onChange={(event) => setDraft((current) => ({ ...current, custom_fields: { ...current.custom_fields, [key]: event.target.value } }))} />}
        </label>)}
        <label className="span-two">Notes<textarea value={draft.notes} onChange={(event) => updateDraftField('notes', event.target.value)} /></label>
        <div className="form-actions"><button className="primary-button" disabled={saveActivity.isPending}>{saveActivity.isPending ? 'Saving…' : 'Save activity'}</button></div>
      </form>
    </section>}
    <section className="panel analytics-panel">
      <div className="panel-heading"><h2>Productivity analytics</h2><span className="field-hint">Logged time by category in the selected range</span></div>
      {analyticsQuery.data?.length ? <div className="activity-chart"><ResponsiveContainer width="100%" height={230}><BarChart data={analyticsQuery.data}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="category" stroke="var(--muted)" /><YAxis stroke="var(--muted)" /><Tooltip /><Bar dataKey="minutes" fill="var(--chart-gold)" radius={[4,4,0,0]} /></BarChart></ResponsiveContainer></div> : <EmptyState title="No completed activity time in this range" />}
    </section>
    <section className="panel activity-planner">
      <div className="panel-heading planner-heading"><h2>{mode === 'daily' ? 'Daily planner' : mode === 'weekly' ? 'Weekly planner' : 'Activity list'}</h2>
        <div className="planner-controls">
          <div className="segmented-control">{(['daily','weekly','list'] as const).map((value) => <button key={value} className={mode === value ? 'active' : ''} onClick={() => setMode(value)}>{value}</button>)}</div>
          <button className="secondary-button compact" onClick={() => setSelectedDate(addDate(selectedDate, mode === 'weekly' ? -7 : -1))}>Previous</button>
          <input type="date" value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)} aria-label="Planner date" />
          <button className="secondary-button compact" onClick={() => setSelectedDate(addDate(selectedDate, mode === 'weekly' ? 7 : 1))}>Next</button>
        </div>
      </div>
      <div className="activity-filters"><label>Status<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}>{activityStatuses.map((status) => <option key={status}>{status}</option>)}</select></label><label>Category<select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="all">All categories</option>{categoriesQuery.data?.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label></div>
      {activityQuery.isPending && <p className="field-hint">Loading activities…</p>}
      {!activityQuery.isPending && visibleOccurrences.length === 0 && <EmptyState title="No activities in this view" action="Create an activity to start planning" />}
      <div className="activity-list">{visibleOccurrences.map((occurrence) => {
        const activity = occurrence.activity as Activity
        const key = `${activity.id}:${occurrence.occurrenceDate}`
        const complete = completionsByKey.get(key)?.status === 'completed' || (!activity.recurrence_rule && activity.status === 'completed')
        const category = categoryFor(activity.category_id)
        return <article className={`activity-row ${complete ? 'completed' : ''}`} key={key}>
          <div className="activity-time">{formatNairobiTime(occurrence.startsAt)}<small>{occurrence.occurrenceDate}</small></div>
          <div className="activity-content"><strong>{activity.title}</strong><span>{category?.name ?? 'Activity'} · {activity.priority}{activity.recurrence_rule ? ' · recurring' : ''}</span>{activity.notes && <small>{activity.notes}</small>}
            {Object.entries(activity.custom_fields ?? {}).map(([field, value]) => <small key={field}>{category?.field_schema[field]?.label ?? field}: {String(value)}</small>)}</div>
          <div className="activity-actions">{!complete && <button className="text-button" disabled={recordOccurrence.isPending} onClick={() => recordOccurrence.mutate({ occurrence, action: 'complete' })}>Complete</button>}
            {activity.recurrence_rule && !complete && <button className="text-button" onClick={() => recordOccurrence.mutate({ occurrence, action: 'skip' })}>Skip</button>}
            <button className="text-button" onClick={() => startEdit(activity)}>Edit</button>
            {!activity.recurrence_rule && !complete && <button className="danger-link" onClick={() => cancelActivity.mutate(activity.id)}>Cancel</button>}
            {complete && <span className="status-badge">Completed</span>}
          </div>
        </article>
      })}</div>
    </section>
  </div>
}
