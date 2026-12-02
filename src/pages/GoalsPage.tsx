import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../integrations/supabase/client'
import { useAuth } from '../auth/AuthContext'
import { EmptyState } from '../components/EmptyState'
import { StatCard } from '../components/StatCard'
import { HypotheticalBanner } from '../components/HypotheticalBanner'

type Goal = {
  goal_id: string
  user_id: string
  title: string
  description: string | null
  parent_goal_id: string | null
  category_id: string | null
  priority: string
  start_date: string | null
  deadline: string | null
  measure: string
  target_value: number | null
  target_currency: string | null
  source_view: string | null
  manual_progress_pct: number | null
  status: string
  is_ambition: boolean
  ambition_label: string | null
  progress_pct: number | null
  waiting_for_data_source: boolean
  is_overdue: boolean
  is_at_risk: boolean
}
type Category = { id: string; name: string; is_system: boolean }
type GoalTask = { id: string; title: string; status: string; due_date: string | null }
type Milestone = { id: string; title: string; status: string; due_date: string | null }
type GoalNote = { id: string; body: string; created_at: string }

const measures = [
  ['financial_amount', 'Financial amount'],
  ['completed_tasks', 'Completed tasks'],
  ['milestone_completion', 'Milestone completion'],
  ['time_spent', 'Time spent (minutes)'],
  ['manual_percentage', 'Manual percentage'],
  ['custom_numeric', 'Custom numeric'],
] as const
const priorities = ['low', 'medium', 'high', 'critical']
const goalStatuses = ['not_started', 'active', 'on_hold', 'completed', 'cancelled', 'archived']

export function GoalsPage() {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [creating, setCreating] = useState(searchParams.get('create') === '1')
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null)
  const [manualProgressDirty, setManualProgressDirty] = useState(false)
  const [showCategoryForm, setShowCategoryForm] = useState(false)
  const [categoryName, setCategoryName] = useState('')
  const [formError, setFormError] = useState('')
  const [query, setQuery] = useState('')
  const [draft, setDraft] = useState({
    title: '', description: '', category_id: '', parent_goal_id: '', priority: 'medium', start_date: '', deadline: '',
    measure: 'manual_percentage', target_value: '', target_currency: 'USD', manual_progress_pct: '',
    status: 'active', is_ambition: false, ambition_label: '',
  })
  const [taskTitle, setTaskTitle] = useState('')
  const [taskDueDate, setTaskDueDate] = useState('')
  const [milestoneTitle, setMilestoneTitle] = useState('')
  const [milestoneDueDate, setMilestoneDueDate] = useState('')
  const [noteBody, setNoteBody] = useState('')
  const [customValue, setCustomValue] = useState('')

  const goalsQuery = useQuery({
    queryKey: ['goal-progress', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_goal_progress').select('*').order('deadline', { ascending: true, nullsFirst: false })
      if (error) throw error
      return (data ?? []) as Goal[]
    },
  })
  const categoriesQuery = useQuery({
    queryKey: ['goal-categories', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('goal_categories').select('id,name,is_system').order('name')
      if (error) throw error
      return (data ?? []) as Category[]
    },
  })
  const goals = goalsQuery.data ?? []
  const selectedGoal = goals.find((goal) => goal.goal_id === selectedId) ?? goals[0] ?? null
  const selectedGoalId = selectedGoal?.goal_id
  const tasksQuery = useQuery({
    queryKey: ['goal-tasks', session?.user.id, selectedGoalId],
    enabled: Boolean(supabase && session && selectedGoalId),
    queryFn: async () => {
      if (!supabase || !selectedGoalId) throw new Error('Select a goal first.')
      const { data, error } = await supabase.from('goal_tasks').select('id,title,status,due_date').eq('goal_id', selectedGoalId).order('created_at')
      if (error) throw error
      return (data ?? []) as GoalTask[]
    },
  })
  const milestonesQuery = useQuery({
    queryKey: ['goal-milestones', session?.user.id, selectedGoalId],
    enabled: Boolean(supabase && session && selectedGoalId),
    queryFn: async () => {
      if (!supabase || !selectedGoalId) throw new Error('Select a goal first.')
      const { data, error } = await supabase.from('goal_milestones').select('id,title,status,due_date').eq('goal_id', selectedGoalId).order('due_date', { ascending: true })
      if (error) throw error
      return (data ?? []) as Milestone[]
    },
  })
  const notesQuery = useQuery({
    queryKey: ['goal-notes', session?.user.id, selectedGoalId],
    enabled: Boolean(supabase && session && selectedGoalId),
    queryFn: async () => {
      if (!supabase || !selectedGoalId) throw new Error('Select a goal first.')
      const { data, error } = await supabase.from('goal_notes').select('id,body,created_at').eq('goal_id', selectedGoalId).order('created_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as GoalNote[]
    },
  })

  const refresh = async () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['goal-progress', session?.user.id] }),
    queryClient.invalidateQueries({ queryKey: ['goal-tasks', session?.user.id] }),
    queryClient.invalidateQueries({ queryKey: ['goal-milestones', session?.user.id] }),
    queryClient.invalidateQueries({ queryKey: ['goal-notes', session?.user.id] }),
  ])
  const addGoal = useMutation({
    mutationFn: async () => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      if (draft.start_date && draft.deadline && draft.deadline < draft.start_date) throw new Error('Deadline must be on or after the start date.')
      const measure = draft.measure
      const payload = {
        user_id: session.user.id,
        title: draft.title.trim(),
        description: draft.description.trim() || null,
        category_id: draft.category_id || null,
        parent_goal_id: draft.parent_goal_id || null,
        priority: draft.priority,
        start_date: draft.start_date || null,
        deadline: draft.deadline || null,
        measure,
        target_value: ['financial_amount', 'custom_numeric'].includes(measure) || measure === 'time_spent'
          ? draft.target_value === '' ? null : Number(draft.target_value)
          : null,
        target_currency: ['financial_amount', 'custom_numeric'].includes(measure) ? draft.target_currency : null,
        source_view: measure === 'financial_amount' ? 'v_contribution_progress' : null,
        manual_progress_pct: measure === 'manual_percentage' && draft.manual_progress_pct !== ''
          ? Number(draft.manual_progress_pct)
          : null,
        status: draft.status,
        is_ambition: draft.is_ambition,
        ambition_label: draft.is_ambition ? draft.ambition_label.trim() || null : null,
      }
      if (editingGoalId) {
        const { error } = await supabase.from('goals').update(payload).eq('id', editingGoalId)
        if (error) throw error
        return editingGoalId
      }
      const { data, error } = await supabase.from('goals').insert(payload).select('id').single()
      if (error) throw error
      return data.id as string
    },
    onSuccess: async (id) => {
      await refresh()
      setSelectedId(id)
      setCreating(false)
      setEditingGoalId(null)
      setSearchParams({})
      setFormError('')
    },
    onError: (error) => setFormError(error instanceof Error ? error.message : 'Goal could not be saved.'),
  })
  const updateGoal = useMutation({
    mutationFn: async (values: Partial<Goal> & { goal_id: string }) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { goal_id, ...payload } = values
      const { error } = await supabase.from('goals').update(payload).eq('id', goal_id)
      if (error) throw error
    },
    onSuccess: async () => {
      setManualProgressDirty(false)
      await refresh()
    },
    onError: (error) => setFormError(error instanceof Error ? error.message : 'Goal could not be updated.'),
  })
  const addCategory = useMutation({
    mutationFn: async () => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      const { error } = await supabase.from('goal_categories').insert({ user_id: session.user.id, name: categoryName.trim(), is_system: false })
      if (error) throw error
    },
    onSuccess: async () => {
      setCategoryName('')
      setShowCategoryForm(false)
      await queryClient.invalidateQueries({ queryKey: ['goal-categories', session?.user.id] })
    },
    onError: (error) => setFormError(error instanceof Error ? error.message : 'Category could not be added.'),
  })
  const saveChild = useMutation({
    mutationFn: async ({ table, payload }: { table: string; payload: Record<string, unknown> }) => {
      if (!supabase || !session || !selectedGoal) throw new Error('Select a goal first.')
      const { error } = await supabase.from(table).insert({ ...payload, user_id: session.user.id, goal_id: selectedGoal.goal_id })
      if (error) throw error
    },
    onSuccess: async () => {
      setTaskTitle('')
      setTaskDueDate('')
      setMilestoneTitle('')
      setMilestoneDueDate('')
      setNoteBody('')
      setFormError('')
      await refresh()
    },
    onError: (error) => setFormError(error instanceof Error ? error.message : 'Could not save this goal item.'),
  })
  const updateChild = useMutation({
    mutationFn: async ({ table, id, payload }: { table: string; id: string; payload: Record<string, unknown> }) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { error } = await supabase.from(table).update(payload).eq('id', id)
      if (error) throw error
    },
    onSuccess: refresh,
    onError: (error) => setFormError(error instanceof Error ? error.message : 'Could not update this goal item.'),
  })
  const addProgress = useMutation({
    mutationFn: async () => {
      if (!supabase || !session || !selectedGoal) throw new Error('Select a goal first.')
      const value = Number(customValue)
      if (!Number.isFinite(value) || value < 0) throw new Error('Enter a non-negative current value.')
      const { error } = await supabase.from('goal_progress_log').insert({
        user_id: session.user.id,
        goal_id: selectedGoal.goal_id,
        source_type: 'custom_numeric',
        measured_value: value,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setCustomValue('')
      setFormError('')
      await refresh()
    },
    onError: (error) => setFormError(error instanceof Error ? error.message : 'Progress could not be recorded.'),
  })

  const filteredGoals = goals.filter((goal) => goal.title.toLowerCase().includes(query.toLowerCase()))
  const activeCount = goals.filter((goal) => goal.status === 'active').length
  const overdueCount = goals.filter((goal) => goal.is_overdue).length
  const atRiskCount = goals.filter((goal) => goal.is_at_risk).length

  function submitGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    addGoal.mutate()
  }
  function handleCreateGoal() {
    setEditingGoalId(null)
    setManualProgressDirty(false)
    setDraft({
      title: '', description: '', category_id: '', parent_goal_id: '', priority: 'medium', start_date: '', deadline: '',
      measure: 'manual_percentage', target_value: '', target_currency: 'USD', manual_progress_pct: '',
      status: 'active', is_ambition: false, ambition_label: '',
    })
    setCreating(true)
    setSearchParams({ create: '1' })
  }
  function handleEditGoal(goal: Goal) {
    setEditingGoalId(goal.goal_id)
    setManualProgressDirty(true)
    setDraft({
      title: goal.title,
      description: goal.description ?? '',
      category_id: goal.category_id ?? '',
      parent_goal_id: goal.parent_goal_id ?? '',
      priority: goal.priority,
      start_date: goal.start_date ?? '',
      deadline: goal.deadline ?? '',
      measure: goal.measure,
      target_value: goal.target_value?.toString() ?? '',
      target_currency: goal.target_currency ?? 'USD',
      manual_progress_pct: goal.manual_progress_pct?.toString() ?? '',
      status: goal.status,
      is_ambition: goal.is_ambition,
      ambition_label: goal.ambition_label ?? '',
    })
    setCreating(true)
    setSearchParams({})
    setFormError('')
  }
  function submitChild(event: FormEvent<HTMLFormElement>, table: string, value: string) {
    event.preventDefault()
    const trimmed = value.trim()
    if (!trimmed) return
    const payload = table === 'goal_notes' ? { body: trimmed } : { title: trimmed }
    saveChild.mutate({ table, payload })
  }

  return <div>
    <div className="page-heading">
      <div><p className="eyebrow">Plan and measure</p><h1>Goals</h1><p className="page-subtitle">Progress is derived from each goal’s measurement method.</p></div>
      <div className="heading-actions">
        <button className="secondary-button" onClick={() => setShowCategoryForm((value) => !value)}>Categories</button>
        <button className="primary-button" onClick={handleCreateGoal}>Add goal</button>
      </div>
    </div>
    {goalsQuery.isError && <p className="inline-error" role="alert">{goalsQuery.error.message}</p>}
    {categoriesQuery.isError && <p className="inline-error" role="alert">{categoriesQuery.error.message}</p>}
    {formError && <p className="inline-error" role="alert">{formError}</p>}
    <section className="stats-grid">
      <StatCard label="Total goals" value={goals.length} />
      <StatCard label="Active" value={activeCount} />
      <StatCard label="Overdue" value={overdueCount} />
      <StatCard label="At risk" value={atRiskCount} />
    </section>
    {showCategoryForm && <form className="panel inline-form" onSubmit={(event) => { event.preventDefault(); addCategory.mutate() }}>
      <label>New goal category<input value={categoryName} onChange={(event) => setCategoryName(event.target.value)} required maxLength={60} /></label>
      <button className="primary-button" disabled={addCategory.isPending}>Add category</button>
    </form>}
    {creating && <section className="panel form-panel">
      <div className="panel-heading"><h2>{editingGoalId ? 'Edit goal' : 'Create a goal'}</h2><button className="text-button" onClick={() => { setCreating(false); setEditingGoalId(null); setSearchParams({}) }}>Cancel</button></div>
      <form className="form-grid" onSubmit={submitGoal}>
        <label className="span-two">Goal title<input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} required maxLength={180} /></label>
        <label className="span-two">Description<textarea value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></label>
        <label>Category<select value={draft.category_id} onChange={(event) => setDraft({ ...draft, category_id: event.target.value })}><option value="">No category</option>{categoriesQuery.data?.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
        <label>Parent goal<select value={draft.parent_goal_id} onChange={(event) => setDraft({ ...draft, parent_goal_id: event.target.value })}><option value="">Top-level goal</option>{goals.map((goal) => <option key={goal.goal_id} value={goal.goal_id}>{goal.title}</option>)}</select></label>
        <label>Priority<select value={draft.priority} onChange={(event) => setDraft({ ...draft, priority: event.target.value })}>{priorities.map((priority) => <option key={priority}>{priority}</option>)}</select></label>
        <label>Status<select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value })}>{goalStatuses.map((status) => <option key={status}>{status}</option>)}</select></label>
        <label>Measurement<select value={draft.measure} onChange={(event) => setDraft({ ...draft, measure: event.target.value })}>{measures.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>Start date<input type="date" value={draft.start_date} onChange={(event) => setDraft({ ...draft, start_date: event.target.value })} /></label>
        <label>Deadline<input type="date" value={draft.deadline} min={draft.start_date || undefined} onChange={(event) => setDraft({ ...draft, deadline: event.target.value })} /></label>
        {['financial_amount', 'custom_numeric', 'time_spent'].includes(draft.measure) && <label>Target value<input type="number" min="0.0001" step="any" value={draft.target_value} onChange={(event) => setDraft({ ...draft, target_value: event.target.value })} required={draft.measure !== 'time_spent'} /></label>}
        {['financial_amount', 'custom_numeric'].includes(draft.measure) && <label>Target currency<select value={draft.target_currency} onChange={(event) => setDraft({ ...draft, target_currency: event.target.value })}>{['KES','USD','EUR','GBP'].map((currency) => <option key={currency}>{currency}</option>)}</select></label>}
        {draft.measure === 'financial_amount' && <p className="field-hint span-two">Financial progress uses v_contribution_progress and remains unavailable until that data source is connected.</p>}
        {draft.measure === 'manual_percentage' && <label>Manual progress (%)<input type="number" min="0" max="100" step="0.1" value={draft.manual_progress_pct} onChange={(event) => setDraft({ ...draft, manual_progress_pct: event.target.value })} /></label>}
        <label className="checkbox-field span-two"><input type="checkbox" checked={draft.is_ambition} onChange={(event) => setDraft({ ...draft, is_ambition: event.target.checked })} /> Mark as an ambition, not a guaranteed outcome</label>
        {draft.is_ambition && <label className="span-two">Ambition label<input value={draft.ambition_label} onChange={(event) => setDraft({ ...draft, ambition_label: event.target.value })} placeholder="Ambition – not a guaranteed outcome" /></label>}
        <div className="form-actions"><button className="primary-button" disabled={addGoal.isPending}>{addGoal.isPending ? 'Saving…' : 'Save goal'}</button></div>
      </form>
    </section>}
    <div className="goal-layout">
      <section className="panel goal-list-panel">
        <div className="panel-heading"><h2>Your goals</h2><span className="field-hint">{goals.length} records</span></div>
        <input className="list-search" placeholder="Filter goals" value={query} onChange={(event) => setQuery(event.target.value)} />
        {goalsQuery.isPending && <p className="field-hint">Loading goals…</p>}
        {!goalsQuery.isPending && filteredGoals.length === 0 && <EmptyState title="No goals match yet" action="Create a goal to begin" />}
        <div className="goal-list">{filteredGoals.map((goal) => (
          <button key={goal.goal_id} className={`goal-list-item ${goal.goal_id === selectedGoal?.goal_id ? 'selected' : ''}`} onClick={() => { setSelectedId(goal.goal_id); setManualProgressDirty(false) }}>
            <span className="goal-list-copy"><strong>{goal.title}</strong><small>{goal.priority} · {goal.status.replaceAll('_', ' ')}</small></span>
            <span className="goal-list-progress">{goal.waiting_for_data_source ? 'Waiting' : `${Math.round(goal.progress_pct ?? 0)}%`}</span>
          </button>
        ))}</div>
      </section>
      {selectedGoal && <section className="panel goal-detail-panel">
        <div className="panel-heading goal-detail-heading">
        <div><p className="eyebrow">{selectedGoal.measure.replaceAll('_', ' ')}</p><h2>{selectedGoal.title}</h2></div>
        <div className="goal-detail-actions"><button className="secondary-button compact" onClick={() => handleEditGoal(selectedGoal)}>Edit</button><select aria-label="Goal status" value={selectedGoal.status} onChange={(event) => updateGoal.mutate({ goal_id: selectedGoal.goal_id, status: event.target.value })}>{goalStatuses.map((status) => <option key={status}>{status}</option>)}</select></div>
        </div>
        {selectedGoal.is_ambition && <HypotheticalBanner>{selectedGoal.ambition_label || 'Ambition – not a guaranteed outcome'}</HypotheticalBanner>}
        {selectedGoal.waiting_for_data_source && <p className="notice">Waiting for data source: <code>v_contribution_progress</code></p>}
        {!selectedGoal.waiting_for_data_source && <div className="goal-progress"><div className="goal-progress-track"><span style={{ width: `${Math.min(100, Math.max(0, selectedGoal.progress_pct ?? 0))}%` }} /></div><strong>{Math.round(selectedGoal.progress_pct ?? 0)}%</strong></div>}
        <div className="goal-flags">
          {selectedGoal.is_overdue && <span className="status-badge danger">Overdue</span>}
          {selectedGoal.is_at_risk && <span className="status-badge warning">At risk</span>}
          {selectedGoal.deadline && <span className="field-hint">Deadline {selectedGoal.deadline}</span>}
          {selectedGoal.target_value !== null && <span className="field-hint">Target {selectedGoal.target_value} {selectedGoal.target_currency || (selectedGoal.measure === 'time_spent' ? 'minutes' : '')}</span>}
        </div>
        {selectedGoal.measure === 'manual_percentage' && <form className="inline-form compact-form" onSubmit={(event) => {
          event.preventDefault()
          const value = Number(draft.manual_progress_pct)
          if (!Number.isFinite(value) || value < 0 || value > 100) return setFormError('Manual progress must be between 0 and 100.')
          updateGoal.mutate({ goal_id: selectedGoal.goal_id, manual_progress_pct: value })
        }}>
          <label>Update manual progress (%)<input type="number" min="0" max="100" step="0.1" value={manualProgressDirty ? draft.manual_progress_pct : selectedGoal.manual_progress_pct?.toString() ?? ''} onChange={(event) => { setManualProgressDirty(true); setDraft({ ...draft, manual_progress_pct: event.target.value }) }} /></label>
          <button className="secondary-button" disabled={updateGoal.isPending}>Save progress</button>
        </form>}
        {selectedGoal.measure === 'custom_numeric' && <form className="inline-form compact-form" onSubmit={(event) => { event.preventDefault(); addProgress.mutate() }}>
          <label>Record current value<input type="number" min="0" step="any" value={customValue} onChange={(event) => setCustomValue(event.target.value)} required /></label>
          <button className="secondary-button" disabled={addProgress.isPending}>Record value</button>
        </form>}
        <div className="goal-subsections">
          <section><div className="panel-heading"><h3>Milestones</h3></div>
            <form className="mini-add-form" onSubmit={(event) => { event.preventDefault(); if (milestoneTitle.trim()) saveChild.mutate({ table: 'goal_milestones', payload: { title: milestoneTitle.trim(), due_date: milestoneDueDate || null } }) }}><input placeholder="Add a milestone" value={milestoneTitle} onChange={(event) => setMilestoneTitle(event.target.value)} required /><input type="date" aria-label="Milestone due date" value={milestoneDueDate} onChange={(event) => setMilestoneDueDate(event.target.value)} /><button className="secondary-button compact">Add</button></form>
            {milestonesQuery.data?.length ? milestonesQuery.data.map((milestone) => <label className="check-row" key={milestone.id}><input type="checkbox" checked={milestone.status === 'completed'} onChange={(event) => updateChild.mutate({ table: 'goal_milestones', id: milestone.id, payload: { status: event.target.checked ? 'completed' : 'planned', completed_at: event.target.checked ? new Date().toISOString() : null } })} /><span>{milestone.title}{milestone.due_date && <small>{milestone.due_date}</small>}</span></label>) : <p className="field-hint">No milestones yet.</p>}
          </section>
          <section><div className="panel-heading"><h3>Tasks</h3></div>
            <form className="mini-add-form" onSubmit={(event) => { event.preventDefault(); if (taskTitle.trim()) saveChild.mutate({ table: 'goal_tasks', payload: { title: taskTitle.trim(), due_date: taskDueDate || null } }) }}><input placeholder="Add a goal task" value={taskTitle} onChange={(event) => setTaskTitle(event.target.value)} required /><input type="date" aria-label="Task due date" value={taskDueDate} onChange={(event) => setTaskDueDate(event.target.value)} /><button className="secondary-button compact">Add</button></form>
            {tasksQuery.data?.length ? tasksQuery.data.map((task) => <label className="check-row" key={task.id}><input type="checkbox" checked={task.status === 'completed'} onChange={(event) => updateChild.mutate({ table: 'goal_tasks', id: task.id, payload: { status: event.target.checked ? 'completed' : 'todo', completed_at: event.target.checked ? new Date().toISOString() : null } })} /><span>{task.title}{task.due_date && <small>{task.due_date}</small>}</span></label>) : <p className="field-hint">No tasks yet.</p>}
          </section>
          <section><div className="panel-heading"><h3>Notes</h3></div>
            <form className="note-add-form" onSubmit={(event) => submitChild(event, 'goal_notes', noteBody)}><textarea placeholder="Add a note" value={noteBody} onChange={(event) => setNoteBody(event.target.value)} required /><button className="secondary-button compact">Save note</button></form>
            {notesQuery.data?.map((note) => <p className="goal-note" key={note.id}>{note.body}<small>{new Date(note.created_at).toLocaleDateString()}</small></p>)}
          </section>
          <section><div className="panel-heading"><h3>Attachments</h3></div><button className="secondary-button" disabled title="Document links arrive in Stage 8">Attach file</button><p className="field-hint">Attachments through Documents will be enabled in Stage 8.</p></section>
        </div>
      </section>}
    </div>
  </div>
}
