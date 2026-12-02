import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../integrations/supabase/client'
import { useAuth } from '../auth/AuthContext'
import { EmptyState } from '../components/EmptyState'

type Widget = { id: string; visible: boolean }
type ProfileSummary = { full_legal_name: string; headline: string | null }
const defaultWidgets: Widget[] = [
  { id: 'personal', visible: true }, { id: 'goals', visible: true }, { id: 'deadlines', visible: true },
  { id: 'finance', visible: true }, { id: 'portfolio', visible: true }, { id: 'trading', visible: true },
]
const widgetTitles: Record<string, string> = {
  personal: 'Personal overview', goals: 'Goals overview', deadlines: 'Upcoming deadlines',
  finance: 'Financial overview', portfolio: 'Portfolio', trading: 'Forex trading',
}

export function OverviewPage() {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const [customWidgets, setCustomWidgets] = useState<Widget[] | null>(null)
  const [manageWidgets, setManageWidgets] = useState(false)
  const [dragged, setDragged] = useState<string | null>(null)
  const [saveError, setSaveError] = useState('')
  const profile = useQuery({
    queryKey: ['dashboard-profile', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('profiles').select('full_legal_name,headline').single()
      if (error) throw error
      return data as ProfileSummary
    },
  })
  const layout = useQuery({
    queryKey: ['dashboard-layout', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('dashboard_layouts').select('layout').maybeSingle()
      if (error) throw error
      return data?.layout as Widget[] | null
    },
  })

  const savedWidgets = layout.data?.length
    ? [...layout.data, ...defaultWidgets.filter((item) => !layout.data?.some((saved) => saved.id === item.id))]
    : defaultWidgets
  const widgets = customWidgets ?? savedWidgets

  const saveLayout = useMutation({
    mutationFn: async (next: Widget[]) => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      const { error } = await supabase.from('dashboard_layouts').upsert({ user_id: session.user.id, layout: next }, { onConflict: 'user_id' })
      if (error) throw error
    },
    onSuccess: async () => {
      setSaveError('')
      await queryClient.invalidateQueries({ queryKey: ['dashboard-layout', session?.user.id] })
    },
    onError: (error) => setSaveError(error instanceof Error ? error.message : 'Dashboard layout could not be saved.'),
  })

  function persist(next: Widget[]) {
    setCustomWidgets(next)
    saveLayout.mutate(next)
  }

  function moveWidget(targetId: string) {
    if (!dragged || dragged === targetId) return
    const next = [...widgets]
    const from = next.findIndex((widget) => widget.id === dragged)
    const to = next.findIndex((widget) => widget.id === targetId)
    if (from < 0 || to < 0) return
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item)
    persist(next)
    setDragged(null)
  }

  function toggleWidget(id: string) {
    persist(widgets.map((widget) => widget.id === id ? { ...widget, visible: !widget.visible } : widget))
  }

  const displayName = profile.data?.full_legal_name || 'Your profile'
  const initials = displayName === 'Your profile' ? '—' : displayName.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
  const headline = profile.data?.headline || 'Add a headline in My Profile'

  return <div>
    <div className="page-heading"><div><p className="eyebrow">Command centre</p><h1>Overview</h1></div>
      <button className="secondary-button" onClick={() => setManageWidgets((value) => !value)}>{manageWidgets ? 'Done' : 'Manage widgets'}</button>
    </div>
    {profile.isError && <p className="inline-error" role="alert">{profile.error.message}</p>}
    {layout.isError && <p className="inline-error" role="alert">{layout.error.message}</p>}
    {saveError && <p className="inline-error" role="alert">{saveError}</p>}
    {manageWidgets && <section className="panel widget-manager"><div className="panel-heading"><h2>Dashboard widgets</h2><span className="field-hint">Drag cards to reorder</span></div>
      {widgets.map((widget) => <label key={widget.id} className="widget-option"><input type="checkbox" checked={widget.visible} onChange={() => toggleWidget(widget.id)}/>{widgetTitles[widget.id]}</label>)}
      {saveLayout.isPending && <small className="field-hint">Saving layout…</small>}
    </section>}
    <section className="dashboard-grid">
      {widgets.filter((widget) => widget.visible).map((widget) => (
        <div
          key={widget.id}
          className={`panel dashboard-widget ${widget.id === 'personal' ? 'wide' : ''} ${dragged === widget.id ? 'dragging' : ''}`}
          draggable={manageWidgets}
          onDragStart={() => setDragged(widget.id)}
          onDragOver={(event) => { if (manageWidgets) event.preventDefault() }}
          onDrop={() => moveWidget(widget.id)}
          onDragEnd={() => setDragged(null)}
        >
          <div className="panel-heading"><h2>{widgetTitles[widget.id]}</h2>{widget.id === 'personal' && <span className="status-badge">From your profile</span>}</div>
          {widget.id === 'personal' ? <div className="profile-summary"><div className="avatar large">{initials}</div><div><strong>{displayName}</strong><p>{headline}</p><Link to="/profile" className="text-link">View profile</Link></div></div> :
            <EmptyState title={widget.id === 'goals' ? 'Goals arrive in Stage 2' : widget.id === 'deadlines' ? 'No deadline data yet' : widget.id === 'finance' ? 'No financial records yet' : widget.id === 'portfolio' ? 'No investment data yet' : 'No trades yet'} action={widget.id === 'finance' ? 'Income module arrives in Stage 3' : undefined}/>}
        </div>
      ))}
    </section>
  </div>
}
