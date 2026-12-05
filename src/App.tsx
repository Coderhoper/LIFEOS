import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { ProtectedRoute } from './auth/ProtectedRoute'
import { PageLoader } from './components/PageLoader'

const AppShell = lazy(() => import('./app/AppShell').then((module) => ({ default: module.AppShell })))
const OverviewPage = lazy(() => import('./pages/OverviewPage').then((module) => ({ default: module.OverviewPage })))
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((module) => ({ default: module.ProfilePage })))
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((module) => ({ default: module.SettingsPage })))
const ComingSoonPage = lazy(() => import('./pages/ComingSoonPage').then((module) => ({ default: module.ComingSoonPage })))
const AuthPage = lazy(() => import('./pages/AuthPage').then((module) => ({ default: module.AuthPage })))
const GoalsPage = lazy(() => import('./pages/GoalsPage').then((module) => ({ default: module.GoalsPage })))
const ActivitiesPage = lazy(() => import('./pages/ActivitiesPage').then((module) => ({ default: module.ActivitiesPage })))
const HabitsPage = lazy(() => import('./pages/HabitsPage').then((module) => ({ default: module.HabitsPage })))
const CalendarPage = lazy(() => import('./pages/CalendarPage').then((module) => ({ default: module.CalendarPage })))
const IncomePage = lazy(() => import('./pages/IncomePage').then((module) => ({ default: module.IncomePage })))
const BudgetPage = lazy(() => import('./pages/BudgetPage').then((module) => ({ default: module.BudgetPage })))
const NetWorthPage = lazy(() => import('./pages/NetWorthPage').then((module) => ({ default: module.NetWorthPage })))
const ForexPage = lazy(() => import('./pages/ForexPage').then((module) => ({ default: module.ForexPage })))
const InvestmentsPage = lazy(() => import('./pages/InvestmentsPage').then((module) => ({ default: module.InvestmentsPage })))
const SoftwarePage = lazy(() => import('./pages/SoftwarePage').then((module) => ({ default: module.SoftwarePage })))
const ProjectsPage = lazy(() => import('./pages/ProjectsPage').then((module) => ({ default: module.ProjectsPage })))
const ForecastingPage = lazy(() => import('./pages/ForecastingPage').then((module) => ({ default: module.ForecastingPage })))
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage').then((module) => ({ default: module.AnalyticsPage })))
const AIAnalystPage = lazy(() => import('./pages/AIAnalystPage').then((module) => ({ default: module.AIAnalystPage })))
const ReportsPage = lazy(() => import('./pages/ReportsPage').then((module) => ({ default: module.ReportsPage })))
const DocumentsPage = lazy(() => import('./pages/DocumentsPage').then((module) => ({ default: module.DocumentsPage })))
const LandingPage = lazy(() => import('./pages/LandingPage').then((module) => ({ default: module.LandingPage })))
const CreditsPage = lazy(() => import('./pages/CreditsPage').then((module) => ({ default: module.CreditsPage })))

const modules = [
  ['goals','Goals'], ['income','Income'], ['budgeting','Budget & Expenses'], ['forex','Forex Trading'],
  ['investments','Investments'], ['software','Software Engineering'],
  ['projects','Projects'], ['activities','Activities'], ['habits','Habits'],
  ['calendar','Calendar'], ['net-worth','Net Worth'], ['forecasting','Forecasting'],
  ['analytics','Analytics'], ['ai-analyst','AI Analyst'], ['documents','Document Vault'], ['reports','Reports'],
] as const

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Suspense fallback={<PageLoader label="Loading LIFEOS" />}><LandingPage /></Suspense>} />
      <Route path="/credits" element={<Suspense fallback={<PageLoader label="Loading image credits" />}><CreditsPage /></Suspense>} />
      <Route path="/login" element={<Suspense fallback={<PageLoader label="Loading sign in" />}><AuthPage mode="login" /></Suspense>} />
      <Route path="/register" element={<Suspense fallback={<PageLoader label="Loading registration" />}><AuthPage mode="register" /></Suspense>} />
      <Route path="/forgot-password" element={<Suspense fallback={<PageLoader label="Loading password reset" />}><AuthPage mode="forgot" /></Suspense>} />
      <Route path="/reset-password" element={<Suspense fallback={<PageLoader label="Loading password reset" />}><AuthPage mode="reset" /></Suspense>} />
      <Route element={<ProtectedRoute />}>
        <Route element={<Suspense fallback={<PageLoader label="Loading LIFEOS" />}><AppShell /></Suspense>}>
          <Route path="/overview" element={<Suspense fallback={<PageLoader label="Loading overview" />}><OverviewPage /></Suspense>} />
          <Route path="/profile" element={<Suspense fallback={<PageLoader label="Loading profile" />}><ProfilePage /></Suspense>} />
          <Route path="/goals" element={<Suspense fallback={<PageLoader label="Loading goals" />}><GoalsPage /></Suspense>} />
          <Route path="/activities" element={<Suspense fallback={<PageLoader label="Loading activities" />}><ActivitiesPage /></Suspense>} />
          <Route path="/habits" element={<Suspense fallback={<PageLoader label="Loading habits" />}><HabitsPage /></Suspense>} />
          <Route path="/calendar" element={<Suspense fallback={<PageLoader label="Loading calendar" />}><CalendarPage /></Suspense>} />
          <Route path="/income" element={<Suspense fallback={<PageLoader label="Loading income" />}><IncomePage /></Suspense>} />
          <Route path="/budgeting" element={<Suspense fallback={<PageLoader label="Loading budget and expenses" />}><BudgetPage /></Suspense>} />
          <Route path="/net-worth" element={<Suspense fallback={<PageLoader label="Loading net worth" />}><NetWorthPage /></Suspense>} />
          <Route path="/forex" element={<Suspense fallback={<PageLoader label="Loading forex trading" />}><ForexPage /></Suspense>} />
          <Route path="/investments" element={<Suspense fallback={<PageLoader label="Loading investments" />}><InvestmentsPage /></Suspense>} />
          <Route path="/software" element={<Suspense fallback={<PageLoader label="Loading software engineering" />}><SoftwarePage /></Suspense>} />
          <Route path="/projects" element={<Suspense fallback={<PageLoader label="Loading projects" />}><ProjectsPage /></Suspense>} />
          <Route path="/forecasting" element={<Suspense fallback={<PageLoader label="Loading forecasting" />}><ForecastingPage /></Suspense>} />
          <Route path="/analytics" element={<Suspense fallback={<PageLoader label="Loading analytics" />}><AnalyticsPage /></Suspense>} />
          <Route path="/ai-analyst" element={<Suspense fallback={<PageLoader label="Loading AI analyst" />}><AIAnalystPage /></Suspense>} />
          <Route path="/reports" element={<Suspense fallback={<PageLoader label="Loading reports" />}><ReportsPage /></Suspense>} />
          <Route path="/documents" element={<Suspense fallback={<PageLoader label="Loading documents" />}><DocumentsPage /></Suspense>} />
          <Route path="/settings" element={<Suspense fallback={<PageLoader label="Loading settings" />}><SettingsPage /></Suspense>} />
          {modules.filter(([path]) => ![
            'goals','activities','habits','calendar','income','budgeting','net-worth','forex','investments',
            'software','projects','forecasting','analytics','ai-analyst','reports','documents',
          ].includes(path)).map(([path,title]) => (
            <Route key={path} path={`/${path}`} element={<Suspense fallback={<PageLoader label={`Loading ${title}`} />}><ComingSoonPage title={title} /></Suspense>} />
          ))}
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
