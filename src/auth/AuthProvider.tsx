import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { App } from '@capacitor/app'
import { Capacitor, type PluginListenerHandle } from '@capacitor/core'
import { useNavigate } from 'react-router-dom'
import { AuthContext, type AuthContextValue } from './AuthContext'
import { supabase } from '../integrations/supabase/client'
import { activateOfflineCacheForUser } from '../pwa/offlineCache'
import { parseNativeAuthCallback } from './nativeAuthLinks'

export function AuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const navigateRef = useRef(navigate)
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(Boolean(supabase))
  const [seedError, setSeedError] = useState<string | null>(null)
  const cachedUserId = useRef<string | null>(null)

  useEffect(() => {
    navigateRef.current = navigate
  }, [navigate])

  useEffect(() => {
    const client = supabase
    if (!client) return

    let active = true
    let appUrlOpenListener: PluginListenerHandle | undefined
    const processedUrls = new Set<string>()
    const updateOfflineCacheUser = (userId: string | null) => {
      activateOfflineCacheForUser(userId, cachedUserId.current)
      cachedUserId.current = userId
    }
    const processNativeAuthUrl = async (rawUrl: string) => {
      const callback = parseNativeAuthCallback(rawUrl)
      if (!active || !callback || processedUrls.has(rawUrl)) return
      processedUrls.add(rawUrl)
      try {
        if (callback.error) throw new Error(callback.error)
        if (callback.code) {
          const { error } = await client.auth.exchangeCodeForSession(callback.code)
          if (error) throw error
        } else if (callback.accessToken && callback.refreshToken) {
          const { error } = await client.auth.setSession({
            access_token: callback.accessToken,
            refresh_token: callback.refreshToken,
          })
          if (error) throw error
        } else {
          throw new Error('The sign-in link did not contain a session.')
        }
        if (active) navigateRef.current(callback.isRecovery ? '/reset-password' : '/overview', { replace: true })
      } catch (error) {
        if (active) setSeedError(`Authentication link could not be completed: ${error instanceof Error ? error.message : 'Unknown error.'}`)
      }
    }

    if (Capacitor.isNativePlatform()) {
      void (async () => {
        const listener = await App.addListener('appUrlOpen', ({ url }) => {
          void processNativeAuthUrl(url)
        })
        if (!active) {
          await listener.remove()
          return
        }
        appUrlOpenListener = listener
        const launchUrl = await App.getLaunchUrl()
        if (launchUrl?.url) await processNativeAuthUrl(launchUrl.url)
      })().catch((error: unknown) => {
        if (active) setSeedError(`Authentication link listener could not start: ${error instanceof Error ? error.message : 'Unknown error.'}`)
      })
    }

    void client.auth.getSession().then(({ data, error }) => {
      if (!active) return
      if (error) setSeedError(error.message)
      setSession(data.session)
      updateOfflineCacheUser(data.session?.user.id ?? null)
      setLoading(false)
    })

    const { data: { subscription } } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return
      setSession(nextSession)
      updateOfflineCacheUser(nextSession?.user.id ?? null)
      setSeedError(null)
      if (nextSession?.user) {
        queueMicrotask(() => {
          void client.rpc('ensure_user_seed').then(({ error }) => {
            if (active && error) setSeedError(`Account setup could not finish: ${error.message}`)
          })
        })
      }
    })

    return () => {
      active = false
      void appUrlOpenListener?.remove()
      subscription.unsubscribe()
    }
  }, [])

  const value = useMemo<AuthContextValue>(() => ({
    session,
    loading,
    setupRequired: !supabase,
    seedError,
    signOut: async () => {
      if (!supabase) throw new Error('Supabase is not configured')
      const { error } = await supabase.auth.signOut()
      if (error) throw error
    },
  }), [session, loading, seedError])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
