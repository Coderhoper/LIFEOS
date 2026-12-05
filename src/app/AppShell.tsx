import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Activity, BarChart3, Bot, BriefcaseBusiness, CalendarDays, ChevronLeft, CircleDollarSign, FileText, FolderKanban, Gauge, Goal, GraduationCap, LayoutDashboard, LogOut, MoreHorizontal, Settings, Eye, EyeOff, Target, TrendingUp, UserRound, WalletCards, Receipt, X } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { useApplicationSettings } from '../hooks/useApplicationSettings'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { supabase } from '../integrations/supabase/client'
import { GlobalSearch } from '../components/GlobalSearch'
import { NotificationMenu } from '../components/NotificationMenu'
import { QuickAddMenu } from '../components/QuickAddMenu'
import { OfflineBanner } from '../components/OfflineBanner'
import { SessionLock } from '../components/SessionLock'
import { ThemeToggle } from '../components/ThemeToggle'
import { usePwaInstall } from '../pwa/PwaInstallContext'

const items = [
  ['Overview','/overview',LayoutDashboard], ['My Profile','/profile',UserRound], ['Goals','/goals',Goal],
  ['Income','/income',CircleDollarSign], ['Budget & Expenses','/budgeting',Receipt], ['Forex Trading','/forex',TrendingUp],
  ['Investments','/investments',WalletCards], ['Software Engineering','/software',GraduationCap],
  ['Projects','/projects',FolderKanban], ['Activities','/activities',Activity],
  ['Habits','/habits',Target], ['Calendar','/calendar',CalendarDays], ['Net Worth','/net-worth',BarChart3],
  ['Forecasting','/forecasting',Gauge], ['Analytics','/analytics',BarChart3],
  ['AI Analyst','/ai-analyst',Bot], ['Document Vault','/documents',FileText],
  ['Reports','/reports',BriefcaseBusiness], ['Settings','/settings',Settings],
] as const

const navGroups = [
  { label: 'Personal & Life', description: 'Your profile and daily direction', paths: ['/profile', '/goals', '/activities', '/habits', '/calendar'] },
  { label: 'Finance & Wealth', description: 'Cash flow, trading and assets', paths: ['/income', '/budgeting', '/forex', '/investments', '/net-worth', '/forecasting'] },
  { label: 'Career & Enterprise', description: 'Skills, work and projects', paths: ['/software', '/projects'] },
  { label: 'Insights & Records', description: 'Analysis, reports and settings', paths: ['/analytics', '/ai-analyst', '/reports', '/documents', '/settings'] },
] as const

const mobileTabs = [
  ['Overview', '/overview', LayoutDashboard],
  ['Goals', '/goals', Goal],
  ['Money', '/income', CircleDollarSign],
  ['Trade', '/forex', TrendingUp],
] as const

export function AppShell() {
  const [collapsed,setCollapsed] = useState(false)
  const [privacyHidden, setPrivacyHidden] = useState(() => { try { return localStorage.getItem('atlas-privacy-hidden') === 'true' } catch { return false } })
  const [moreOpenAtPath,setMoreOpenAtPath] = useState<string | null>(null)
  const [userMenuOpen,setUserMenuOpen] = useState(false)
  const [signOutError,setSignOutError] = useState('')
  const [installError,setInstallError] = useState('')
  const { session, signOut, seedError } = useAuth()
  const settings = useApplicationSettings()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()
  const moreOpen = moreOpenAtPath === location.pathname
  const isOnline = useOnlineStatus()
  const { canInstall, isInstalled, promptInstall } = usePwaInstall()
  const [installDismissed, setInstallDismissed] = useState(() => {
    try {
      return localStorage.getItem('lifeos-install-banner-dismissed') === 'true'
    } catch {
      return false
    }
  })
  const theme = settings.data?.theme ?? 'dark'
  const savedTheme = settings.data?.theme
  const initials = session?.user.email?.slice(0, 2).toUpperCase() ?? 'AT'

  useEffect(() => {
    if (savedTheme) document.documentElement.classList.toggle('light', savedTheme === 'light')
  }, [savedTheme])

  useEffect(() => {
    function closeMore(event: KeyboardEvent) {
      if (event.key === 'Escape') setMoreOpenAtPath(null)
    }
    window.addEventListener('keydown', closeMore)
    return () => window.removeEventListener('keydown', closeMore)
  }, [])

  const updateTheme = useMutation({
    mutationFn: async () => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      const { error } = await supabase.from('application_settings').update({ theme: theme === 'dark' ? 'light' : 'dark' }).eq('user_id', session.user.id)
      if (error) throw error
    },
    onSuccess: async () => {
      document.documentElement.classList.toggle('light', theme === 'dark')
      await queryClient.invalidateQueries({ queryKey: ['application-settings', session?.user.id] })
    },
  })

  useEffect(() => { document.documentElement.classList.toggle('privacy-hidden', privacyHidden); try { localStorage.setItem('atlas-privacy-hidden', String(privacyHidden)) } catch { /* privacy mode remains active for this session */ } }, [privacyHidden])

  const pageTitle = items.find(([,path]) => path === location.pathname)?.[0] ?? 'ATLAS'

  async function handleSignOut() {
    try {
      setSignOutError('')
      await signOut()
      navigate('/login', { replace: true })
    } catch (error) {
      setSignOutError(error instanceof Error ? error.message : 'Could not sign out.')
    }
  }

  async function handleInstall() {
    try {
      setInstallError('')
      await promptInstall()
    } catch (error) {
      setInstallError(error instanceof Error ? error.message : 'The install prompt could not be opened.')
    }
  }

  function dismissInstallBanner() {
    setInstallDismissed(true)
    try {
      localStorage.setItem('lifeos-install-banner-dismissed', 'true')
    } catch {
      setInstallError('The install suggestion was dismissed for this session, but could not be saved.')
    }
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${collapsed?'collapsed':''}`}>
        <div className="brand"><div className="brand-mark"><img src={`${import.meta.env.BASE_URL}atlas-mark.svg`} alt="" /></div>{!collapsed&&<div><strong>ATLAS</strong><span>Personal command centre</span></div>}</div>
        <button className="collapse" onClick={() => setCollapsed((value) => !value)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}><ChevronLeft size={18}/></button>
        <nav className="nav-list" aria-label="Primary navigation">
          <div className="nav-group">
            {!collapsed && <p className="nav-group-label">Command centre</p>}
            <NavLink to="/overview" end className={({isActive})=>`nav-item ${isActive?'active':''}`} title={collapsed ? 'Overview' : undefined}>
              <LayoutDashboard size={18}/>{!collapsed&&<span>Overview</span>}
            </NavLink>
          </div>
          {navGroups.map((group) => {
            const active = (group.paths as readonly string[]).includes(location.pathname)
            return (
              <details className="nav-group nav-department" key={group.label} open={active}>
                <summary className="nav-group-label nav-department-toggle" title={collapsed ? group.label : undefined}>
                  <span>{collapsed ? group.label.slice(0, 1) : group.label}</span>{!collapsed&&<span className="nav-department-count">{group.paths.length}</span>}
                </summary>
                {items.filter(([,path]) => (group.paths as readonly string[]).includes(path)).map(([label,path,Icon]) => (
                  <NavLink key={path} to={path} end className={({isActive})=>`nav-item ${isActive?'active':''}`} title={collapsed?label:undefined}>
                    <Icon size={18}/>{!collapsed&&<span>{label}</span>}
                  </NavLink>
                ))}
              </details>
            )
          })}
        </nav>
      </aside>
      <main className={`main-area page-${location.pathname.split("/")[1] || "overview"}`}>
        {!isOnline && <OfflineBanner/>}
        <header className="topbar">
          <div className="topbar-title">{pageTitle}</div>
          <GlobalSearch/>
          <div className="topbar-actions">
            <button className="icon-button privacy-toggle" onClick={() => setPrivacyHidden((value) => !value)} aria-label={privacyHidden ? "Show financial values" : "Hide financial values"} aria-pressed={privacyHidden} title={privacyHidden ? "Show values" : "Hide values"}>{privacyHidden ? <Eye size={17}/> : <EyeOff size={17}/>}</button>
            <NotificationMenu/>
            <QuickAddMenu/>
            <ThemeToggle theme={theme} disabled={settings.isPending || updateTheme.isPending} onToggle={() => updateTheme.mutate()}/>
            <div className="popover-anchor">
              <button className="avatar user-menu-button" aria-label="Open profile menu" onClick={() => setUserMenuOpen((value) => !value)}>{initials}</button>
              {userMenuOpen && <section className="popover user-popover">
                <strong>{session?.user.email}</strong>
                <NavLink to="/profile" onClick={() => setUserMenuOpen(false)}>My profile</NavLink>
                <NavLink to="/settings" onClick={() => setUserMenuOpen(false)}>Settings</NavLink>
                {signOutError && <p className="inline-error">{signOutError}</p>}
                <button className="text-button signout-button" onClick={() => void handleSignOut()}><LogOut size={15}/> Sign out</button>
              </section>}
            </div>
          </div>
        </header>
        <div className="page-content">{seedError && <p className="inline-error" role="alert">{seedError}</p>}<Outlet/></div>
      </main>
      {canInstall && !isInstalled && !installDismissed && <section className="install-banner" role="status">
        <div><strong>Install ATLAS</strong><span>Open your workspace as an app.</span></div>
        <button className="secondary-button compact" onClick={() => void handleInstall()}>Install</button>
        <button className="install-dismiss" aria-label="Dismiss install suggestion" onClick={dismissInstallBanner}><X size={18}/></button>
        {installError && <p className="inline-error" role="alert">{installError}</p>}
      </section>}
      <nav className="mobile-tabbar" aria-label="Mobile navigation">
        {mobileTabs.map(([label,path,Icon]) => <NavLink key={path} to={path} end className={({isActive}) => `mobile-tab-item ${isActive ? 'active' : ''}`}>
          <Icon size={20}/><span>{label}</span>
        </NavLink>)}
        <button className={`mobile-tab-item ${moreOpen ? 'active' : ''}`} onClick={() => setMoreOpenAtPath(moreOpen ? null : location.pathname)} aria-expanded={moreOpen} aria-label="Open more navigation">
          <MoreHorizontal size={20}/><span>More</span>
        </button>
      </nav>
      {moreOpen && <div className="mobile-more-backdrop" onClick={() => setMoreOpenAtPath(null)}>
        <section className="mobile-more-sheet" role="dialog" aria-modal="true" aria-labelledby="mobile-more-title" onClick={(event) => event.stopPropagation()}>
          <div className="mobile-more-heading"><h2 id="mobile-more-title">All sections</h2><button className="icon-button" onClick={() => setMoreOpenAtPath(null)} aria-label="Close navigation"><X size={18}/></button></div>
          <nav className="mobile-more-list">
            <NavLink to="/overview" end onClick={() => setMoreOpenAtPath(null)} className={({isActive}) => `mobile-more-link ${isActive ? 'active' : ''}`}>
              <LayoutDashboard size={19}/><span>Overview</span>
            </NavLink>
            {navGroups.map((group) => (
              <details className="mobile-department" key={group.label} open={(group.paths as readonly string[]).includes(location.pathname)}>
                <summary>{group.label}<span>{group.paths.length}</span></summary>
                {items.filter(([,path]) => (group.paths as readonly string[]).includes(path)).map(([label,path,Icon]) => (
                  <NavLink key={path} to={path} end onClick={() => setMoreOpenAtPath(null)} className={({isActive}) => `mobile-more-link ${isActive ? 'active' : ''}`}>
                    <Icon size={19}/><span>{label}</span>
                  </NavLink>
                ))}
              </details>
            ))}
          </nav>
        </section>
      </div>}
      <SessionLock session={session} timeoutMinutes={settings.data?.session_timeout_minutes ?? 30}/>
    </div>
  )
}
