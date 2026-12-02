import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { EmptyState } from '../components/EmptyState'
import { StatCard } from '../components/StatCard'
import { supabase } from '../integrations/supabase/client'
import { useAuth } from '../auth/AuthContext'
import { nairobiDate } from '../features/activities/recurrence'

type Habit = {
  id: string
  name: string
  description: string | null
  frequency: 'daily' | 'weekly' | 'monthly' | 'custom'
  days_of_week: string[]
  days_of_month: number[]
  start_date: string
  status: 'active' | 'paused' | 'archived'
}
type HabitStat = {
  habit_id: string
  current_streak: number
  completed_7d: number
  expected_7d: number
  consistency_7d: number
  completed_30d: number
  expected_30d: number
  consistency_30d: number
  last_completed_on: string | null
}
type HabitLog = { habit_id: string; log_date: string; completed: boolean }
type HabitPause = { habit_id: string; starts_on: string; ends_on: string | null }

const weekDays = [['MO','Monday'],['TU','Tuesday'],['WE','Wednesday'],['TH','Thursday'],['FR','Friday'],['SA','Saturday'],['SU','Sunday']]
const today = () => nairobiDate(new Date())
const dateOnly = (value: string) => new Date(`${value}T00:00:00Z`)
const formatDate = (date: Date) => date.toISOString().slice(0, 10)
const addDate = (value: string, days: number) => {
  const date = dateOnly(value)
  date.setUTCDate(date.getUTCDate() + days)
  return formatDate(date)
}

export function HabitsPage() {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const [creating, setCreating] = useState(false)
  const [formError, setFormError] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [frequency, setFrequency] = useState<Habit['frequency']>('daily')
  const [daysOfWeek, setDaysOfWeek] = useState<string[]>([])
  const [daysOfMonth, setDaysOfMonth] = useState('')

  const habitsQuery = useQuery({
    queryKey: ['habits', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('habits').select('id,name,description,frequency,days_of_week,days_of_month,start_date,status').neq('status', 'archived').order('created_at')
      if (error) throw error
      return (data ?? []) as Habit[]
    },
  })
  const statsQuery = useQuery({
    queryKey: ['habit-stats', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_habit_stats').select('*')
      if (error) throw error
      return (data ?? []) as HabitStat[]
    },
  })
  const historyStart = addDate(today(), -89)
  const logsQuery = useQuery({
    queryKey: ['habit-logs', session?.user.id, historyStart],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('habit_logs').select('habit_id,log_date,completed').gte('log_date', historyStart).lte('log_date', today())
      if (error) throw error
      return (data ?? []) as HabitLog[]
    },
  })
  const pausesQuery = useQuery({
    queryKey: ['habit-pauses', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('habit_pauses').select('habit_id,starts_on,ends_on')
      if (error) throw error
      return (data ?? []) as HabitPause[]
    },
  })

  const refresh = async () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['habits', session?.user.id] }),
    queryClient.invalidateQueries({ queryKey: ['habit-stats', session?.user.id] }),
    queryClient.invalidateQueries({ queryKey: ['habit-logs', session?.user.id] }),
    queryClient.invalidateQueries({ queryKey: ['habit-pauses', session?.user.id] }),
    queryClient.invalidateQueries({ queryKey: ['calendar', session?.user.id] }),
  ])
  const addHabit = useMutation({
    mutationFn: async () => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      const numericDays = daysOfMonth.split(',').map((value) => Number(value.trim())).filter(Number.isInteger)
      const { error } = await supabase.from('habits').insert({
        user_id: session.user.id,
        name: name.trim(),
        description: description.trim() || null,
        frequency,
        days_of_week: ['weekly', 'custom'].includes(frequency) ? daysOfWeek : [],
        days_of_month: frequency === 'monthly' ? numericDays : [],
        start_date: today(),
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await refresh()
      setName('')
      setDescription('')
      setFrequency('daily')
      setDaysOfWeek([])
      setDaysOfMonth('')
      setCreating(false)
      setFormError('')
    },
    onError: (error) => setFormError(error instanceof Error ? error.message : 'Habit could not be created.'),
  })
  const checkIn = useMutation({
    mutationFn: async ({ habitId, completed }: { habitId: string; completed: boolean }) => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      const { error } = await supabase.from('habit_logs').upsert({
        user_id: session.user.id, habit_id: habitId, log_date: today(), completed,
      }, { onConflict: 'habit_id,log_date' })
      if (error) throw error
    },
    onSuccess: refresh,
    onError: (error) => setFormError(error instanceof Error ? error.message : 'Check-in could not be saved.'),
  })
  const changePause = useMutation({
    mutationFn: async (habit: Habit) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { error } = await supabase.rpc(habit.status === 'paused' ? 'resume_habit' : 'pause_habit', { p_habit_id: habit.id })
      if (error) throw error
    },
    onSuccess: refresh,
    onError: (error) => setFormError(error instanceof Error ? error.message : 'Habit pause state could not be updated.'),
  })
  const archiveHabit = useMutation({
    mutationFn: async (habitId: string) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { error } = await supabase.from('habits').update({ status: 'archived' }).eq('id', habitId)
      if (error) throw error
    },
    onSuccess: refresh,
    onError: (error) => setFormError(error instanceof Error ? error.message : 'Habit could not be archived.'),
  })

  const habits = habitsQuery.data ?? []
  const logs = logsQuery.data ?? []
  const pauses = pausesQuery.data ?? []
  const statsById = new Map((statsQuery.data ?? []).map((stat) => [stat.habit_id, stat]))
  const logsByKey = new Map(logs.map((log) => [`${log.habit_id}:${log.log_date}`, log]))
  const activeCount = habits.filter((habit) => habit.status === 'active').length
  const todayCheckins = habits.filter((habit) => logsByKey.get(`${habit.id}:${today()}`)?.completed).length
  const recentDates = useMemo(() => Array.from({ length: 30 }, (_, index) => addDate(today(), index - 29)), [])

  function scheduleLabel(habit: Habit) {
    if (habit.frequency === 'daily') return 'Daily'
    if (habit.frequency === 'monthly') return `Monthly · day${habit.days_of_month.length > 1 ? 's' : ''} ${habit.days_of_month.join(', ')}`
    return `${habit.frequency === 'custom' ? 'Custom' : 'Weekly'} · ${habit.days_of_week.join(', ')}`
  }
  function isPausedOn(habitId: string, date: string) {
    return pauses.some((pause) => pause.habit_id === habitId && pause.starts_on <= date && (pause.ends_on === null || pause.ends_on >= date))
  }
  function isScheduledOn(habit: Habit, date: string) {
    const parsed = dateOnly(date)
    if (date < habit.start_date || isPausedOn(habit.id, date)) return false
    if (habit.frequency === 'daily') return true
    if (habit.frequency === 'monthly') return habit.days_of_month.includes(parsed.getUTCDate())
    const day = ['SU','MO','TU','WE','TH','FR','SA'][parsed.getUTCDay()]
    return habit.days_of_week.includes(day)
  }
  function submitHabit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    if (['weekly', 'custom'].includes(frequency) && daysOfWeek.length === 0) return setFormError('Choose at least one weekday.')
    if (frequency === 'monthly') {
      const values = daysOfMonth.split(',').map((value) => Number(value.trim()))
      if (!values.length || values.some((value) => !Number.isInteger(value) || value < 1 || value > 31)) return setFormError('Enter month days from 1 to 31, separated by commas.')
    }
    addHabit.mutate()
  }

  return <div>
    <div className="page-heading"><div><p className="eyebrow">Consistency without pressure</p><h1>Habits</h1><p className="page-subtitle">Paused dates are excluded from expected-day and consistency counts.</p></div><button className="primary-button" onClick={() => setCreating((value) => !value)}>Add habit</button></div>
    {(habitsQuery.isError || statsQuery.isError || logsQuery.isError || pausesQuery.isError) && <p className="inline-error" role="alert">{habitsQuery.error?.message ?? statsQuery.error?.message ?? logsQuery.error?.message ?? pausesQuery.error?.message}</p>}
    {formError && <p className="inline-error" role="alert">{formError}</p>}
    <section className="stats-grid"><StatCard label="Active habits" value={activeCount} /><StatCard label="Checked in today" value={todayCheckins} /><StatCard label="Paused" value={habits.filter((habit) => habit.status === 'paused').length} /></section>
    {creating && <section className="panel form-panel">
      <div className="panel-heading"><h2>Create a habit</h2><button className="text-button" onClick={() => setCreating(false)}>Cancel</button></div>
      <form className="form-grid" onSubmit={submitHabit}>
        <label>Habit name<input value={name} onChange={(event) => setName(event.target.value)} required maxLength={100} /></label>
        <label>Frequency<select value={frequency} onChange={(event) => setFrequency(event.target.value as Habit['frequency'])}>{[['daily','Daily'],['weekly','Weekly'],['monthly','Monthly'],['custom','Custom weekdays']].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        {['weekly','custom'].includes(frequency) && <fieldset className="weekday-picker span-two"><legend>Scheduled weekdays</legend>{weekDays.map(([value,label]) => <label key={value}><input type="checkbox" checked={daysOfWeek.includes(value)} onChange={(event) => setDaysOfWeek((current) => event.target.checked ? [...current, value] : current.filter((day) => day !== value))} />{label.slice(0,2)}</label>)}</fieldset>}
        {frequency === 'monthly' && <label>Days of month<input value={daysOfMonth} onChange={(event) => setDaysOfMonth(event.target.value)} placeholder="1, 15, 28" required /></label>}
        <label className="span-two">Description<textarea value={description} onChange={(event) => setDescription(event.target.value)} /></label>
        <div className="form-actions"><button className="primary-button" disabled={addHabit.isPending}>{addHabit.isPending ? 'Saving…' : 'Save habit'}</button></div>
      </form>
    </section>}
    {habitsQuery.isPending && <p className="field-hint">Loading habits…</p>}
    {!habitsQuery.isPending && habits.length === 0 && <section className="panel"><EmptyState title="No habits yet" action="Choose a habit and add it when you are ready" /></section>}
    <div className="habit-grid">{habits.map((habit) => {
      const stats = statsById.get(habit.id)
      const todayLog = logsByKey.get(`${habit.id}:${today()}`)
      const scheduledToday = isScheduledOn(habit, today())
      return <section className={`panel habit-card ${habit.status}`} key={habit.id}>
        <div className="panel-heading"><div><h2>{habit.name}</h2><span className="field-hint">{scheduleLabel(habit)}</span></div><span className={`status-badge ${habit.status === 'paused' ? 'neutral' : ''}`}>{habit.status}</span></div>
        {habit.description && <p className="habit-description">{habit.description}</p>}
        <div className="habit-stats">
          <div><strong>{stats?.current_streak ?? 0}</strong><span>Current streak</span></div>
          <div><strong>{Math.round(stats?.consistency_7d ?? 0)}%</strong><span>7-day consistency</span></div>
          <div><strong>{Math.round(stats?.consistency_30d ?? 0)}%</strong><span>30-day consistency</span></div>
        </div>
        <div className="habit-checkin">
          <strong>Last 30 days</strong>
          <div className="habit-heatmap" aria-label={`${habit.name} last 30 days`}>
            {recentDates.map((date) => {
              const log = logsByKey.get(`${habit.id}:${date}`)
              const paused = isPausedOn(habit.id, date)
              const scheduled = isScheduledOn(habit, date)
              const className = paused ? 'paused' : log?.completed ? 'done' : scheduled ? 'scheduled' : 'off-day'
              return <button key={date} type="button" className={`habit-day ${className}`} title={`${date}${paused ? ' · paused' : log?.completed ? ' · completed' : scheduled ? ' · scheduled' : ' · not scheduled'}`} disabled={habit.status !== 'active' || !scheduled || date !== today()} onClick={() => checkIn.mutate({ habitId: habit.id, completed: !log?.completed })} aria-label={`${date}${log?.completed ? ' checked in' : ' not checked in'}`} />
            })}
          </div>
          {habit.status === 'active' && scheduledToday ? <button className={`secondary-button compact ${todayLog?.completed ? 'checkin-done' : ''}`} onClick={() => checkIn.mutate({ habitId: habit.id, completed: !todayLog?.completed })}>{todayLog?.completed ? 'Checked in today · Undo' : 'Check in today'}</button> : <span className="field-hint">{habit.status === 'paused' ? 'Paused days are not counted.' : 'Not scheduled today.'}</span>}
        </div>
        <div className="habit-actions"><button className="secondary-button compact" onClick={() => changePause.mutate(habit)} disabled={changePause.isPending}>{habit.status === 'paused' ? 'Resume' : 'Pause'}</button><button className="danger-link" onClick={() => archiveHabit.mutate(habit.id)}>Archive</button></div>
      </section>
    })}</div>
  </div>
}
