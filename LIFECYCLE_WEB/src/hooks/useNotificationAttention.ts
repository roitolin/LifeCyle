import { createContext, useContext } from 'react'
import type { AttentionNotification } from '@/utils/notificationAttention'

export const NotificationAttentionContext = createContext<{
  items: AttentionNotification[]
  markSeen: (ids: string[]) => void
}>({ items: [], markSeen: () => {} })

export function useNotificationAttention() {
  return useContext(NotificationAttentionContext)
}
