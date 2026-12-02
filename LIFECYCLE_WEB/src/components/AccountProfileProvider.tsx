import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { AccountProfileContext, type AccountProfile } from '@/hooks/useAccountProfile'
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh'
import { supabase } from '@/lib/supabase'
import { getProfileAvatar } from '@/utils/profileAvatar'
import { updateWebRememberedSession } from '@/utils/webDeviceAccounts'

export default function AccountProfileProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [snapshot, setSnapshot] = useState<{ userId: string; profile: AccountProfile | null } | null>(null)
  const activeUserId = useRef<string | null>(null)
  const request = useRef<AbortController | null>(null)
  const userId = user?.id ?? null

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'TOKEN_REFRESHED' && session) updateWebRememberedSession(session)
      const nextUser = session?.user ?? null
      const nextUserId = nextUser?.id ?? null
      if (nextUserId !== activeUserId.current) {
        activeUserId.current = nextUserId
        request.current?.abort()
        setSnapshot(null)
      }
      setUser(nextUser)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const refreshProfile = useCallback(async () => {
    if (!userId || activeUserId.current !== userId) return
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    const { data, error } = await supabase.from('users')
      .select('fullName, photoURL, gender')
      .eq('id', userId)
      .abortSignal(controller.signal)
      .maybeSingle()
    if (!error && !controller.signal.aborted && activeUserId.current === userId) {
      setSnapshot({ userId, profile: data })
    }
  }, [userId])

  useEffect(() => {
    void refreshProfile()
    return () => request.current?.abort()
  }, [refreshProfile])

  useRealtimeRefresh([{ table: 'users', filter: `id=eq.${userId}` }], refreshProfile, Boolean(userId))

  const resolved = Boolean(userId && snapshot?.userId === userId)
  const profile = resolved ? snapshot?.profile ?? null : null
  const avatarSrc = resolved ? getProfileAvatar(profile?.photoURL, profile?.gender) : undefined
  const value = useMemo(() => ({ user, profile, avatarSrc, refreshProfile }), [user, profile, avatarSrc, refreshProfile])
  return <AccountProfileContext.Provider value={value}>{children}</AccountProfileContext.Provider>
}
