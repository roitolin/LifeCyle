import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

type Announcement = {
  id: string
  title: string
  body: string
  isPinned: boolean
  createdAt: string
}

type Feed = {
  key: string
  announcements: Announcement[]
  loadFailed: boolean
}

let subscriptionId = 0

export function useAnnouncements(userId?: string, { announcementId, limit }: { announcementId?: string; limit?: number } = {}) {
  const [refreshVersion, setRefreshVersion] = useState(0)
  const [feed, setFeed] = useState<Feed | null>(null)
  const key = JSON.stringify([userId, announcementId, limit, refreshVersion])

  useEffect(() => {
    if (!userId) return

    let active = true
    let currentRequest: AbortController | undefined
    const load = async () => {
      if (!active) return
      currentRequest?.abort()
      const request = new AbortController()
      currentRequest = request

      try {
        const shop = await supabase.from('funeral_shops').select('id').eq('id', userId).abortSignal(request.signal).maybeSingle()
        if (request.signal.aborted) return
        if (shop.error) throw shop.error

        let query = supabase.from('announcements')
          .select('id, title, body, isPinned, createdAt')
          .eq('status', 'active')
          .in('audience', ['all', shop.data ? 'funeral_shops' : 'users'])
          .or(`expiresAt.is.null,expiresAt.gt.${new Date().toISOString()}`)
          .order('isPinned', { ascending: false })
          .order('createdAt', { ascending: false })

        if (announcementId) query = query.eq('id', announcementId)
        if (limit) query = query.limit(limit)

        const { data, error } = await query.abortSignal(request.signal)
        if (error) throw error
        if (!request.signal.aborted) setFeed({ key, announcements: data ?? [], loadFailed: false })
      } catch {
        if (!request.signal.aborted) setFeed({ key, announcements: [], loadFailed: true })
      }
    }

    void load()
    const channel = supabase.channel(`web-announcements-${++subscriptionId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'announcements' }, () => void load())
      .subscribe()

    return () => {
      active = false
      currentRequest?.abort()
      void supabase.removeChannel(channel)
    }
  }, [announcementId, key, limit, userId])

  const current = feed?.key === key ? feed : null
  return {
    announcements: current?.announcements ?? [],
    loading: Boolean(userId && !current),
    loadFailed: current?.loadFailed ?? false,
    refresh: () => setRefreshVersion(version => version + 1),
  }
}
