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

const modules = [
  ['goals','Goals'], ['income','Income'], ['forex','Forex Trading'],
  ['investments','Investments'], ['software','Software Engineering'],
  ['projects','Projects'], ['activities','Activities'], ['habits','Habits'],
  ['calendar','Calendar'], ['net-worth','Net Worth'], ['forecasting','Forecasting'],
  ['analytics','Analytics'], ['ai-analyst','AI Analyst'], ['documents','Document Vault'], ['reports','Reports'],
] as const

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Suspense fallback={<PageLoader label="Loading sign in" />}><AuthPage mode="login" /></Suspense>} />
      <Route path="/register" element={<Suspense fallback={<PageLoader label="Loading registration" />}><AuthPage mode="register" /></Suspense>} />
      <Route path="/forgot-password" element={<Suspense fallback={<PageLoader label="Loading password reset" />}><AuthPage mode="forgot" /></Suspense>} />
      <Route path="/reset-password" element={<Suspense fallback={<PageLoader label="Loading password reset" />}><AuthPage mode="reset" /></Suspense>} />
      <Route element={<ProtectedRoute />}>
        <Route element={<Suspense fallback={<PageLoader label="Loading LIFEOS" />}><AppShell /></Suspense>}>
          <Route path="/" element={<Suspense fallback={<PageLoader label="Loading overview" />}><OverviewPage /></Suspense>} />
          <Route path="/profile" element={<Suspense fallback={<PageLoader label="Loading profile" />}><ProfilePage /></Suspense>} />
          <Route path="/settings" element={<Suspense fallback={<PageLoader label="Loading settings" />}><SettingsPage /></Suspense>} />
          {modules.map(([path,title]) => (
            <Route key={path} path={`/${path}`} element={<Suspense fallback={<PageLoader label={`Loading ${title}`} />}><ComingSoonPage title={title} /></Suspense>} />
          ))}
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
