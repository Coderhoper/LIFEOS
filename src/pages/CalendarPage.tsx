import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays } from 'lucide-react'
import { EmptyState } from '../components/EmptyState'
import { supabase } from '../integrations/supabase/client'
import { useAuth } from '../auth/AuthContext'
import { buildRRule, nairobiDate, nairobiDateTime } from '../features/activities/recurrence'
import { expandCalendarSeries, type CalendarOccurrence, type CalendarSeries } from '../features/calendar/recurrence'

type CalendarData = { events: CalendarSeries[]; skips: Array<{ activity_id: string; occurrence_date: string }>; completions: Array<{ activity_id: string; occurrence_date: string }> }
const sources = [
  ['goal_deadline', 'Goal deadlines'], ['goal_milestone', 'Milestones'], ['activity', 'Activities'],
  ['habit', 'Habits'], ['personal_event', 'Personal events'],
] as const
const today = () => nairobiDate(new Date())
const dateOnly = (value: string) => new Date(`${value}T00:00:00Z`)
const formatDate = (date: Date) => date.toISOString().slice(0, 10)
const addDate = (value: string, days: number) => {
  const date = dateOnly(value)
  date.setUTCDate(date.getUTCDate() + days)
  return formatDate(date)
}
const timeInput = (value: string | null) => value
  ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value))
  : ''

export function CalendarPage() {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const [mode, setMode] = useState<'day' | 'week' | 'month'>('week')
  const [selectedDate, setSelectedDate] = useState(today())
  const [enabledSources, setEnabledSources] = useState<string[]>(sources.map(([source]) => source))
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState('')
  const [draft, setDraft] = useState({
    title: '', date: today(), start_time: '', end_time: '', all_day: false, recurrence: 'none', recurrence_days: [] as string[],
  })

  const monthFirstDay = `${selectedDate.slice(0, 7)}-01`
  const firstDay = mode === 'month'
    ? addDate(monthFirstDay, -((dateOnly(monthFirstDay).getUTCDay() + 6) % 7))
    : mode === 'week'
      ? addDate(selectedDate, -((dateOnly(selectedDate).getUTCDay() + 6) % 7))
      : selectedDate
  const lastDay = mode === 'month'
    ? addDate(firstDay, 41)
    : mode === 'week' ? addDate(firstDay, 6) : firstDay
  const rangeStart = nairobiDateTime(firstDay, '00:00')
  const rangeEnd = new Date(nairobiDateTime(addDate(lastDay, 1), '00:00').getTime() - 1)

  const calendarQuery = useQuery({
    queryKey: ['calendar', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_calendar').select('*').order('starts_at').limit(2000)
      if (error) throw error
      const events = (data ?? []) as CalendarSeries[]
      const activityIds = [...new Set(events.filter((event) => event.source === 'activity').map((event) => event.source_id))]
      if (!activityIds.length) return { events, skips: [], completions: [] } as CalendarData
      const [skips, completions] = await Promise.all([
        supabase.from('recurrence_exceptions').select('activity_id,occurrence_date').eq('exception_type', 'skip').in('activity_id', activityIds),
        supabase.from('activity_completions').select('activity_id,occurrence_date').eq('status', 'completed').in('activity_id', activityIds),
      ])
      if (skips.error) throw skips.error
      if (completions.error) throw completions.error
      return { events, skips: skips.data ?? [], completions: completions.data ?? [] } satisfies CalendarData
    },
  })
  const saveEvent = useMutation({
    mutationFn: async () => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      if (!draft.title.trim()) throw new Error('Event title is required.')
      const startsAt = nairobiDateTime(draft.date, draft.all_day ? '00:00' : draft.start_time || '09:00')
      const endsAt = draft.all_day || !draft.end_time ? null : nairobiDateTime(draft.date, draft.end_time)
      if (endsAt && endsAt < startsAt) throw new Error('End time must be after start time.')
      const payload = {
        user_id: session.user.id,
        title: draft.title.trim(),
        starts_at: startsAt.toISOString(),
        ends_at: endsAt?.toISOString() ?? null,
        all_day: draft.all_day,
        recurrence_rule: draft.recurrence === 'weekly'
          ? buildRRule(draft.recurrence, draft.recurrence_days)
          : buildRRule(draft.recurrence),
      }
      const request = editingId
        ? supabase.from('calendar_events').update(payload).eq('id', editingId)
        : supabase.from('calendar_events').insert(payload)
      const { error } = await request
      if (error) throw error
    },
    onSuccess: async () => {
      setFormOpen(false)
      setEditingId(null)
      setDraft({ title: '', date: selectedDate, start_time: '', end_time: '', all_day: false, recurrence: 'none', recurrence_days: [] })
      setErrorMessage('')
      await queryClient.invalidateQueries({ queryKey: ['calendar', session?.user.id] })
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Calendar event could not be saved.'),
  })
  const deleteEvent = useMutation({
    mutationFn: async (id: string) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { error } = await supabase.from('calendar_events').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['calendar', session?.user.id] }),
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Calendar event could not be deleted.'),
  })

  const data = calendarQuery.data ?? { events: [], skips: [], completions: [] }
  const skipped = new Set(data.skips.map((item) => `${item.activity_id}:${item.occurrence_date}`))
  const completed = new Set(data.completions.map((item) => `${item.activity_id}:${item.occurrence_date}`))
  const occurrences = data.events
    .filter((event) => enabledSources.includes(event.source))
    .flatMap((event) => expandCalendarSeries(event, rangeStart, rangeEnd))
    .filter((item) => !(item.series.source === 'activity' && skipped.has(`${item.series.source_id}:${item.date}`)))
    .sort((left, right) => left.startsAt.getTime() - right.startsAt.getTime())
  const byDate = new Map<string, CalendarOccurrence[]>()
  for (const occurrence of occurrences) byDate.set(occurrence.date, [...(byDate.get(occurrence.date) ?? []), occurrence])
  const selectedOccurrences = byDate.get(selectedDate) ?? []

  function toggleSource(source: string) {
    setEnabledSources((current) => current.includes(source) ? current.filter((value) => value !== source) : [...current, source])
  }
  function moveRange(direction: number) {
    const delta = mode === 'day' ? 1 : mode === 'week' ? 7 : 30
    setSelectedDate(addDate(selectedDate, delta * direction))
  }
  function openCreate(date = selectedDate) {
    setEditingId(null)
    setDraft({ title: '', date, start_time: '', end_time: '', all_day: false, recurrence: 'none', recurrence_days: [] })
    setFormOpen(true)
    setErrorMessage('')
  }
  function openEdit(occurrence: CalendarOccurrence) {
    const event = occurrence.series
    if (event.source !== 'personal_event') return
    const rule = event.recurrence_rule ?? ''
    const frequency = rule.match(/FREQ=([A-Z]+)/)?.[1]?.toLowerCase() ?? 'none'
    const recurrenceDays = rule.match(/BYDAY=([^;]+)/)?.[1]?.split(',') ?? []
    setEditingId(event.event_id)
    setDraft({
      title: event.title,
      date: nairobiDate(new Date(event.starts_at)),
      start_time: timeInput(event.starts_at),
      end_time: timeInput(event.ends_at),
      all_day: event.all_day,
      recurrence: frequency,
      recurrence_days: recurrenceDays,
    })
    setFormOpen(true)
  }
  function submitEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage('')
    if (draft.recurrence === 'weekly' && !draft.recurrence_days.length) return setErrorMessage('Choose at least one weekday.')
    saveEvent.mutate()
  }
  const monthCells = Array.from({ length: 42 }, (_, index) => addDate(firstDay, index))

  return <div>
    <div className="page-heading"><div><p className="eyebrow">One calendar, all areas</p><h1>Calendar</h1><p className="page-subtitle">Activities, goal dates, milestones, habit schedules, and personal events.</p></div><button className="primary-button" onClick={() => openCreate()}>Add personal event</button></div>
    {calendarQuery.isError && <p className="inline-error" role="alert">{calendarQuery.error.message}</p>}
    {errorMessage && <p className="inline-error" role="alert">{errorMessage}</p>}
    {formOpen && <section className="panel form-panel">
      <div className="panel-heading"><h2>{editingId ? 'Edit personal event' : 'New personal event'}</h2><button className="text-button" onClick={() => setFormOpen(false)}>Cancel</button></div>
      <form className="form-grid" onSubmit={submitEvent}>
        <label className="span-two">Event title<input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} required maxLength={180} /></label>
        <label>Date<input type="date" value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} required /></label>
        <label className="checkbox-field"><input type="checkbox" checked={draft.all_day} onChange={(event) => setDraft({ ...draft, all_day: event.target.checked })} /> All day</label>
        {!draft.all_day && <><label>Start time (Africa/Nairobi)<input type="time" value={draft.start_time} onChange={(event) => setDraft({ ...draft, start_time: event.target.value })} /></label><label>End time<input type="time" value={draft.end_time} onChange={(event) => setDraft({ ...draft, end_time: event.target.value })} /></label></>}
        <label>Repeat<select value={draft.recurrence} onChange={(event) => setDraft({ ...draft, recurrence: event.target.value })}>{[['none','Does not repeat'],['daily','Daily'],['weekly','Weekly'],['monthly','Monthly']].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        {draft.recurrence === 'weekly' && <fieldset className="weekday-picker span-two"><legend>Repeat on</legend>{[['MO','M'],['TU','T'],['WE','W'],['TH','T'],['FR','F'],['SA','S'],['SU','S']].map(([value,label]) => <label key={value}><input type="checkbox" checked={draft.recurrence_days.includes(value)} onChange={(event) => setDraft((current) => ({ ...current, recurrence_days: event.target.checked ? [...current.recurrence_days, value] : current.recurrence_days.filter((day) => day !== value) }))} />{label}</label>)}</fieldset>}
        <div className="form-actions"><button className="primary-button" disabled={saveEvent.isPending}>{saveEvent.isPending ? 'Saving…' : 'Save event'}</button></div>
      </form>
    </section>}
    <section className="panel calendar-panel">
      <div className="panel-heading calendar-toolbar">
        <div className="segmented-control">{(['day','week','month'] as const).map((value) => <button key={value} className={mode === value ? 'active' : ''} onClick={() => setMode(value)}>{value}</button>)}</div>
        <div className="calendar-nav"><button className="secondary-button compact" onClick={() => moveRange(-1)}>Previous</button><input type="date" value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)} aria-label="Calendar date" /><button className="secondary-button compact" onClick={() => moveRange(1)}>Next</button></div>
      </div>
      <div className="calendar-source-filters">{sources.map(([source, label]) => <label key={source}><input type="checkbox" checked={enabledSources.includes(source)} onChange={() => toggleSource(source)} />{label}</label>)}</div>
      {calendarQuery.isPending && <p className="field-hint">Loading calendar…</p>}
      {mode === 'month' ? <div className="calendar-month">
        {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((day) => <strong className="calendar-weekday" key={day}>{day}</strong>)}
        {monthCells.map((date) => <button key={date} className={`calendar-cell ${date === selectedDate ? 'selected' : ''} ${date.startsWith(selectedDate.slice(0,7)) ? '' : 'outside-month'}`} onClick={() => setSelectedDate(date)}>
          <span>{Number(date.slice(8,10))}</span>{byDate.get(date)?.slice(0,3).map((item) => <small key={`${item.series.source}:${item.series.event_id}:${item.date}`} className={`calendar-event-chip ${item.series.source}`}>{item.series.title}</small>)}
          {(byDate.get(date)?.length ?? 0) > 3 && <small className="field-hint">+{(byDate.get(date)?.length ?? 0) - 3} more</small>}
        </button>)}
      </div> : mode === 'week' ? <div className="calendar-week">
        {Array.from({ length: 7 }, (_, index) => addDate(firstDay, index)).map((date) => <button key={date} className={`calendar-day-column ${date === selectedDate ? 'selected' : ''}`} onClick={() => setSelectedDate(date)}>
          <strong>{new Intl.DateTimeFormat('en-KE', { timeZone: 'Africa/Nairobi', weekday: 'short', day: 'numeric', month: 'short' }).format(nairobiDateTime(date, '12:00'))}</strong>
          {(byDate.get(date) ?? []).map((item) => <span className={`calendar-event-chip ${item.series.source}`} key={`${item.series.source}:${item.series.event_id}:${item.date}`}>{item.series.title}</span>)}
        </button>)}
      </div> : <div className="calendar-day-view"><strong>{new Intl.DateTimeFormat('en-KE', { timeZone: 'Africa/Nairobi', dateStyle: 'full' }).format(nairobiDateTime(selectedDate, '12:00'))}</strong></div>}
      <div className="calendar-agenda"><div className="panel-heading"><h2>{selectedDate} agenda</h2><button className="text-button" onClick={() => openCreate(selectedDate)}>Add event</button></div>
        {selectedOccurrences.length === 0 ? <EmptyState title="Nothing scheduled for this date" /> : selectedOccurrences.map((item) => {
          const personal = item.series.source === 'personal_event'
          const completedOccurrence = item.series.source === 'activity' && completed.has(`${item.series.source_id}:${item.date}`)
          return <article className="calendar-agenda-item" key={`${item.series.source}:${item.series.event_id}:${item.date}`}><span className={`calendar-source-dot ${item.series.source}`} /><div><strong>{item.series.title}</strong><small>{item.series.all_day ? 'All day' : new Intl.DateTimeFormat('en-KE', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit' }).format(item.startsAt)} · {item.series.source.replaceAll('_', ' ')}</small></div>
            {completedOccurrence && <span className="status-badge">Completed</span>}
            {personal && <div className="activity-actions"><button className="text-button" onClick={() => openEdit(item)}>Edit</button><button className="danger-link" onClick={() => deleteEvent.mutate(item.series.event_id)}>Delete</button></div>}
          </article>
        })}
      </div>
      <p className="field-hint calendar-footnote"><CalendarDays size={13} /> Recurring series are expanded for the visible date range; skipped activity occurrences are omitted.</p>
    </section>
  </div>
}
