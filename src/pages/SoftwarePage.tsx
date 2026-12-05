import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { EmptyState } from '../components/EmptyState'
import { StatCard } from '../components/StatCard'
import { useAuth } from '../auth/AuthContext'
import { supabase } from '../integrations/supabase/client'
import { nairobiDate, nairobiDateTime } from '../features/activities/recurrence'
import { suggestedTopics } from '../features/software/suggestedTopics'

type LearningRecord = {
  id: string
  topic: string
  skill_id: string | null
  related_project_id: string | null
  objective: string | null
  planned_hours: number
  resource_url: string | null
  exercises: string | null
  completion_pct: number
  proficiency: number | null
}
type Skill = { id: string; name: string; proficiency: number | null; learning_status: string; last_reviewed_at: string | null }
type Project = { id: string; name: string }
type Goal = { goal_id: string; title: string; status: string }
type LearningHour = {
  session_id: string
  learning_record_id: string
  topic: string
  skill_id: string | null
  project_id: string | null
  project_name: string | null
  session_date: string
  duration_minutes: number
  actual_hours: number
}
type LearningSession = {
  recordId: string
  projectId: string
  taskId: string
  goalId: string
  date: string
  time: string
  durationMinutes: string
  notes: string
}
type RecordDraft = {
  topic: string
  skillId: string
  projectId: string
  objective: string
  plannedHours: string
  resourceUrl: string
  exercises: string
}
const emptyRecords: LearningRecord[] = []
const emptyHours: LearningHour[] = []

const blankRecord = (): RecordDraft => ({
  topic: '', skillId: '', projectId: '', objective: '', plannedHours: '0', resourceUrl: '', exercises: '',
})
const blankSession = (recordId = ''): LearningSession => ({
  recordId,
  projectId: '',
  taskId: '',
  goalId: '',
  date: nairobiDate(new Date()),
  time: new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()),
  durationMinutes: '',
  notes: '',
})

export function SoftwarePage() {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [recordDraft, setRecordDraft] = useState<RecordDraft>(blankRecord())
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null)
  const [recordFormOpen, setRecordFormOpen] = useState(false)
  const [sessionDraft, setSessionDraft] = useState<LearningSession>(blankSession())
  const [sessionFormOpen, setSessionFormOpen] = useState(false)
  const [skillId, setSkillId] = useState('')
  const [skillProficiency, setSkillProficiency] = useState('')
  const [skillStatus, setSkillStatus] = useState('learning')
  const [deleteRecord, setDeleteRecord] = useState<LearningRecord | null>(null)
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  const recordsQuery = useQuery({
    queryKey: ['learning-records', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('learning_records').select('*').order('topic')
      if (error) throw error
      return (data ?? []) as LearningRecord[]
    },
  })
  const skillsQuery = useQuery({
    queryKey: ['software-skills', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('skills')
        .select('id,name,proficiency,learning_status,last_reviewed_at').order('name')
      if (error) throw error
      return (data ?? []) as Skill[]
    },
  })
  const projectsQuery = useQuery({
    queryKey: ['software-project-options', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('projects').select('id,name').neq('status', 'archived').order('name')
      if (error) throw error
      return (data ?? []) as Project[]
    },
  })
  const goalsQuery = useQuery({
    queryKey: ['software-goal-options', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_goal_progress').select('goal_id,title,status').neq('status', 'archived').order('title')
      if (error) throw error
      return (data ?? []) as Goal[]
    },
  })
  const hoursQuery = useQuery({
    queryKey: ['learning-hours', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_learning_hours')
        .select('session_id,learning_record_id,topic,skill_id,project_id,project_name,session_date,duration_minutes,actual_hours')
        .order('session_date')
      if (error) throw error
      return (data ?? []) as LearningHour[]
    },
  })
  const tasksQuery = useQuery({
    queryKey: ['software-project-tasks', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('project_tasks').select('id,project_id,title,status').neq('status', 'completed').order('title')
      if (error) throw error
      return data ?? []
    },
  })

  const records = recordsQuery.data ?? emptyRecords
  const hours = hoursQuery.data ?? emptyHours
  const skills = skillsQuery.data ?? []
  const projects = projectsQuery.data ?? []
  const goals = goalsQuery.data ?? []
  const tasks = tasksQuery.data ?? []
  const totalHours = hours.reduce((sum, item) => sum + Number(item.actual_hours), 0)
  const actualByRecord = useMemo(() => hours.reduce<Record<string, number>>((totals, item) => {
    totals[item.learning_record_id] = (totals[item.learning_record_id] ?? 0) + Number(item.actual_hours)
    return totals
  }, {}), [hours])
  const chartData = useMemo(() => {
    const daily = new Map<string, number>()
    for (const item of hours) daily.set(item.session_date, (daily.get(item.session_date) ?? 0) + Number(item.actual_hours))
    return [...daily.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-14)
      .map(([date, value]) => ({ date: date.slice(5), hours: Math.round(value * 100) / 100 }))
  }, [hours])
  const skill = skills.find((item) => item.id === skillId)

  const requestedCreate = searchParams.get('create')
  const showRecordForm = recordFormOpen || requestedCreate === 'topic'
  const showSessionForm = sessionFormOpen || (requestedCreate === 'session' && records.length > 0)

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['learning-records', session?.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['learning-hours', session?.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['software-skills', session?.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['software-project-tasks', session?.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['software-project-progress', session?.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['software-overview', session?.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['goal-progress', session?.user.id] }),
    ])
  }

  const addSuggested = useMutation({
    mutationFn: async () => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      const { error } = await supabase.from('learning_records').upsert(
        suggestedTopics.map((topic) => ({ user_id: session.user.id, topic })),
        { onConflict: 'user_id,topic', ignoreDuplicates: true },
      )
      if (error) throw error
    },
    onSuccess: async () => {
      setErrorMessage('')
      setSuccessMessage('Suggested topics were added. Existing topics were left unchanged.')
      await refresh()
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Suggested topics could not be added.'),
  })

  const saveRecord = useMutation({
    mutationFn: async () => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      if (!recordDraft.topic.trim()) throw new Error('Enter a topic.')
      const plannedHours = Number(recordDraft.plannedHours)
      if (!Number.isFinite(plannedHours) || plannedHours < 0) throw new Error('Planned hours must be zero or more.')
      const payload = {
        user_id: session.user.id,
        topic: recordDraft.topic.trim(),
        skill_id: recordDraft.skillId || null,
        related_project_id: recordDraft.projectId || null,
        objective: recordDraft.objective.trim() || null,
        planned_hours: plannedHours,
        resource_url: recordDraft.resourceUrl.trim() || null,
        exercises: recordDraft.exercises.trim() || null,
      }
      const request = editingRecordId
        ? supabase.from('learning_records').update(payload).eq('id', editingRecordId)
        : supabase.from('learning_records').insert(payload)
      const { error } = await request
      if (error) throw error
    },
    onSuccess: async () => {
      setRecordDraft(blankRecord())
      setEditingRecordId(null)
      setRecordFormOpen(false)
      setErrorMessage('')
      setSuccessMessage('Learning topic saved.')
      setSearchParams({})
      await refresh()
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Learning topic could not be saved.'),
  })

  const removeRecord = useMutation({
    mutationFn: async (record: LearningRecord) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { error } = await supabase.from('learning_records').delete().eq('id', record.id)
      if (error) throw error
    },
    onSuccess: async () => {
      setDeleteRecord(null)
      setErrorMessage('')
      await refresh()
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Learning topic could not be removed.'),
  })

  const saveProgress = useMutation({
    mutationFn: async () => {
      if (!supabase || !skillId) throw new Error('Choose a skill.')
      const proficiency = skillProficiency === '' ? null : Number(skillProficiency)
      if (proficiency !== null && (!Number.isInteger(proficiency) || proficiency < 0 || proficiency > 5)) {
        throw new Error('Proficiency must be between 0 and 5.')
      }
      const { error } = await supabase.from('skills').update({
        proficiency,
        learning_status: skillStatus,
        last_reviewed_at: new Date().toISOString(),
      }).eq('id', skillId)
      if (error) throw error
    },
    onSuccess: async () => {
      setErrorMessage('')
      setSuccessMessage('Skill progress updated by you.')
      await refresh()
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Skill progress could not be updated.'),
  })

  const saveSession = useMutation({
    mutationFn: async () => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      const recordId = sessionDraft.recordId || records[0]?.id
      if (!recordId) throw new Error('Choose a learning topic.')
      const durationMinutes = Number(sessionDraft.durationMinutes)
      if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 10080) {
        throw new Error('Enter session time in minutes (1–10,080).')
      }
      const startedAt = nairobiDateTime(sessionDraft.date, sessionDraft.time)
      if (Number.isNaN(startedAt.getTime())) throw new Error('Enter a valid session date and time.')
      const { error } = await supabase.from('learning_sessions').insert({
        user_id: session.user.id,
        learning_record_id: recordId,
        project_id: sessionDraft.projectId || null,
        task_id: sessionDraft.taskId || null,
        goal_id: sessionDraft.goalId || null,
        started_at: startedAt.toISOString(),
        duration_minutes: durationMinutes,
        notes: sessionDraft.notes.trim() || null,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setSessionDraft(blankSession(records[0]?.id ?? ''))
      setSessionFormOpen(false)
      setErrorMessage('')
      setSuccessMessage('Learning session logged.')
      setSearchParams({})
      await refresh()
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Learning session could not be logged.'),
  })

  const updateRecordProgress = useMutation({
    mutationFn: async ({ recordId, completion, proficiency }: { recordId: string; completion: number; proficiency: number | null }) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      if (!Number.isFinite(completion) || completion < 0 || completion > 100) throw new Error('Completion must be between 0 and 100.')
      if (proficiency !== null && (!Number.isInteger(proficiency) || proficiency < 0 || proficiency > 5)) {
        throw new Error('Proficiency must be between 0 and 5.')
      }
      const { error } = await supabase.from('learning_records')
        .update({ completion_pct: completion, proficiency }).eq('id', recordId)
      if (error) throw error
    },
    onSuccess: async () => {
      setErrorMessage('')
      await refresh()
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Topic progress could not be updated.'),
  })

  function editRecord(record: LearningRecord) {
    setEditingRecordId(record.id)
    setRecordDraft({
      topic: record.topic,
      skillId: record.skill_id ?? '',
      projectId: record.related_project_id ?? '',
      objective: record.objective ?? '',
      plannedHours: String(record.planned_hours),
      resourceUrl: record.resource_url ?? '',
      exercises: record.exercises ?? '',
    })
    setRecordFormOpen(true)
    setSessionFormOpen(false)
    setSearchParams({})
  }

  function submitRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage('')
    setSuccessMessage('')
    saveRecord.mutate()
  }

  function submitSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage('')
    setSuccessMessage('')
    saveSession.mutate()
  }

  const isPending = recordsQuery.isPending || skillsQuery.isPending || projectsQuery.isPending
  const queryError = recordsQuery.error ?? skillsQuery.error ?? projectsQuery.error ?? goalsQuery.error ?? hoursQuery.error ?? tasksQuery.error

  return <div className="software-page">
    <div className="page-heading">
      <div><p className="eyebrow">Software engineering</p><h1>Learning roadmap</h1><p className="page-subtitle">Plan topics, log real sessions, and update your own skill progress.</p></div>
      <div className="workspace-actions">
        <button className="secondary-button" onClick={() => addSuggested.mutate()} disabled={addSuggested.isPending}>
          {addSuggested.isPending ? 'Adding topics…' : 'Add 15 suggested topics'}
        </button>
        <button className="primary-button" onClick={() => { setSearchParams({}); setEditingRecordId(null); setRecordDraft(blankRecord()); setRecordFormOpen((value) => !value); setSessionFormOpen(false) }}>Add topic</button>
        <button className="secondary-button" onClick={() => { setSearchParams({}); setSessionDraft(blankSession(records[0]?.id ?? '')); setSessionFormOpen((value) => !value); setRecordFormOpen(false) }} disabled={!records.length}>Log session</button>
      </div>
    </div>

    {queryError && <p className="inline-error" role="alert">{queryError.message}</p>}
    {errorMessage && <p className="inline-error" role="alert">{errorMessage}</p>}
    {successMessage && <p className="inline-success" role="status">{successMessage}</p>}
    {isPending && <section className="panel"><p>Loading your learning workspace…</p></section>}

    {!isPending && <div className="stage6-stat-grid">
      <StatCard label="Learning topics" value={records.length} note="Saved roadmap records" />
      <StatCard label="Learning hours" value={`${totalHours.toFixed(1)}h`} note="Calculated from logged sessions" />
      <StatCard label="Skills tracked" value={skills.length} note="Progress changes only by your action" />
      <StatCard label="Projects" value={projects.length} note="Available for learning links" />
    </div>}

    {showRecordForm && <section className="panel form-panel mobile-sheet-open stage6-form">
      <div className="panel-heading"><h2>{editingRecordId ? 'Edit learning topic' : 'Add learning topic'}</h2><button className="text-button" onClick={() => { setRecordFormOpen(false); setSearchParams({}) }}>Close</button></div>
      <form className="form-grid" onSubmit={submitRecord}>
        <label>Topic<input required maxLength={160} value={recordDraft.topic} onChange={(event) => setRecordDraft({ ...recordDraft, topic: event.target.value })} /></label>
        <label>Related skill<select value={recordDraft.skillId} onChange={(event) => setRecordDraft({ ...recordDraft, skillId: event.target.value })}><option value="">Not linked</option>{skills.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Related project<select value={recordDraft.projectId} onChange={(event) => setRecordDraft({ ...recordDraft, projectId: event.target.value })}><option value="">Not linked</option>{projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Planned hours<input type="number" min="0" step="0.25" value={recordDraft.plannedHours} onChange={(event) => setRecordDraft({ ...recordDraft, plannedHours: event.target.value })} /></label>
        <label className="span-two">Objective<textarea maxLength={2000} value={recordDraft.objective} onChange={(event) => setRecordDraft({ ...recordDraft, objective: event.target.value })} /></label>
        <label>Resource URL<input type="url" maxLength={2000} value={recordDraft.resourceUrl} onChange={(event) => setRecordDraft({ ...recordDraft, resourceUrl: event.target.value })} /></label>
        <label>Exercises<textarea maxLength={4000} value={recordDraft.exercises} onChange={(event) => setRecordDraft({ ...recordDraft, exercises: event.target.value })} /></label>
        <div className="form-actions"><button type="button" className="secondary-button" onClick={() => { setRecordFormOpen(false); setEditingRecordId(null); setSearchParams({}) }}>Cancel</button><button type="submit" className="primary-button" disabled={saveRecord.isPending}>{saveRecord.isPending ? 'Saving…' : 'Save topic'}</button></div>
      </form>
    </section>}

    {showSessionForm && <section className="panel form-panel mobile-sheet-open stage6-form">
      <div className="panel-heading"><h2>Log a learning session</h2><button className="text-button" onClick={() => { setSessionFormOpen(false); setSearchParams({}) }}>Close</button></div>
      <form className="form-grid" onSubmit={submitSession}>
        <label>Learning topic<select required value={sessionDraft.recordId || records[0]?.id || ''} onChange={(event) => {
          const record = records.find((item) => item.id === event.target.value)
          setSessionDraft({ ...sessionDraft, recordId: event.target.value, projectId: record?.related_project_id ?? '' })
        }}><option value="">Choose a topic</option>{records.map((item) => <option key={item.id} value={item.id}>{item.topic}</option>)}</select></label>
        <label>Project<select value={sessionDraft.projectId} onChange={(event) => setSessionDraft({ ...sessionDraft, projectId: event.target.value, taskId: '' })}><option value="">No project</option>{projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Task<select value={sessionDraft.taskId} onChange={(event) => {
          const task = tasks.find((item) => item.id === event.target.value)
          setSessionDraft({ ...sessionDraft, taskId: event.target.value, projectId: task?.project_id ?? sessionDraft.projectId })
        }}><option value="">No task</option>{tasks.filter((item) => !sessionDraft.projectId || item.project_id === sessionDraft.projectId).map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <label>Goal<select value={sessionDraft.goalId} onChange={(event) => setSessionDraft({ ...sessionDraft, goalId: event.target.value })}><option value="">No goal</option>{goals.map((item) => <option key={item.goal_id} value={item.goal_id}>{item.title}</option>)}</select></label>
        <label>Date<input type="date" required value={sessionDraft.date} onChange={(event) => setSessionDraft({ ...sessionDraft, date: event.target.value })} /></label>
        <label>Start time (Nairobi)<input type="time" required value={sessionDraft.time} onChange={(event) => setSessionDraft({ ...sessionDraft, time: event.target.value })} /></label>
        <label>Duration (minutes)<input type="number" min="1" max="10080" step="1" required value={sessionDraft.durationMinutes} onChange={(event) => setSessionDraft({ ...sessionDraft, durationMinutes: event.target.value })} /></label>
        <label className="span-two">Notes<textarea maxLength={2000} value={sessionDraft.notes} onChange={(event) => setSessionDraft({ ...sessionDraft, notes: event.target.value })} /></label>
        <div className="form-actions"><button type="button" className="secondary-button" onClick={() => { setSessionFormOpen(false); setSearchParams({}) }}>Cancel</button><button type="submit" className="primary-button" disabled={saveSession.isPending}>{saveSession.isPending ? 'Logging…' : 'Log session'}</button></div>
      </form>
    </section>}

    <section className="stage6-two-column">
      <section className="panel stage6-chart-panel">
        <div className="panel-heading"><h2>Learning hours</h2><span className="field-hint">Recent daily totals · Africa/Nairobi</span></div>
        {chartData.length ? <div className="stage6-chart">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="date" tick={{ fill: 'var(--muted)', fontSize: 10 }} />
              <YAxis allowDecimals tick={{ fill: 'var(--muted)', fontSize: 10 }} />
              <Tooltip />
              <Bar dataKey="hours" name="Hours" fill="var(--chart-gold)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div> : <EmptyState title="No learning sessions yet" action="Log a session to build your hours chart." />}
      </section>
      <section className="panel">
        <div className="panel-heading"><h2>Update skill progress</h2><span className="field-hint">Only changed by your explicit action</span></div>
        {skills.length ? <form className="form-grid" onSubmit={(event) => { event.preventDefault(); saveProgress.mutate() }}>
          <label className="span-two">Skill<select required value={skillId} onChange={(event) => {
            const selected = skills.find((item) => item.id === event.target.value)
            setSkillId(event.target.value)
            setSkillProficiency(selected?.proficiency === null || !selected ? '' : String(selected.proficiency))
            setSkillStatus(selected?.learning_status ?? 'learning')
          }}><option value="">Choose a skill</option>{skills.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>Proficiency (0–5)<select value={skillProficiency} onChange={(event) => setSkillProficiency(event.target.value)}><option value="">Not assessed</option>{[0, 1, 2, 3, 4, 5].map((level) => <option key={level} value={level}>{level}</option>)}</select></label>
          <label>Learning status<select value={skillStatus} onChange={(event) => setSkillStatus(event.target.value)}>{['unset', 'planned', 'learning', 'practising', 'proficient'].map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}</select></label>
          <p className="field-hint span-two">Last reviewed: {skill?.last_reviewed_at ? new Date(skill.last_reviewed_at).toLocaleDateString() : 'Not reviewed'}</p>
          <div className="form-actions"><button type="submit" className="primary-button" disabled={!skillId || saveProgress.isPending}>{saveProgress.isPending ? 'Saving…' : 'Save skill progress'}</button></div>
        </form> : <EmptyState title="No skills available" action="Add a skill from My Profile before tracking progress." />}
      </section>
    </section>

    <section className="panel stage6-panel">
      <div className="panel-heading"><h2>Learning roadmap</h2><span className="field-hint">Actual hours come only from logged sessions.</span></div>
      {!records.length ? <EmptyState title="Your roadmap is empty" action="Add a topic or choose the suggested topics to start." /> :
        <div className="record-list">{records.map((record) => <article className="record-card stage6-record" key={record.id}>
          <div className="record-card-main">
            <strong>{record.topic}</strong>
            <p className="stage6-record-objective">{record.objective || 'No objective added yet.'}</p>
            <div className="record-meta">
              <span>{actualByRecord[record.id]?.toFixed(1) ?? '0.0'} / {Number(record.planned_hours).toFixed(1)} hours</span>
              <span>{record.completion_pct}% complete</span>
              <span>{skills.find((item) => item.id === record.skill_id)?.name ?? 'No linked skill'}</span>
              <span>{projects.find((item) => item.id === record.related_project_id)?.name ?? 'No related project'}</span>
            </div>
            {record.resource_url && <a className="text-link stage6-resource" href={record.resource_url} target="_blank" rel="noreferrer">Open learning resource</a>}
            <div className="stage6-progress-edit">
              <label>Completion %<input aria-label={`Completion for ${record.topic}`} type="number" min="0" max="100" step="1" defaultValue={record.completion_pct} onBlur={(event) => {
                const value = Number(event.currentTarget.value)
                if (value !== Number(record.completion_pct)) updateRecordProgress.mutate({ recordId: record.id, completion: value, proficiency: record.proficiency })
              }} /></label>
              <label>Topic proficiency<select aria-label={`Proficiency for ${record.topic}`} defaultValue={record.proficiency ?? ''} onChange={(event) => updateRecordProgress.mutate({
                recordId: record.id, completion: Number(record.completion_pct), proficiency: event.target.value === '' ? null : Number(event.target.value),
              })}><option value="">Not assessed</option>{[0, 1, 2, 3, 4, 5].map((level) => <option key={level} value={level}>{level}</option>)}</select></label>
            </div>
          </div>
          <div className="record-actions"><button onClick={() => editRecord(record)}>Edit</button><button className="danger-link" onClick={() => setDeleteRecord(record)}>Remove</button></div>
        </article>)}</div>}
    </section>

    <section className="panel stage6-panel">
      <div className="panel-heading"><h2>Recent sessions</h2><button className="text-button" onClick={() => { setSearchParams({}); setSessionDraft(blankSession(records[0]?.id ?? '')); setSessionFormOpen(true) }} disabled={!records.length}>Log session</button></div>
      {!hours.length ? <EmptyState title="No sessions logged" /> : <div className="stage6-session-list">
        {[...hours].reverse().slice(0, 10).map((item) => <article className="stage6-session-row" key={item.session_id}>
          <strong>{item.topic}</strong><span>{item.session_date}</span><span>{item.actual_hours}h</span><span>{item.project_name ?? 'No project'}</span>
        </article>)}
      </div>}
    </section>

    <ConfirmDialog
      open={Boolean(deleteRecord)}
      title="Remove this learning topic?"
      description="Its logged sessions will also be removed. This cannot be undone."
      confirmLabel="Remove topic"
      busy={removeRecord.isPending}
      onCancel={() => setDeleteRecord(null)}
      onConfirm={() => { if (deleteRecord) removeRecord.mutate(deleteRecord) }}
    />
  </div>
}
