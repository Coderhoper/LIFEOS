import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../integrations/supabase/client'
import { useAuth } from '../auth/AuthContext'
import { EmptyState } from '../components/EmptyState'
import { StatCard } from '../components/StatCard'
import { ArrowUpRight, BriefcaseBusiness, ChartNoAxesCombined, CircleDollarSign, Wallet } from 'lucide-react'
import { nairobiDate } from '../features/activities/recurrence'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

type Widget = { id: string; visible: boolean }
type ProfileSummary = { full_legal_name: string; headline: string | null }
type NetWorthSummary = { currency: string; total_assets: number; total_liabilities: number; net_worth: number }
type IncomeSummary = { month: string; earned_base: number; received_base: number }
type PortfolioSummary = { currency: string; market_value: number; contributions_usd: number; total_return: number; total_holdings: number; valued_holdings: number }

type TrendRow = { month: string; currency: string; amount: number }
function currencyTrend(rows: TrendRow[]) {
  const currencies = [...new Set(rows.map((row) => row.currency).filter(Boolean))].sort()
  const grouped = new Map<string, Record<string, string | number>>()
  for (const row of rows) {
    const month = String(row.month).slice(0, 7)
    if (!month) continue
    const point = grouped.get(month) ?? { month }
    point[row.currency] = Number(point[row.currency] ?? 0) + Number(row.amount ?? 0)
    grouped.set(month, point)
  }
  return { currencies, points: [...grouped.values()].sort((a, b) => String(a.month).localeCompare(String(b.month))) }
}
const trendColors = ['#34d399', '#d6b86a', '#7dd3fc', '#a78bfa', '#fb923c']
const defaultWidgets: Widget[] = [
  { id: 'personal', visible: true }, { id: 'goals', visible: true }, { id: 'productivity', visible: true }, { id: 'deadlines', visible: true },
  { id: 'finance', visible: true }, { id: 'portfolio', visible: true }, { id: 'trading', visible: true }, { id: 'software', visible: true },
]
const widgetTitles: Record<string, string> = {
  personal: 'Personal overview', goals: 'Goals overview', productivity: 'Productivity overview', deadlines: 'Upcoming deadlines',
  finance: 'Financial overview', portfolio: 'Portfolio', trading: 'Forex trading', software: 'Software engineering',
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
      return (data?.layout as Widget[] | null | undefined) ?? null
    },
  })
  const goals = useQuery({
    queryKey: ['dashboard-goals', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_goal_progress').select('goal_id,title,status,progress_pct,is_overdue,is_at_risk')
      if (error) throw error
      return data ?? []
    },
  })
  const deadlines = useQuery({
    queryKey: ['dashboard-deadlines', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_calendar').select('event_id,title,starts_at,source')
        .in('source', ['goal_deadline', 'goal_milestone']).gte('starts_at', new Date().toISOString())
        .order('starts_at').limit(5)
      if (error) throw error
      return data ?? []
    },
  })
  const productivity = useQuery({
    queryKey: ['dashboard-productivity', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const from = new Date()
      from.setDate(from.getDate() - 6)
      const { data, error } = await supabase.from('v_activity_time').select('duration_minutes,completed_count').gte('activity_date', from.toISOString().slice(0, 10))
      if (error) throw error
      return (data ?? []).reduce((total, row) => ({
        minutes: total.minutes + row.duration_minutes,
        completed: total.completed + row.completed_count,
      }), { minutes: 0, completed: 0 })
    },
  })
  const netWorth = useQuery({
    queryKey: ['dashboard-net-worth', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_net_worth_current').select('currency,total_assets,total_liabilities,net_worth').single()
      if (error) throw error
      return data as NetWorthSummary
    },
  })
  const income = useQuery({
    queryKey: ['dashboard-income-monthly', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const month = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi' }).format(new Date()).slice(0, 7)
      const { data, error } = await supabase.from('v_income_monthly').select('month,earned_base,received_base')
        .gte('month', `${month}-01`).order('month').limit(1)
      if (error) throw error
      return (data?.[0] ?? null) as IncomeSummary | null
    },
  })
  const trading = useQuery({
    queryKey: ['dashboard-forex', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_forex_trade_stats')
        .select('currency,total_trades,win_rate_pct,net_pl,profit_factor').maybeSingle()
      if (error) throw error
      return data
    },
  })
  const portfolio = useQuery({
    queryKey: ['dashboard-portfolio', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_portfolio_summary').select('*').single()
      if (error) throw error
      return data as PortfolioSummary
    },
  })
  const contributions = useQuery({
    queryKey: ['dashboard-contribution', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_contribution_progress')
        .select('actual_usd,target_usd,remaining_usd,progress_pct').maybeSingle()
      if (error) throw error
      return data
    },
  })

  const chartRangeStart = (() => {
    const start = new Date()
    start.setUTCMonth(start.getUTCMonth() - 5, 1)
    return start.toISOString().slice(0, 10)
  })()
  const incomeTrend = useQuery({
    queryKey: ['dashboard-income-trend', session?.user.id, chartRangeStart],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_ai_income_monthly')
        .select('month,amount,currency').gte('month', chartRangeStart).order('month')
      if (error) throw error
      return (data ?? []).map((row) => ({ month: String(row.month), currency: String(row.currency), amount: Number(row.amount ?? 0) }))
    },
  })
  const forexTrend = useQuery({
    queryKey: ['dashboard-forex-trend', session?.user.id, chartRangeStart],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_ai_forex_monthly')
        .select('month,net_pl,currency').gte('month', chartRangeStart).order('month')
      if (error) throw error
      return (data ?? []).map((row) => ({ month: String(row.month), currency: String(row.currency), amount: Number(row.net_pl ?? 0) }))
    },
  })
  const contributionTrend = useQuery({
    queryKey: ['dashboard-contribution-trend', session?.user.id, chartRangeStart],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_ai_contributions')
        .select('month,amount_usd').gte('month', chartRangeStart).order('month')
      if (error) throw error
      return (data ?? []).map((row) => ({ month: String(row.month).slice(0, 7), amount: Number(row.amount_usd ?? 0) }))
    },
  })
  const softwareOverview = useQuery({
    queryKey: ['software-overview', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const start = new Date()
      start.setDate(start.getDate() - 6)
      const [projects, sessions, skills] = await Promise.all([
        supabase.from('v_project_progress').select('status,tasks_in_progress'),
        supabase.from('v_learning_hours').select('duration_minutes').gte('session_date', nairobiDate(start)),
        supabase.from('skills').select('id,proficiency'),
      ])
      if (projects.error) throw projects.error
      if (sessions.error) throw sessions.error
      if (skills.error) throw skills.error
      return {
        activeProjects: (projects.data ?? []).filter((item) => item.status === 'active').length,
        completedProjects: (projects.data ?? []).filter((item) => item.status === 'completed').length,
        tasksInProgress: (projects.data ?? []).reduce((total, item) => total + Number(item.tasks_in_progress), 0),
        learningHours: (sessions.data ?? []).reduce((total, item) => total + Number(item.duration_minutes), 0) / 60,
        skillsTracked: (skills.data ?? []).filter((item) => item.proficiency !== null).length,
      }
    },
  })

  const savedWidgets = layout.data?.length
    ? [...layout.data, ...defaultWidgets.filter((item) => !layout.data?.some((saved) => saved.id === item.id))]
    : defaultWidgets
  const widgets = customWidgets ?? savedWidgets
  const hasFinancialData = [
    income.data?.earned_base,
    income.data?.received_base,
    netWorth.data?.total_assets,
    netWorth.data?.total_liabilities,
    portfolio.data?.market_value,
    portfolio.data?.total_return,
    contributions.data?.actual_usd,
  ].some((value) => Number(value ?? 0) !== 0) || Number(portfolio.data?.total_holdings ?? 0) > 0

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

  const currency = netWorth.data?.currency ?? 'KES'
  const money = (value: number, code = currency) => new Intl.NumberFormat('en-KE', {
    style: 'currency', currency: code, maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0)
  const today = new Intl.DateTimeFormat('en-KE', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Nairobi',
  }).format(new Date())
  const firstName = displayName === 'Your profile' ? 'there' : displayName.trim().split(/\s+/)[0]

  return <div className="overview-page">
    <section className="overview-hero">
      <div className="overview-hero-copy">
        <p className="eyebrow">Your personal command centre · {today}</p>
        <h1>Good to see you, {firstName}.</h1>
        <p>One clear view of your finances, ambitions and progress. Make today count.</p>
      </div>
      <div className="overview-hero-actions">
        <Link to="/goals" className="primary-button overview-action"><ArrowUpRight size={16}/> Review goals</Link>
        <button className="secondary-button overview-action" onClick={() => setManageWidgets((value) => !value)}>{manageWidgets ? 'Finish editing' : 'Customise view'}</button>
      </div>
      <div className="overview-hero-orbit" aria-hidden="true"><span/><span/><span/></div>
    </section>
    <section className="overview-metrics" aria-label="Key financial metrics">
      <StatCard label="Net worth" value={netWorth.data ? money(Number(netWorth.data.net_worth)) : '—'} note={netWorth.data ? 'Assets less liabilities' : 'Add assets and liabilities'} icon={<Wallet size={16}/>}/>
      <StatCard label="Income this month" value={income.data ? money(Number(income.data.received_base ?? income.data.earned_base)) : '—'} note="Received / earned income" icon={<CircleDollarSign size={16}/>}/>
      <StatCard label="Investment portfolio" value={portfolio.data ? money(Number(portfolio.data.market_value), portfolio.data.currency) : '—'} note={portfolio.data ? `${portfolio.data.total_holdings} tracked holdings` : 'Add your first holding'} icon={<ChartNoAxesCombined size={16}/>}/>
      <StatCard label="Forex realised P/L" value={trading.data ? money(Number(trading.data.net_pl), trading.data.currency) : '—'} note={trading.data ? `${trading.data.total_trades} closed trades` : 'Log a closed trade'} icon={<BriefcaseBusiness size={16}/>}/>
    </section>
    {profile.isError && <p className="inline-error" role="alert">{profile.error.message}</p>}
    {layout.isError && <p className="inline-error" role="alert">{layout.error.message}</p>}
    {(goals.isError || deadlines.isError || productivity.isError || netWorth.isError || income.isError || trading.isError || portfolio.isError || contributions.isError || softwareOverview.isError) && <p className="inline-error" role="alert">{goals.error?.message ?? deadlines.error?.message ?? productivity.error?.message ?? netWorth.error?.message ?? income.error?.message ?? trading.error?.message ?? portfolio.error?.message ?? contributions.error?.message ?? softwareOverview.error?.message}</p>}
    {saveError && <p className="inline-error" role="alert">{saveError}</p>}
    {manageWidgets && <section className="panel widget-manager"><div className="panel-heading"><h2>Dashboard widgets</h2><span className="field-hint">Drag cards to reorder</span></div>
      {widgets.map((widget) => <label key={widget.id} className="widget-option"><input type="checkbox" checked={widget.visible} onChange={() => toggleWidget(widget.id)}/>{widgetTitles[widget.id]}</label>)}
      {saveLayout.isPending && <small className="field-hint">Saving layout…</small>}
    </section>}

    <section className="overview-analytics" aria-label="Financial performance charts">
      <div className="overview-section-heading"><div><p className="eyebrow">Your numbers, visualised</p><h2>Financial performance</h2></div><Link to="/analytics" className="text-link">Open Analytics Centre</Link></div>
      <div className="overview-chart-grid">
        <section className="panel chart-card overview-chart-card">
          <div className="panel-heading"><div><h2>Income trend</h2><p className="field-hint">Monthly recorded income · grouped by currency</p></div></div>
          {incomeTrend.isError ? <p className="inline-error">{incomeTrend.error.message}</p> :
            incomeTrend.isPending ? <p className="field-hint">Loading income trend…</p> :
            !incomeTrend.data?.length ? <EmptyState title="No income trend yet" action="Record income to populate this chart." /> :
            <div className="overview-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={currencyTrend(incomeTrend.data).points} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
              <defs>{currencyTrend(incomeTrend.data).currencies.map((currency, index) => <linearGradient key={currency} id={`income-${index}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={trendColors[index % trendColors.length]} stopOpacity={.28}/><stop offset="95%" stopColor={trendColors[index % trendColors.length]} stopOpacity={0}/></linearGradient>)}</defs>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 5"/><XAxis dataKey="month" tickLine={false} axisLine={false}/><YAxis tickLine={false} axisLine={false}/><Tooltip cursor={{ fill: "var(--green-soft)" }} contentStyle={{ background: "var(--surface-raised)", border: "1px solid var(--border-strong)", borderRadius: 10 }}/>
              {currencyTrend(incomeTrend.data).currencies.map((currency,index)=><Area key={currency} type="monotone" dataKey={currency} name={currency} stroke={trendColors[index % trendColors.length]} fill={`url(#income-${index})`} strokeWidth={2.5} activeDot={{ r: 4 }}/>)}
            </AreaChart></ResponsiveContainer></div>}
        </section>
        <section className="panel chart-card overview-chart-card">
          <div className="panel-heading"><div><h2>Forex performance</h2><p className="field-hint">Monthly realised P/L · grouped by currency</p></div></div>
          {forexTrend.isError ? <p className="inline-error">{forexTrend.error.message}</p> :
            forexTrend.isPending ? <p className="field-hint">Loading Forex performance…</p> :
            !forexTrend.data?.length ? <EmptyState title="No Forex performance yet" action="Log closed trades to populate this chart." /> :
            <div className="overview-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={currencyTrend(forexTrend.data).points} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 5"/><XAxis dataKey="month" tickLine={false} axisLine={false}/><YAxis tickLine={false} axisLine={false}/><Tooltip cursor={{ fill: "var(--green-soft)" }} contentStyle={{ background: "var(--surface-raised)", border: "1px solid var(--border-strong)", borderRadius: 10 }}/>
              {currencyTrend(forexTrend.data).currencies.map((currency,index)=><Line key={currency} type="monotone" dataKey={currency} name={currency} stroke={trendColors[index % trendColors.length]} strokeWidth={2.5} dot={false} activeDot={{ r: 4 }}/>)}
            </LineChart></ResponsiveContainer></div>}
        </section>
        <section className="panel chart-card overview-chart-card overview-chart-wide">
          <div className="panel-heading"><div><h2>Investment contributions</h2><p className="field-hint">Confirmed contributions by month · USD</p></div></div>
          {contributionTrend.isError ? <p className="inline-error">{contributionTrend.error.message}</p> :
            contributionTrend.isPending ? <p className="field-hint">Loading contribution history…</p> :
            !contributionTrend.data?.length ? <EmptyState title="No contributions recorded yet" action="Record a confirmed investment contribution to begin tracking." /> :
            <div className="overview-chart overview-chart-contributions"><ResponsiveContainer width="100%" height="100%"><BarChart data={contributionTrend.data} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 5"/><XAxis dataKey="month" tickLine={false} axisLine={false}/><YAxis tickLine={false} axisLine={false}/><Tooltip cursor={{ fill: "var(--green-soft)" }} contentStyle={{ background: "var(--surface-raised)", border: "1px solid var(--border-strong)", borderRadius: 10 }} formatter={(value) => [`${Number(value).toLocaleString(undefined,{maximumFractionDigits:2})}`, "Contributions"]}/>
              <Bar dataKey="amount" name="Contributions" fill="var(--chart-green)" radius={[6,6,0,0]} maxBarSize={46}/>
            </BarChart></ResponsiveContainer></div>}
        </section>
      </div>
    </section>
    <div className="overview-section-heading"><div><p className="eyebrow">Your workspace</p><h2>Life at a glance</h2></div><span>Drag widgets to arrange your view</span></div>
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
            widget.id === 'goals' ? <div className="dashboard-widget-content">
              <div className="dashboard-inline-stats"><span><strong>{goals.data?.filter((goal) => goal.status === 'active').length ?? 0}</strong> active</span><span><strong>{goals.data?.filter((goal) => goal.is_overdue).length ?? 0}</strong> overdue</span><span><strong>{goals.data?.filter((goal) => goal.is_at_risk).length ?? 0}</strong> at risk</span></div>
              {goals.data?.slice(0, 3).map((goal) => <Link className="dashboard-goal-row" to="/goals" key={goal.goal_id}><span>{goal.title}</span><strong>{goal.progress_pct === null ? 'Waiting for data' : `${Math.round(goal.progress_pct)}%`}</strong></Link>)}
              <Link className="text-link" to="/goals">Open goals</Link>
            </div> :
            widget.id === 'deadlines' ? deadlines.data?.length
              ? <div className="dashboard-deadlines">{deadlines.data.map((event) => <Link className="dashboard-goal-row" to="/calendar" key={`${event.source}:${event.event_id}`}><span>{event.title}</span><small>{new Date(event.starts_at).toLocaleDateString()}</small></Link>)}</div>
              : <EmptyState title="No upcoming goal milestones or deadlines" action="Create a goal milestone in Goals" /> :
            widget.id === 'productivity' ? <div className="dashboard-widget-content">
              <div className="dashboard-inline-stats"><span><strong>{productivity.data?.completed ?? 0}</strong> completed activities · 7 days</span><span><strong>{Math.round((productivity.data?.minutes ?? 0) / 60 * 10) / 10}h</strong> logged time</span></div>
              <Link className="text-link" to="/activities">Open activity planner</Link>
            </div> :
            widget.id === 'finance' ? hasFinancialData ? <div className="dashboard-widget-content">
              <div className="dashboard-inline-stats">
                <span><strong>{new Intl.NumberFormat('en-KE', { style: 'currency', currency: netWorth.data?.currency ?? 'KES', maximumFractionDigits: 2 }).format(Number(income.data?.earned_base ?? 0))}</strong> earned this month</span>
                <span><strong>{new Intl.NumberFormat('en-KE', { style: 'currency', currency: netWorth.data?.currency ?? 'KES', maximumFractionDigits: 2 }).format(Number(netWorth.data?.net_worth ?? 0))}</strong> net worth</span>
                <span><strong>{new Intl.NumberFormat('en-KE', { style: 'currency', currency: netWorth.data?.currency ?? 'KES', maximumFractionDigits: 2 }).format(Number(netWorth.data?.total_liabilities ?? 0))}</strong> liabilities</span>
                <span><strong>{new Intl.NumberFormat('en-KE', { style: 'currency', currency: portfolio.data?.currency ?? netWorth.data?.currency ?? 'KES', maximumFractionDigits: 2 }).format(Number(portfolio.data?.market_value ?? 0))}</strong> portfolio market value</span>
                {contributions.data?.target_usd === null || contributions.data?.target_usd === undefined
                  ? <span><strong>No target set</strong> contribution target</span>
                  : <span><strong>{new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(Number(contributions.data.actual_usd))} / {new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(Number(contributions.data.target_usd))}</strong> contribution target · {Number(contributions.data.progress_pct).toFixed(1)}%</span>}
              </div><div className="dashboard-actions"><Link className="text-link" to="/income">Open income</Link><Link className="text-link" to="/net-worth">Open net worth</Link></div>
              <Link className="text-link" to="/investments">Open Investments</Link>
            </div> : <EmptyState title="No financial data yet" action="Record income, contributions, or valuations to populate this overview." />
            : widget.id === 'portfolio' ? portfolio.data?.total_holdings
              ? <div className="dashboard-widget-content">
                <div className="dashboard-inline-stats">
                  <span><strong>{new Intl.NumberFormat(undefined, { style: 'currency', currency: portfolio.data.currency, maximumFractionDigits: 2 }).format(Number(portfolio.data.market_value))}</strong> current market value</span>
                  <span><strong>{portfolio.data.valued_holdings} / {portfolio.data.total_holdings}</strong> holdings valued</span>
                  <span><strong>{new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(Number(portfolio.data.contributions_usd))}</strong> verified contributions</span>
                  <span><strong>{new Intl.NumberFormat(undefined, { style: 'currency', currency: portfolio.data.currency, maximumFractionDigits: 2 }).format(Number(portfolio.data.total_return))}</strong> total return</span>
                </div>
                <Link className="text-link" to="/investments">Open Investments</Link>
              </div> : <EmptyState title="No investment data yet" action="Add an investment account or record a contribution." />
            : widget.id === 'trading' ? trading.data?.total_trades
              ? <div className="dashboard-widget-content">
                <div className="dashboard-inline-stats">
                  <span><strong>{trading.data.total_trades}</strong> closed trades</span>
                  <span><strong>{Number(trading.data.win_rate_pct).toFixed(1)}%</strong> win rate</span>
                  <span><strong>{new Intl.NumberFormat('en-KE', { style: 'currency', currency: trading.data.currency, maximumFractionDigits: 2 }).format(Number(trading.data.net_pl))}</strong> realised P/L</span>
                </div><Link className="text-link" to="/forex">Open Forex Trading</Link>
              </div> : <EmptyState title="No closed trades yet" action="Record a trade to connect Forex analytics." />
              : widget.id === 'software' ? <div className="dashboard-widget-content">
                <div className="dashboard-inline-stats">
                  <span><strong>{softwareOverview.data?.activeProjects ?? 0}</strong> active · {softwareOverview.data?.completedProjects ?? 0} completed projects</span>
                  <span><strong>{softwareOverview.data?.tasksInProgress ?? 0}</strong> tasks in progress</span>
                  <span><strong>{((softwareOverview.data?.learningHours ?? 0) * 10 / 10).toFixed(1)}h</strong> learning time · 7 days</span>
                  <span><strong>{softwareOverview.data?.skillsTracked ?? 0}</strong> skills with assessed proficiency</span>
                </div>
                <div className="dashboard-actions"><Link className="text-link" to="/projects">Open projects</Link><Link className="text-link" to="/software">Open learning roadmap</Link></div>
              </div> : <EmptyState title="No investment data yet" />}
        </div>
      ))}
    </section>
  </div>
}
