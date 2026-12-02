import { useEffect, useState, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../integrations/supabase/client'

type Props = { session: Session | null; timeoutMinutes: number }

export function SessionLock({ session, timeoutMinutes }: Props) {
  const [lockedUserId, setLockedUserId] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [working, setWorking] = useState(false)
  const [sessionStorageAvailable] = useState(() => {
    try {
      const key = '__lifeos_session_storage_probe__'
      sessionStorage.setItem(key, '1')
      sessionStorage.removeItem(key)
      return true
    } catch {
      return false
    }
  })
  const locked = Boolean(session && timeoutMinutes > 0 && lockedUserId === session.user.id)

  useEffect(() => {
    if (!session || timeoutMinutes <= 0 || !sessionStorageAvailable) return

    const key = `lifeos:last-activity:${session.user.id}`
    const timeoutMs = timeoutMinutes * 60_000
    const lastActivity = () => Number(sessionStorage.getItem(key) || Date.now())
    const checkLock = () => {
      if (Date.now() - lastActivity() >= timeoutMs) setLockedUserId(session.user.id)
    }
    const recordActivity = () => {
      if (!locked) sessionStorage.setItem(key, String(Date.now()))
    }

    if (!sessionStorage.getItem(key)) sessionStorage.setItem(key, String(Date.now()))
    checkLock()
    const intervalId = window.setInterval(checkLock, 5_000)
    const activityEvents = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const
    activityEvents.forEach((eventName) => window.addEventListener(eventName, recordActivity, { passive: true }))
    document.addEventListener('visibilitychange', checkLock)

    return () => {
      window.clearInterval(intervalId)
      activityEvents.forEach((eventName) => window.removeEventListener(eventName, recordActivity))
      document.removeEventListener('visibilitychange', checkLock)
    }
  }, [locked, session, sessionStorageAvailable, timeoutMinutes])

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !session?.user.email) {
      setErrorMessage('Sign in again to unlock this session.')
      return
    }
    setWorking(true)
    setErrorMessage('')
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: session.user.email, password })
      if (error) {
        setErrorMessage(error.message)
        return
      }
      try {
        sessionStorage.setItem(`lifeos:last-activity:${session.user.id}`, String(Date.now()))
      } catch {
        setErrorMessage('You are unlocked, but session activity could not be saved.')
      }
      setPassword('')
      setLockedUserId(null)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Re-authentication failed.')
    } finally {
      setWorking(false)
    }
  }

  if (session && timeoutMinutes > 0 && !sessionStorageAvailable) {
    return <p className="offline-banner" role="alert">Auto-lock is unavailable because session storage is disabled in this browser.</p>
  }
  if (!locked) return null
  return <div className="session-lock-overlay">
    <section className="session-lock-card" role="dialog" aria-modal="true" aria-labelledby="session-lock-title">
      <p className="eyebrow">Session locked</p>
      <h1 id="session-lock-title">Confirm it’s you</h1>
      <p className="page-subtitle">Your session was locked after inactivity. Enter your password to continue.</p>
      <form className="form-stack" onSubmit={(event) => void unlock(event)}>
        <label>Password<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required autoFocus /></label>
        {errorMessage && <p className="inline-error" role="alert">{errorMessage}</p>}
        <button className="primary-button full-width" disabled={working}>{working ? 'Verifying…' : 'Unlock LIFEOS'}</button>
      </form>
    </section>
  </div>
}
