import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { AuthContext, type AuthContextValue } from './AuthContext'
import { supabase } from '../integrations/supabase/client'
import { activateOfflineCacheForUser } from '../pwa/offlineCache'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(Boolean(supabase))
  const [seedError, setSeedError] = useState<string | null>(null)
  const cachedUserId = useRef<string | null>(null)

  useEffect(() => {
    const client = supabase
    if (!client) return

    let active = true
    const updateOfflineCacheUser = (userId: string | null) => {
      activateOfflineCacheForUser(userId, cachedUserId.current)
      cachedUserId.current = userId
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
