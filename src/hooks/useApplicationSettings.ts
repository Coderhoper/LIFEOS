import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../auth/AuthContext'
import { supabase } from '../integrations/supabase/client'

export type ApplicationSettings = {
  theme: 'dark' | 'light'
  base_currency: 'KES' | 'USD' | 'EUR' | 'GBP'
  timezone: string
  ai_enabled: boolean
  session_timeout_minutes: number
  monthly_snapshot_enabled: boolean
}

export function useApplicationSettings() {
  const { session } = useAuth()
  return useQuery({
    queryKey: ['application-settings', session?.user.id],
    enabled: Boolean(supabase && session?.user.id),
    queryFn: async () => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      const { data, error } = await supabase.from('application_settings')
        .select('theme,base_currency,timezone,ai_enabled,session_timeout_minutes,monthly_snapshot_enabled')
        .eq('user_id', session.user.id).single()
      if (error) throw error
      return data as ApplicationSettings
    },
  })
}
