import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { NotificationAttentionContext } from '@/hooks/useNotificationAttention'
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh'
import { supabase } from '@/lib/supabase'
import type { AttentionNotification } from '@/utils/notificationAttention'

const EMPTY_NOTIFICATIONS: AttentionNotification[] = []
const BATCH_SIZE = 500

export default function NotificationAttentionProvider({ children }: { children: ReactNode }) {
  const [userId, setUserId] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<{ userId: string; items: AttentionNotification[] } | null>(null)
  const pending = useRef(new Set<string>())
  const revision = useRef(0)
  const activeUser = useRef<string | null>(null)

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const id = session?.user.id ?? null
      if (activeUser.current !== id) revision.current += 1
      activeUser.current = id
      setUserId(id)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const load = useCallback(async () => {
    if (!userId || activeUser.current !== userId) return
    const current = ++revision.current
    const items: AttentionNotification[] = []
    let afterId: string | undefined
    while (true) {
      let query = supabase.from('notifications').select('id,type,title,data').eq('userId', userId).eq('read', false).order('id').limit(BATCH_SIZE)
      if (afterId) query = query.gt('id', afterId)
      const { data, error } = await query
      if (error || current !== revision.current) return
      items.push(...data)
      if (data.length < BATCH_SIZE) break
      afterId = data[data.length - 1].id
    }
    setSnapshot({ userId, items })
  }, [userId])

  useEffect(() => {
    void load()
    return () => { revision.current += 1 }
  }, [load])

  useRealtimeRefresh([{ table: 'notifications', filter: `userId=eq.${userId}`, includeDeletes: true }], load, Boolean(userId))

  const markSeen = useCallback((ids: string[]) => {
    if (!userId) return
    const next = ids.filter(id => !pending.current.has(id))
    if (!next.length) return
    next.forEach(id => pending.current.add(id))
    void (async () => {
      try {
        const { error } = await supabase.from('notifications').update({ read: true }).eq('userId', userId).in('id', next)
        if (error || activeUser.current !== userId) return
        const read = new Set(next)
        setSnapshot(previous => previous?.userId === userId
          ? { userId, items: previous.items.filter(item => !read.has(item.id)) }
          : previous)
        await load()
      } finally {
        next.forEach(id => pending.current.delete(id))
      }
    })().catch(() => {})
  }, [load, userId])

  const items = userId && snapshot?.userId === userId ? snapshot.items : EMPTY_NOTIFICATIONS
  const value = useMemo(() => ({ items, markSeen }), [items, markSeen])
  return <NotificationAttentionContext.Provider value={value}>{children}</NotificationAttentionContext.Provider>
}
