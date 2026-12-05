import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Capacitor } from '@capacitor/core'
import { supabase } from '../integrations/supabase/client'
import { useAuth } from '../auth/AuthContext'

const credentialsSchema = z.object({ email: z.email('Enter a valid email address'), password: z.string().min(8, 'Use at least 8 characters'), full_legal_name: z.string().optional(), preferred_name: z.string().optional(), phone: z.string().optional(), location: z.string().optional(), nationality: z.string().optional(), headline: z.string().optional() })
type Credentials = z.infer<typeof credentialsSchema>

const emailSchema = z.object({ email: z.email('Enter a valid email address') })

function authRedirectUrl(path = '') {
  if (!Capacitor.isNativePlatform()) return `${window.location.origin}${import.meta.env.BASE_URL}${path}`
  return path === 'reset-password'
    ? 'lifeos://auth/callback?type=recovery'
    : 'lifeos://auth/callback'
}

export function AuthPage({ mode }: { mode: 'login' | 'register' | 'forgot' | 'reset' }) {
  const { session, setupRequired } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [search] = useSearchParams()
  const [message, setMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [working, setWorking] = useState(false)
  const { register, handleSubmit, formState: { errors } } = useForm<Credentials>({
    resolver: zodResolver(credentialsSchema),
    defaultValues: { email: '', password: '', full_legal_name: '', preferred_name: '', phone: '', location: '', nationality: '', headline: '' },
  })
  const emailForm = useForm<{ email: string }>({ resolver: zodResolver(emailSchema) })

  if (session && mode !== 'reset') return <Navigate to="/overview" replace />

  async function submitCredentials(values: Credentials) {
    if (!supabase) return
    setWorking(true)
    setErrorMessage('')
    setMessage('')
    try {
      if (mode === 'register') {
        if (!values.full_legal_name?.trim()) throw new Error('Enter your full name to create your personal ATLAS profile.')
        const { data, error } = await supabase.auth.signUp({
          email: values.email, password: values.password,
          options: { emailRedirectTo: authRedirectUrl(), data: {
            full_legal_name: values.full_legal_name.trim(), preferred_name: values.preferred_name?.trim() || '',
            phone: values.phone?.trim() || '', location: values.location?.trim() || '',
            nationality: values.nationality?.trim() || '', headline: values.headline?.trim() || '',
          } },
        })
        if (error) throw error
        if (data.session) navigate('/overview')
        else setMessage('Check your email to confirm your account, then sign in.')
      } else {
        const { error } = await supabase.auth.signInWithPassword(values)
        if (error) throw error
        const from = (location.state as { from?: unknown } | null)?.from
        navigate(typeof from === 'string' && from.startsWith('/') ? from : search.get('next') || '/overview', { replace: true })
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Authentication failed.')
    } finally {
      setWorking(false)
    }
  }

  async function sendReset(values: { email: string }) {
    if (!supabase) return
    setWorking(true)
    setErrorMessage('')
    setMessage('')
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(values.email, {
        redirectTo: authRedirectUrl('reset-password'),
      })
      if (error) throw error
      setMessage('If the address belongs to an account, a password reset email has been sent.')
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not request a reset email.')
    } finally {
      setWorking(false)
    }
  }

  async function updatePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const password = String(data.get('password') ?? '')
    const validation = z.string().min(8, 'Use at least 8 characters').safeParse(password)
    if (!validation.success) {
      setErrorMessage(validation.error.issues[0]?.message ?? 'Choose a valid password.')
      return
    }
    if (!supabase) return
    setWorking(true)
    setErrorMessage('')
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      setMessage('Password updated. You can now sign in.')
      navigate('/login', { replace: true })
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not update your password.')
    } finally {
      setWorking(false)
    }
  }

  const titles = { login: 'Welcome back', register: 'Create your account', forgot: 'Reset your password', reset: 'Choose a new password' }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <Link to="/" className="brand auth-brand"><span className="brand-mark"><img src={`${import.meta.env.BASE_URL}atlas-mark.svg`} alt="" /></span><strong>ATLAS</strong></Link>
        <p className="eyebrow">MAP YOUR LIFE. MASTER YOUR FUTURE.</p>
        <h1>{titles[mode]}</h1>
        {setupRequired && (
          <div className="notice error-notice">
            Authentication is unavailable until <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> are configured, and the migrations are applied.
          </div>
        )}
        {message && <div className="notice success-notice" role="status">{message}</div>}
        {errorMessage && <div className="notice error-notice" role="alert">{errorMessage}</div>}

        {(mode === 'login' || mode === 'register') && (
          <form onSubmit={handleSubmit(submitCredentials)} className="form-stack">
            {mode === 'register' && <>
              <p className="auth-form-intro">Create your own private workspace. These details belong to your account and can be edited later.</p>
              <label>Full name *<input autoComplete="name" type="text" {...register('full_legal_name')} required /></label>
              <label>Preferred name<input autoComplete="nickname" type="text" {...register('preferred_name')} /></label>
              <label>Phone number<input autoComplete="tel" type="tel" {...register('phone')} /></label>
              <label>Location / city<input autoComplete="address-level2" type="text" {...register('location')} /></label>
              <label>Nationality<input type="text" {...register('nationality')} /></label>
              <label>Professional headline<input type="text" placeholder="e.g. Student, entrepreneur, analyst" {...register('headline')} /></label>
            </>}
            <label>Email address<input autoComplete="email" type="email" {...register('email')} />{errors.email && <small>{errors.email.message}</small>}</label>
            <label>Password<input autoComplete={mode === 'login' ? 'current-password' : 'new-password'} type="password" {...register('password')} />{errors.password && <small>{errors.password.message}</small>}</label>
            <button className="primary-button full-width" type="submit" disabled={working || setupRequired}>{working ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
          </form>
        )}
        {mode === 'forgot' && (
          <form onSubmit={emailForm.handleSubmit(sendReset)} className="form-stack">
            <label>Email address<input autoComplete="email" type="email" {...emailForm.register('email')} />{emailForm.formState.errors.email && <small>{emailForm.formState.errors.email.message}</small>}</label>
            <button className="primary-button full-width" type="submit" disabled={working || setupRequired}>{working ? 'Sending…' : 'Send reset link'}</button>
          </form>
        )}
        {mode === 'reset' && (
          <form onSubmit={updatePassword} className="form-stack">
            <label>New password<input name="password" autoComplete="new-password" type="password" required minLength={8} /></label>
            <button className="primary-button full-width" type="submit" disabled={working || setupRequired}>{working ? 'Updating…' : 'Update password'}</button>
          </form>
        )}
        <div className="auth-links">
          {mode === 'login' && <><Link to="/forgot-password">Forgot password?</Link><span>New here? <Link to="/register">Create account</Link></span></>}
          {mode === 'register' && <span>Already registered? <Link to="/login">Sign in</Link></span>}
          {mode === 'forgot' && <Link to="/login">Back to sign in</Link>}
        </div>
      </section>
    </main>
  )
}
