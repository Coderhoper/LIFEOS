import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Activity, BarChart3, Bot, BriefcaseBusiness, CalendarDays, ChevronLeft, CircleDollarSign, FileText, FolderKanban, Gauge, Goal, GraduationCap, LayoutDashboard, LogOut, Menu, Settings, Target, TrendingUp, UserRound, WalletCards } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { useApplicationSettings } from '../hooks/useApplicationSettings'
import { supabase } from '../integrations/supabase/client'
import { GlobalSearch } from '../components/GlobalSearch'
import { NotificationMenu } from '../components/NotificationMenu'
import { QuickAddMenu } from '../components/QuickAddMenu'
import { ThemeToggle } from '../components/ThemeToggle'

const items = [
  ['Overview','/',LayoutDashboard], ['My Profile','/profile',UserRound], ['Goals','/goals',Goal],
  ['Income','/income',CircleDollarSign], ['Forex Trading','/forex',TrendingUp],
  ['Investments','/investments',WalletCards], ['Software Engineering','/software',GraduationCap],
  ['Projects','/projects',FolderKanban], ['Activities','/activities',Activity],
  ['Habits','/habits',Target], ['Calendar','/calendar',CalendarDays], ['Net Worth','/net-worth',BarChart3],
  ['Forecasting','/forecasting',Gauge], ['Analytics','/analytics',BarChart3],
  ['AI Analyst','/ai-analyst',Bot], ['Document Vault','/documents',FileText],
  ['Reports','/reports',BriefcaseBusiness], ['Settings','/settings',Settings],
] as const

export function AppShell() {
  const [collapsed,setCollapsed] = useState(false)
  const [mobileOpen,setMobileOpen] = useState(false)
  const [userMenuOpen,setUserMenuOpen] = useState(false)
  const [signOutError,setSignOutError] = useState('')
  const { session, signOut, seedError } = useAuth()
  const settings = useApplicationSettings()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()
  const theme = settings.data?.theme ?? 'dark'
  const savedTheme = settings.data?.theme
  const initials = session?.user.email?.slice(0, 2).toUpperCase() ?? 'LO'

  useEffect(() => {
    if (savedTheme) document.documentElement.classList.toggle('light', savedTheme === 'light')
  }, [savedTheme])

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

  const pageTitle = items.find(([,path]) => path === location.pathname)?.[0] ?? 'LIFEOS'

  async function handleSignOut() {
    try {
      setSignOutError('')
      await signOut()
      navigate('/login', { replace: true })
    } catch (error) {
      setSignOutError(error instanceof Error ? error.message : 'Could not sign out.')
    }
  }

  return (
    <div className="app-shell">
      {mobileOpen && <button className="backdrop" aria-label="Close menu" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar ${collapsed?'collapsed':''} ${mobileOpen?'open':''}`}>
        <div className="brand"><div className="brand-mark">LO</div>{!collapsed&&<div><strong>LIFEOS</strong><span>Command centre</span></div>}</div>
        <button className="collapse" onClick={() => setCollapsed((value) => !value)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}><ChevronLeft size={18}/></button>
        <nav className="nav-list" aria-label="Primary navigation">
          {items.map(([label,path,Icon]) => (
            <NavLink key={path} to={path} end={path==='/'} onClick={()=>setMobileOpen(false)} className={({isActive})=>`nav-item ${isActive?'active':''}`} title={collapsed?label:undefined}>
              <Icon size={18}/>{!collapsed&&<span>{label}</span>}
            </NavLink>
          ))}
        </nav>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={()=>setMobileOpen(true)} aria-label="Open menu"><Menu size={20}/></button>
          <div className="topbar-title">{pageTitle}</div>
          <GlobalSearch/>
          <div className="topbar-actions">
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
    </div>
  )
}
