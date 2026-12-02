import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { supabase } from '../integrations/supabase/client'

type Notification = { id: string; title: string; body: string | null; read_at: string | null; created_at: string }

export function NotificationMenu() {
  const [open, setOpen] = useState(false)
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const notifications = useQuery({
    queryKey: ['notifications', session?.user.id],
    enabled: Boolean(open && supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('notifications').select('id,title,body,read_at,created_at').order('created_at', { ascending: false }).limit(20)
      if (error) throw error
      return data as Notification[]
    },
  })
  const markRead = useMutation({
    mutationFn: async (id: string) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications', session?.user.id] }),
  })
  const unread = notifications.data?.filter((item) => !item.read_at).length ?? 0
  return <div className="popover-anchor">
    <button className="icon-button notification-button" aria-label="Notifications" onClick={() => setOpen((value) => !value)}><Bell size={18}/>{unread > 0 && <span className="notification-dot">{unread > 9 ? '9+' : unread}</span>}</button>
    {open && <section className="popover notification-popover"><div className="panel-heading"><h2>Notifications</h2><button className="text-button" onClick={() => setOpen(false)}>Close</button></div>
      {notifications.isError && <p className="inline-error">{notifications.error.message}</p>}
      {notifications.data?.length === 0 && <p className="field-hint">No notifications yet.</p>}
      <div className="notification-list">{notifications.data?.map((item) => <article key={item.id} className={`notification-item ${item.read_at ? '' : 'unread'}`}><div><strong>{item.title}</strong>{item.body && <p>{item.body}</p>}<small>{new Date(item.created_at).toLocaleString()}</small></div>{!item.read_at && <button className="text-button" onClick={() => markRead.mutate(item.id)}>Mark read</button>}</article>)}</div>
      <p className="field-hint">Reminder engine: Not configured until a scheduler heartbeat is recorded.</p>
    </section>}
  </div>
}
