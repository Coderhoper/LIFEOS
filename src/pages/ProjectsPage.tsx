import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { EmptyState } from '../components/EmptyState'
import { FileUploader } from '../components/FileUploader'
import { AttachmentPanel } from '../components/AttachmentPanel'
import { useAuth } from '../auth/AuthContext'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { supabase } from '../integrations/supabase/client'

type Project = {
  id: string
  seed_key: string | null
  name: string
  description: string | null
  objectives: string | null
  tech_stack: string[]
  status: string
  start_date: string | null
  end_date: string | null
  github_url: string | null
  deployment_url: string | null
  challenges: string | null
  lessons_learned: string | null
}
type Progress = {
  project_id: string
  total_tasks: number
  completed_tasks: number
  tasks_in_progress: number
  total_milestones: number
  completed_milestones: number
  estimated_hours: number
  actual_hours: number
  progress_pct: number
}
type ProjectTask = {
  id: string
  project_id: string
  title: string
  description: string | null
  status: string
  priority: string
  assignee: string | null
  due_date: string | null
  estimated_hours: number | null
}
type TaskDependency = { id: string; task_id: string; depends_on_task_id: string }
type Milestone = { id: string; title: string; description: string | null; due_date: string | null; status: string }
type Skill = { id: string; name: string }
type Goal = { goal_id: string; title: string; status: string }
type ProjectMedia = {
  id: string
  project_id: string
  media_kind: 'screenshot' | 'document'
  object_path: string
  file_name: string
  content_type: string
  file_size: number
  signed_url: string
}
type ProjectDraft = {
  name: string
  description: string
  objectives: string
  techStack: string
  status: string
  startDate: string
  endDate: string
  githubUrl: string
  deploymentUrl: string
  challenges: string
  lessonsLearned: string
}
type TaskDraft = {
  title: string
  description: string
  status: string
  priority: string
  assignee: string
  dueDate: string
  estimatedHours: string
  dependencyIds: string[]
}

const taskColumns = [
  { value: 'backlog', label: 'Backlog' },
  { value: 'todo', label: 'To do' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'testing', label: 'Testing' },
  { value: 'completed', label: 'Completed' },
] as const
const projectStatuses = ['planned', 'active', 'on_hold', 'completed', 'archived']
const priorities = ['low', 'medium', 'high', 'critical']
const blankProject = (): ProjectDraft => ({
  name: '', description: '', objectives: '', techStack: '', status: 'planned', startDate: '', endDate: '',
  githubUrl: '', deploymentUrl: '', challenges: '', lessonsLearned: '',
})
const blankTask = (): TaskDraft => ({
  title: '', description: '', status: 'backlog', priority: 'medium', assignee: '', dueDate: '', estimatedHours: '', dependencyIds: [],
})
const projectDraftFrom = (project: Project): ProjectDraft => ({
  name: project.name,
  description: project.description ?? '',
  objectives: project.objectives ?? '',
  techStack: project.tech_stack.join(', '),
  status: project.status,
  startDate: project.start_date ?? '',
  endDate: project.end_date ?? '',
  githubUrl: project.github_url ?? '',
  deploymentUrl: project.deployment_url ?? '',
  challenges: project.challenges ?? '',
  lessonsLearned: project.lessons_learned ?? '',
})

export function ProjectsPage() {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [selectedProjectId, setSelectedProjectId] = useState('')
  const [projectDraft, setProjectDraft] = useState<ProjectDraft>(blankProject())
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null)
  const [projectFormOpen, setProjectFormOpen] = useState(false)
  const [taskDraft, setTaskDraft] = useState<TaskDraft>(blankTask())
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null)
  const [taskFormOpen, setTaskFormOpen] = useState(false)
  const [milestoneTitle, setMilestoneTitle] = useState('')
  const [milestoneDate, setMilestoneDate] = useState('')
  const [milestoneDescription, setMilestoneDescription] = useState('')
  const [skillToLink, setSkillToLink] = useState('')
  const [goalToLink, setGoalToLink] = useState('')
  const [mediaKind, setMediaKind] = useState<'screenshot' | 'document'>('screenshot')
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null)
  const [deleteTask, setDeleteTask] = useState<ProjectTask | null>(null)
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const isOnline = useOnlineStatus()

  const projectsQuery = useQuery({
    queryKey: ['software-projects', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('projects').select('*').order('created_at')
      if (error) throw error
      return (data ?? []) as Project[]
    },
  })
  const projects = projectsQuery.data ?? []
  const queryProjectId = searchParams.get('project')
  const selectedProject = projects.find((item) => item.id === (queryProjectId || selectedProjectId)) ?? projects[0] ?? null
  const projectId = selectedProject?.id

  const requestedCreate = searchParams.get('create')
  const showProjectForm = projectFormOpen || requestedCreate === 'project'
  const showTaskForm = taskFormOpen || (requestedCreate === 'task' && Boolean(projectId))

  const progressQuery = useQuery({
    queryKey: ['software-project-progress', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_project_progress').select('*')
      if (error) throw error
      return (data ?? []) as Progress[]
    },
  })
  const tasksQuery = useQuery({
    queryKey: ['software-project-tasks', session?.user.id, projectId],
    enabled: Boolean(supabase && session && projectId),
    queryFn: async () => {
      if (!supabase || !projectId) throw new Error('Choose a project first.')
      const { data, error } = await supabase.from('project_tasks').select('*')
        .eq('project_id', projectId).order('created_at')
      if (error) throw error
      return (data ?? []) as ProjectTask[]
    },
  })
  const dependenciesQuery = useQuery({
    queryKey: ['software-task-dependencies', session?.user.id, projectId],
    enabled: Boolean(supabase && session && projectId),
    queryFn: async () => {
      if (!supabase || !projectId) throw new Error('Choose a project first.')
      const { data, error } = await supabase.from('task_dependencies').select('id,task_id,depends_on_task_id').eq('project_id', projectId)
      if (error) throw error
      return (data ?? []) as TaskDependency[]
    },
  })
  const milestonesQuery = useQuery({
    queryKey: ['software-project-milestones', session?.user.id, projectId],
    enabled: Boolean(supabase && session && projectId),
    queryFn: async () => {
      if (!supabase || !projectId) throw new Error('Choose a project first.')
      const { data, error } = await supabase.from('project_milestones').select('*')
        .eq('project_id', projectId).order('due_date', { ascending: true, nullsFirst: false })
      if (error) throw error
      return (data ?? []) as Milestone[]
    },
  })
  const skillsQuery = useQuery({
    queryKey: ['software-skills', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('skills').select('id,name').order('name')
      if (error) throw error
      return (data ?? []) as Skill[]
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
  const skillLinksQuery = useQuery({
    queryKey: ['project-skills', session?.user.id, projectId],
    enabled: Boolean(supabase && session && projectId),
    queryFn: async () => {
      if (!supabase || !projectId) throw new Error('Choose a project first.')
      const { data, error } = await supabase.from('skill_projects').select('skill_id').eq('project_id', projectId)
      if (error) throw error
      return data ?? []
    },
  })
  const goalLinksQuery = useQuery({
    queryKey: ['project-goals', session?.user.id, projectId],
    enabled: Boolean(supabase && session && projectId),
    queryFn: async () => {
      if (!supabase || !projectId) throw new Error('Choose a project first.')
      const { data, error } = await supabase.from('goal_projects').select('goal_id').eq('project_id', projectId)
      if (error) throw error
      return data ?? []
    },
  })
  const hoursQuery = useQuery({
    queryKey: ['learning-hours', session?.user.id, projectId],
    enabled: Boolean(supabase && session && projectId),
    queryFn: async () => {
      if (!supabase || !projectId) throw new Error('Choose a project first.')
      const { data, error } = await supabase.from('v_learning_hours')
        .select('task_id,duration_minutes').eq('project_id', projectId)
      if (error) throw error
      return data ?? []
    },
  })
  const mediaQuery = useQuery({
    queryKey: ['project-media', session?.user.id, projectId],
    enabled: Boolean(supabase && session && projectId),
    queryFn: async () => {
      if (!supabase || !projectId) throw new Error('Choose a project first.')
      const client = supabase
      const { data, error } = await client.from('project_media').select('*')
        .eq('project_id', projectId).order('created_at', { ascending: false })
      if (error) throw error
      const rows = await Promise.all((data ?? []).map(async (item) => {
        const signed = await client.storage.from('project-media').createSignedUrl(item.object_path, 60)
        if (signed.error) throw signed.error
        return { ...item, signed_url: signed.data.signedUrl } as ProjectMedia
      }))
      return rows
    },
  })

  const tasks = tasksQuery.data ?? []
  const dependencies = dependenciesQuery.data ?? []
  const milestones = milestonesQuery.data ?? []
  const progress = progressQuery.data?.find((item) => item.project_id === projectId)
  const skillIds = (skillLinksQuery.data ?? []).map((item) => item.skill_id)
  const goalIds = (goalLinksQuery.data ?? []).map((item) => item.goal_id)
  const linkedSkills = (skillsQuery.data ?? []).filter((item) => skillIds.includes(item.id))
  const linkedGoals = (goalsQuery.data ?? []).filter((item) => goalIds.includes(item.goal_id))
  const availableSkills = (skillsQuery.data ?? []).filter((item) => !skillIds.includes(item.id))
  const availableGoals = (goalsQuery.data ?? []).filter((item) => !goalIds.includes(item.goal_id))
  const actualByTask = useMemo(() => (hoursQuery.data ?? []).reduce<Record<string, number>>((totals, item) => {
    if (item.task_id) totals[item.task_id] = (totals[item.task_id] ?? 0) + Number(item.duration_minutes) / 60
    return totals
  }, {}), [hoursQuery.data])
  const signedMedia = mediaQuery.data ?? []
  const queryError = projectsQuery.error ?? progressQuery.error ?? tasksQuery.error ?? dependenciesQuery.error ??
    milestonesQuery.error ?? skillsQuery.error ?? goalsQuery.error ?? skillLinksQuery.error ?? goalLinksQuery.error ??
    hoursQuery.error ?? mediaQuery.error

  async function refreshProject() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['software-projects', session?.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['software-project-progress', session?.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['software-project-tasks', session?.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['software-task-dependencies', session?.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['software-project-milestones', session?.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['project-skills', session?.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['project-goals', session?.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['project-media', session?.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['learning-hours', session?.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['learning-records', session?.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['software-overview', session?.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['goal-progress', session?.user.id] }),
    ])
  }

  const saveProject = useMutation({
    mutationFn: async () => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      if (!projectDraft.name.trim()) throw new Error('Enter a project name.')
      if (projectDraft.startDate && projectDraft.endDate && projectDraft.endDate < projectDraft.startDate) {
        throw new Error('End date must be on or after the start date.')
      }
      const payload = {
        user_id: session.user.id,
        name: projectDraft.name.trim(),
        description: projectDraft.description.trim() || null,
        objectives: projectDraft.objectives.trim() || null,
        tech_stack: [...new Set(projectDraft.techStack.split(',').map((item) => item.trim()).filter(Boolean))],
        status: projectDraft.status,
        start_date: projectDraft.startDate || null,
        end_date: projectDraft.endDate || null,
        github_url: projectDraft.githubUrl.trim() || null,
        deployment_url: projectDraft.deploymentUrl.trim() || null,
        challenges: projectDraft.challenges.trim() || null,
        lessons_learned: projectDraft.lessonsLearned.trim() || null,
      }
      if (editingProjectId) {
        const { error } = await supabase.from('projects').update(payload).eq('id', editingProjectId)
        if (error) throw error
        return editingProjectId
      }
      const { data, error } = await supabase.from('projects').insert(payload).select('id').single()
      if (error) throw error
      return data.id as string
    },
    onSuccess: async (id) => {
      setSelectedProjectId(id)
      setSearchParams({ project: id })
      setProjectFormOpen(false)
      setEditingProjectId(null)
      setProjectDraft(blankProject())
      setErrorMessage('')
      setSuccessMessage('Project saved.')
      await refreshProject()
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Project could not be saved.'),
  })

  const saveTask = useMutation({
    mutationFn: async () => {
      if (!supabase || !session || !projectId) throw new Error('Choose a project first.')
      if (!taskDraft.title.trim()) throw new Error('Enter a task title.')
      const estimate = taskDraft.estimatedHours === '' ? null : Number(taskDraft.estimatedHours)
      if (estimate !== null && (!Number.isFinite(estimate) || estimate < 0)) throw new Error('Estimate must be zero or more hours.')
      const { data, error } = await supabase.rpc('rpc_save_project_task', {
        p_task_id: editingTaskId,
        p_project_id: projectId,
        p_title: taskDraft.title,
        p_description: taskDraft.description,
        p_status: taskDraft.status,
        p_priority: taskDraft.priority,
        p_assignee: taskDraft.assignee,
        p_due_date: taskDraft.dueDate || null,
        p_estimated_hours: estimate,
        p_dependency_ids: taskDraft.dependencyIds,
      })
      if (error) throw error
      return data as string
    },
    onSuccess: async () => {
      setTaskFormOpen(false)
      setEditingTaskId(null)
      setTaskDraft(blankTask())
      setErrorMessage('')
      setSuccessMessage('Task saved.')
      await refreshProject()
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Task could not be saved.'),
  })

  const moveTask = useMutation({
    mutationFn: async ({ taskId, status }: { taskId: string; status: string }) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { error } = await supabase.from('project_tasks').update({ status }).eq('id', taskId)
      if (error) throw error
    },
    onSuccess: async () => {
      setErrorMessage('')
      await refreshProject()
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Task status could not be updated.'),
  })

  const removeTask = useMutation({
    mutationFn: async (task: ProjectTask) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { error } = await supabase.from('project_tasks').delete().eq('id', task.id)
      if (error) throw error
    },
    onSuccess: async () => {
      setDeleteTask(null)
      setErrorMessage('')
      await refreshProject()
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Task could not be removed.'),
  })

  const addMilestone = useMutation({
    mutationFn: async () => {
      if (!supabase || !session || !projectId) throw new Error('Choose a project first.')
      if (!milestoneTitle.trim()) throw new Error('Enter a milestone title.')
      const { error } = await supabase.from('project_milestones').insert({
        user_id: session.user.id, project_id: projectId, title: milestoneTitle.trim(),
        description: milestoneDescription.trim() || null, due_date: milestoneDate || null,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setMilestoneTitle('')
      setMilestoneDate('')
      setMilestoneDescription('')
      setErrorMessage('')
      await refreshProject()
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Milestone could not be added.'),
  })

  const updateMilestone = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { error } = await supabase.from('project_milestones').update({ status }).eq('id', id)
      if (error) throw error
    },
    onSuccess: refreshProject,
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Milestone could not be updated.'),
  })

  const addSkillLink = useMutation({
    mutationFn: async () => {
      if (!supabase || !session || !projectId || !skillToLink) throw new Error('Choose a skill.')
      const { error } = await supabase.from('skill_projects').insert({
        user_id: session.user.id, project_id: projectId, skill_id: skillToLink,
      })
      if (error) throw error
    },
    onSuccess: async () => { setSkillToLink(''); await refreshProject() },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Skill link could not be saved.'),
  })
  const removeSkillLink = useMutation({
    mutationFn: async (id: string) => {
      if (!supabase || !projectId) throw new Error('Choose a project first.')
      const { error } = await supabase.from('skill_projects').delete().eq('project_id', projectId).eq('skill_id', id)
      if (error) throw error
    },
    onSuccess: refreshProject,
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Skill link could not be removed.'),
  })
  const addGoalLink = useMutation({
    mutationFn: async () => {
      if (!supabase || !session || !projectId || !goalToLink) throw new Error('Choose a goal.')
      const { error } = await supabase.from('goal_projects').insert({
        user_id: session.user.id, project_id: projectId, goal_id: goalToLink,
      })
      if (error) throw error
    },
    onSuccess: async () => { setGoalToLink(''); await refreshProject() },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Goal link could not be saved.'),
  })
  const removeGoalLink = useMutation({
    mutationFn: async (id: string) => {
      if (!supabase || !projectId) throw new Error('Choose a project first.')
      const { error } = await supabase.from('goal_projects').delete().eq('project_id', projectId).eq('goal_id', id)
      if (error) throw error
    },
    onSuccess: refreshProject,
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Goal link could not be removed.'),
  })

  const uploadMedia = useMutation({
    mutationFn: async (file: File) => {
      if (!supabase || !session || !projectId) throw new Error('Choose a project first.')
      if (!isOnline) throw new Error('Connect to the internet before uploading project media.')
      const allowedTypes = mediaKind === 'screenshot'
        ? ['image/jpeg', 'image/png', 'image/webp']
        : ['application/pdf', 'text/plain', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']
      if (!allowedTypes.includes(file.type)) throw new Error(mediaKind === 'screenshot' ? 'Use a JPG, PNG, or WebP screenshot.' : 'Use a PDF, TXT, or DOCX document.')
      if (file.size < 1 || file.size > 20 * 1024 * 1024) throw new Error('Project files must be 20 MB or smaller.')
      const objectPath = `${session.user.id}/${projectId}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, '_')}`
      const storage = supabase.storage.from('project-media')
      const uploaded = await storage.upload(objectPath, file, { contentType: file.type, upsert: false })
      if (uploaded.error) throw uploaded.error
      const { error } = await supabase.from('project_media').insert({
        user_id: session.user.id, project_id: projectId, media_kind: mediaKind,
        object_path: objectPath, file_name: file.name, content_type: file.type, file_size: file.size,
      })
      if (error) {
        const cleanup = await storage.remove([objectPath])
        if (cleanup.error) throw new Error(`${error.message}; uploaded file cleanup failed: ${cleanup.error.message}`)
        throw error
      }
    },
    onSuccess: async () => {
      setErrorMessage('')
      setSuccessMessage('Project file uploaded privately.')
      await queryClient.invalidateQueries({ queryKey: ['project-media', session?.user.id, projectId] })
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Project file could not be uploaded.'),
  })

  const removeMedia = useMutation({
    mutationFn: async (media: ProjectMedia) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { error: storageError } = await supabase.storage.from('project-media').remove([media.object_path])
      if (storageError) throw storageError
      const { error } = await supabase.from('project_media').delete().eq('id', media.id)
      if (error) throw error
    },
    onSuccess: async () => {
      setErrorMessage('')
      await queryClient.invalidateQueries({ queryKey: ['project-media', session?.user.id, projectId] })
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Project file could not be removed.'),
  })

  function editProject(project: Project) {
    setEditingProjectId(project.id)
    setProjectDraft(projectDraftFrom(project))
    setProjectFormOpen(true)
    setTaskFormOpen(false)
  }

  function editTask(task: ProjectTask) {
    setEditingTaskId(task.id)
    setTaskDraft({
      title: task.title,
      description: task.description ?? '',
      status: task.status,
      priority: task.priority,
      assignee: task.assignee ?? '',
      dueDate: task.due_date ?? '',
      estimatedHours: task.estimated_hours === null ? '' : String(task.estimated_hours),
      dependencyIds: dependencies.filter((item) => item.task_id === task.id).map((item) => item.depends_on_task_id),
    })
    setTaskFormOpen(true)
    setProjectFormOpen(false)
  }

  function submitProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage('')
    setSuccessMessage('')
    saveProject.mutate()
  }

  function submitTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage('')
    setSuccessMessage('')
    saveTask.mutate()
  }

  const pagePending = projectsQuery.isPending || progressQuery.isPending || skillsQuery.isPending || goalsQuery.isPending

  return <div>
    <div className="page-heading">
      <div><p className="eyebrow">Software engineering</p><h1>Project portfolio</h1><p className="page-subtitle">Projects, milestones, task flow, and real progress from your workspace.</p></div>
      <div className="workspace-actions">
        <button className="primary-button" onClick={() => { setSearchParams({}); setEditingProjectId(null); setProjectDraft(blankProject()); setProjectFormOpen((value) => !value); setTaskFormOpen(false) }}>New project</button>
        <button className="secondary-button" disabled={!projectId} onClick={() => { setSearchParams(projectId ? { project: projectId } : {}); setEditingTaskId(null); setTaskDraft(blankTask()); setTaskFormOpen((value) => !value); setProjectFormOpen(false) }}>New task</button>
      </div>
    </div>

    {queryError && <p className="inline-error" role="alert">{queryError.message}</p>}
    {errorMessage && <p className="inline-error" role="alert">{errorMessage}</p>}
    {successMessage && <p className="inline-success" role="status">{successMessage}</p>}
    {pagePending && <section className="panel"><p>Loading your project workspace…</p></section>}

    {!pagePending && <>
      <section className="project-card-grid">
        {projects.map((project) => {
          const itemProgress = progressQuery.data?.find((item) => item.project_id === project.id)
          return <button key={project.id} className={`panel project-card ${projectId === project.id ? 'selected' : ''}`} onClick={() => {
            setSelectedProjectId(project.id)
            setSearchParams({ project: project.id })
            setProjectFormOpen(false)
            setTaskFormOpen(false)
          }}>
            <div className="project-card-heading"><strong>{project.name}</strong><span className={`status-badge ${project.status === 'active' ? '' : 'neutral'}`}>{project.status.replaceAll('_', ' ')}</span></div>
            <p>{project.description || 'Add a description and objectives for this project.'}</p>
            <div className="project-progress-track"><span style={{ width: `${Math.min(100, Number(itemProgress?.progress_pct ?? 0))}%` }} /></div>
            <small>{itemProgress?.progress_pct ?? 0}% · {itemProgress?.completed_tasks ?? 0}/{itemProgress?.total_tasks ?? 0} tasks · {itemProgress?.completed_milestones ?? 0}/{itemProgress?.total_milestones ?? 0} milestones</small>
          </button>
        })}
        <button className="panel project-card project-create-card" onClick={() => { setSearchParams({}); setEditingProjectId(null); setProjectDraft(blankProject()); setProjectFormOpen(true); setTaskFormOpen(false) }}>
          <strong>+ Add a project</strong><span>Create your own workspace project.</span>
        </button>
      </section>

      {showProjectForm && <section className="panel form-panel mobile-sheet-open stage6-form">
        <div className="panel-heading"><h2>{editingProjectId ? 'Edit project' : 'Create project'}</h2><button className="text-button" onClick={() => { setProjectFormOpen(false); setSearchParams(projectId ? { project: projectId } : {}) }}>Close</button></div>
        <form className="form-grid" onSubmit={submitProject}>
          <label>Project name<input required maxLength={160} value={projectDraft.name} onChange={(event) => setProjectDraft({ ...projectDraft, name: event.target.value })} /></label>
          <label>Status<select value={projectDraft.status} onChange={(event) => setProjectDraft({ ...projectDraft, status: event.target.value })}>{projectStatuses.map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}</select></label>
          <label className="span-two">Description<textarea maxLength={4000} value={projectDraft.description} onChange={(event) => setProjectDraft({ ...projectDraft, description: event.target.value })} /></label>
          <label className="span-two">Objectives<textarea maxLength={4000} value={projectDraft.objectives} onChange={(event) => setProjectDraft({ ...projectDraft, objectives: event.target.value })} /></label>
          <label>Technology stack<input placeholder="React, TypeScript, PostgreSQL" value={projectDraft.techStack} onChange={(event) => setProjectDraft({ ...projectDraft, techStack: event.target.value })} /></label>
          <label>Start date<input type="date" value={projectDraft.startDate} onChange={(event) => setProjectDraft({ ...projectDraft, startDate: event.target.value })} /></label>
          <label>End date<input type="date" value={projectDraft.endDate} onChange={(event) => setProjectDraft({ ...projectDraft, endDate: event.target.value })} /></label>
          <label>GitHub URL<input type="url" maxLength={2000} value={projectDraft.githubUrl} onChange={(event) => setProjectDraft({ ...projectDraft, githubUrl: event.target.value })} /></label>
          <label>Deployment URL<input type="url" maxLength={2000} value={projectDraft.deploymentUrl} onChange={(event) => setProjectDraft({ ...projectDraft, deploymentUrl: event.target.value })} /></label>
          <label className="span-two">Challenges<textarea maxLength={4000} value={projectDraft.challenges} onChange={(event) => setProjectDraft({ ...projectDraft, challenges: event.target.value })} /></label>
          <label className="span-two">Lessons learned<textarea maxLength={4000} value={projectDraft.lessonsLearned} onChange={(event) => setProjectDraft({ ...projectDraft, lessonsLearned: event.target.value })} /></label>
          <div className="form-actions"><button type="button" className="secondary-button" onClick={() => { setProjectFormOpen(false); setSearchParams(projectId ? { project: projectId } : {}) }}>Cancel</button><button type="submit" className="primary-button" disabled={saveProject.isPending}>{saveProject.isPending ? 'Saving…' : 'Save project'}</button></div>
        </form>
      </section>}

      {!projects.length ? <EmptyState title="No projects yet" action="Create a project to begin tracking tasks and milestones." /> :
        selectedProject && <section className="panel stage6-panel">
          <div className="panel-heading"><div><p className="eyebrow">Project detail</p><h2>{selectedProject.name}</h2></div><button className="secondary-button compact" onClick={() => editProject(selectedProject)}>Edit project</button></div>
          {selectedProject.description && <p className="project-description">{selectedProject.description}</p>}
          {selectedProject.objectives && <p className="project-description"><strong>Objectives:</strong> {selectedProject.objectives}</p>}
          {!!selectedProject.tech_stack.length && <div className="project-tags">{selectedProject.tech_stack.map((item) => <span key={item}>{item}</span>)}</div>}
          <dl className="project-detail-grid">
            <div><dt>Status</dt><dd>{selectedProject.status.replaceAll('_', ' ')}</dd></div>
            <div><dt>Dates</dt><dd>{selectedProject.start_date || '—'}{selectedProject.end_date ? ` – ${selectedProject.end_date}` : ''}</dd></div>
            <div><dt>Task estimate / actual</dt><dd>{Number(progress?.estimated_hours ?? 0).toFixed(1)}h / {Number(progress?.actual_hours ?? 0).toFixed(1)}h</dd></div>
            <div><dt>Progress</dt><dd>{progress?.progress_pct ?? 0}%</dd></div>
            {selectedProject.github_url && <div><dt>GitHub</dt><dd><a href={selectedProject.github_url} target="_blank" rel="noreferrer">Open repository</a></dd></div>}
            {selectedProject.deployment_url && <div><dt>Deployment</dt><dd><a href={selectedProject.deployment_url} target="_blank" rel="noreferrer">Open deployment</a></dd></div>}
          </dl>
          <AttachmentPanel entityTable="projects" entityId={selectedProject.id} compact />
          {(selectedProject.challenges || selectedProject.lessons_learned) && <div className="project-reflections">
            {selectedProject.challenges && <p><strong>Challenges:</strong> {selectedProject.challenges}</p>}
            {selectedProject.lessons_learned && <p><strong>Lessons:</strong> {selectedProject.lessons_learned}</p>}
          </div>}
        </section>}

      {projectId && selectedProject && <>
        {showTaskForm && <section className="panel form-panel mobile-sheet-open stage6-form">
          <div className="panel-heading"><h2>{editingTaskId ? 'Edit task' : 'Create task'}</h2><button className="text-button" onClick={() => { setTaskFormOpen(false); setSearchParams({ project: projectId }) }}>Close</button></div>
          <form className="form-grid" onSubmit={submitTask}>
            <label>Task title<input required maxLength={200} value={taskDraft.title} onChange={(event) => setTaskDraft({ ...taskDraft, title: event.target.value })} /></label>
            <label>Status<select value={taskDraft.status} onChange={(event) => setTaskDraft({ ...taskDraft, status: event.target.value })}>{taskColumns.map((column) => <option key={column.value} value={column.value}>{column.label}</option>)}</select></label>
            <label className="span-two">Description<textarea maxLength={3000} value={taskDraft.description} onChange={(event) => setTaskDraft({ ...taskDraft, description: event.target.value })} /></label>
            <label>Priority<select value={taskDraft.priority} onChange={(event) => setTaskDraft({ ...taskDraft, priority: event.target.value })}>{priorities.map((priority) => <option key={priority} value={priority}>{priority}</option>)}</select></label>
            <label>Assignee<input maxLength={160} value={taskDraft.assignee} onChange={(event) => setTaskDraft({ ...taskDraft, assignee: event.target.value })} /></label>
            <label>Due date<input type="date" value={taskDraft.dueDate} onChange={(event) => setTaskDraft({ ...taskDraft, dueDate: event.target.value })} /></label>
            <label>Estimate (hours)<input type="number" min="0" step="0.25" value={taskDraft.estimatedHours} onChange={(event) => setTaskDraft({ ...taskDraft, estimatedHours: event.target.value })} /></label>
            <label className="span-two">Depends on (same project)
              <select multiple value={taskDraft.dependencyIds} onChange={(event) => setTaskDraft({
                ...taskDraft,
                dependencyIds: Array.from(event.currentTarget.selectedOptions, (option) => option.value),
              })}>
                {tasks.filter((task) => task.id !== editingTaskId).map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}
              </select>
              <small className="field-hint">Use Ctrl/Cmd to select multiple dependencies. Circular dependencies are rejected by the database.</small>
            </label>
            <div className="form-actions"><button type="button" className="secondary-button" onClick={() => { setTaskFormOpen(false); setSearchParams({ project: projectId }) }}>Cancel</button><button type="submit" className="primary-button" disabled={saveTask.isPending}>{saveTask.isPending ? 'Saving…' : 'Save task'}</button></div>
          </form>
        </section>}

        <section className="panel stage6-panel">
          <div className="panel-heading"><h2>Task board</h2><span className="field-hint">Drag cards between columns or use the status selector.</span></div>
          {tasksQuery.isError && <p className="inline-error" role="alert">{tasksQuery.error.message}</p>}
          <div className="kanban-board">
            {taskColumns.map((column) => <section key={column.value} className="kanban-column"
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => {
                if (draggedTaskId) moveTask.mutate({ taskId: draggedTaskId, status: column.value })
                setDraggedTaskId(null)
              }}>
              <div className="kanban-column-heading"><strong>{column.label}</strong><span>{tasks.filter((task) => task.status === column.value).length}</span></div>
              {tasks.filter((task) => task.status === column.value).map((task) => {
                const blockedBy = dependencies.filter((item) => item.task_id === task.id)
                  .map((item) => tasks.find((candidate) => candidate.id === item.depends_on_task_id)?.title)
                  .filter((title): title is string => Boolean(title))
                return <article className={`task-card ${draggedTaskId === task.id ? 'dragging' : ''}`} key={task.id}
                  draggable onDragStart={() => setDraggedTaskId(task.id)} onDragEnd={() => setDraggedTaskId(null)}>
                  <div className="task-card-heading"><strong>{task.title}</strong><span className={`task-priority priority-${task.priority}`}>{task.priority}</span></div>
                  {task.description && <p>{task.description}</p>}
                  <div className="task-card-meta">
                    {task.assignee && <span>Assignee: {task.assignee}</span>}
                    {task.due_date && <span>Due: {task.due_date}</span>}
                    <span>Estimate: {task.estimated_hours ?? '—'}h</span>
                    <span>Actual: {(actualByTask[task.id] ?? 0).toFixed(1)}h</span>
                    {blockedBy.length > 0 && <span>Depends on: {blockedBy.join(', ')}</span>}
                  </div>
                  <div className="task-card-actions">
                    <select aria-label={`Move ${task.title}`} value={task.status} onChange={(event) => moveTask.mutate({ taskId: task.id, status: event.target.value })}>
                      {taskColumns.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                    <button className="text-button" onClick={() => editTask(task)}>Edit</button>
                    <button className="danger-link" onClick={() => setDeleteTask(task)}>Remove</button>
                  </div>
                </article>
              })}
              {tasks.every((task) => task.status !== column.value) && <p className="kanban-empty">No tasks</p>}
            </section>)}
          </div>
          {!tasks.length && <EmptyState title="No tasks in this project" action="Create a task to start the board." />}
        </section>

        <section className="stage6-two-column">
          <section className="panel">
            <div className="panel-heading"><h2>Milestones</h2><span>{progress?.completed_milestones ?? 0}/{progress?.total_milestones ?? 0}</span></div>
            <form className="milestone-form" onSubmit={(event) => { event.preventDefault(); addMilestone.mutate() }}>
              <label>Milestone<input required maxLength={200} value={milestoneTitle} onChange={(event) => setMilestoneTitle(event.target.value)} /></label>
              <label>Due date<input type="date" value={milestoneDate} onChange={(event) => setMilestoneDate(event.target.value)} /></label>
              <label>Description<input maxLength={1000} value={milestoneDescription} onChange={(event) => setMilestoneDescription(event.target.value)} /></label>
              <button className="secondary-button" type="submit" disabled={addMilestone.isPending}>{addMilestone.isPending ? 'Adding…' : 'Add milestone'}</button>
            </form>
            {!milestones.length ? <EmptyState title="No milestones yet" /> : <div className="record-list">
              {milestones.map((milestone) => <article className="record-card" key={milestone.id}>
                <div className="record-card-main"><strong>{milestone.title}</strong><div className="record-meta"><span>{milestone.due_date ?? 'No due date'}</span><span>{milestone.status}</span></div>{milestone.description && <p>{milestone.description}</p>}</div>
                <button className="secondary-button compact" onClick={() => updateMilestone.mutate({ id: milestone.id, status: milestone.status === 'completed' ? 'planned' : 'completed' })}>{milestone.status === 'completed' ? 'Reopen' : 'Complete'}</button>
              </article>)}
            </div>}
          </section>

          <section className="panel">
            <div className="panel-heading"><h2>Related skills</h2></div>
            <div className="project-link-add">
              <select aria-label="Skill to link" value={skillToLink} onChange={(event) => setSkillToLink(event.target.value)}><option value="">Choose a skill</option>{availableSkills.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
              <button className="secondary-button compact" onClick={() => addSkillLink.mutate()} disabled={!skillToLink || addSkillLink.isPending}>Link skill</button>
            </div>
            {linkedSkills.length ? <div className="project-tags">{linkedSkills.map((item) => <span key={item.id}>{item.name}<button aria-label={`Unlink ${item.name}`} onClick={() => removeSkillLink.mutate(item.id)}>×</button></span>)}</div> : <EmptyState title="No skills linked" />}
          </section>

          <section className="panel">
            <div className="panel-heading"><h2>Related goals</h2><span className="field-hint">Linked task completion and session time contribute to goal progress.</span></div>
            <div className="project-link-add">
              <select aria-label="Goal to link" value={goalToLink} onChange={(event) => setGoalToLink(event.target.value)}><option value="">Choose a goal</option>{availableGoals.map((item) => <option key={item.goal_id} value={item.goal_id}>{item.title}</option>)}</select>
              <button className="secondary-button compact" onClick={() => addGoalLink.mutate()} disabled={!goalToLink || addGoalLink.isPending}>Link goal</button>
            </div>
            {linkedGoals.length ? <div className="project-tags">{linkedGoals.map((item) => <span key={item.goal_id}>{item.title}<button aria-label={`Unlink ${item.title}`} onClick={() => removeGoalLink.mutate(item.goal_id)}>×</button></span>)}</div> : <EmptyState title="No goals linked" />}
          </section>

          <section className="panel">
            <div className="panel-heading"><h2>Private screenshots and documents</h2><span className="field-hint">Owner-only access · up to 20 MB per file</span></div>
            <div className="project-media-actions">
              <select aria-label="Project file type" value={mediaKind} onChange={(event) => setMediaKind(event.target.value as 'screenshot' | 'document')}><option value="screenshot">Screenshot</option><option value="document">Document</option></select>
              <FileUploader accept={mediaKind === 'screenshot' ? 'image/*' : '.pdf,.docx,.txt'} disabled={!isOnline || uploadMedia.isPending} onSelect={(file) => uploadMedia.mutate(file)} />
            </div>
            {!isOnline && <p className="field-hint">Connect to the internet before uploading project media.</p>}
            {mediaQuery.isError && <p className="inline-error" role="alert">{mediaQuery.error.message}</p>}
            {!signedMedia.length ? <EmptyState title="No project files uploaded" /> : <div className="project-media-grid">
              {signedMedia.map((media) => <article className="project-media-card" key={media.id}>
                {media.media_kind === 'screenshot' ? <a href={media.signed_url} target="_blank" rel="noreferrer"><img src={media.signed_url} alt={media.file_name} loading="lazy" /></a> : <a className="project-document-link" href={media.signed_url} target="_blank" rel="noreferrer">{media.file_name}</a>}
                <div><small>{media.file_name}</small><button className="danger-link" onClick={() => removeMedia.mutate(media)}>Remove</button></div>
              </article>)}
            </div>}
          </section>
        </section>
      </>}
    </>}

    <ConfirmDialog
      open={Boolean(deleteTask)}
      title="Remove this task?"
      description="Its dependencies and any learning sessions linked to it will also be removed."
      confirmLabel="Remove task"
      busy={removeTask.isPending}
      onCancel={() => setDeleteTask(null)}
      onConfirm={() => { if (deleteTask) removeTask.mutate(deleteTask) }}
    />
  </div>
}
