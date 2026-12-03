import { supabase } from '@/lib/supabase'
import { notificationTarget, type AttentionNotification } from '@/utils/notificationAttention'

export type NotificationPayload = {
  userId: string
  type: string
  title: string
  body: string
  data?: Record<string, unknown> | null
}

export async function createNotification({ userId, type, title, body, data = null }: NotificationPayload) {
  const { error } = await supabase.from('notifications').insert({
    userId,
    type,
    title,
    body,
    data,
    read: false,
  })
  if (error) throw error
}

export async function fetchNotificationsForUser(userId: string) {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('userId', userId)
    .order('createdAt', { ascending: false })

  if (error) throw error
  return data || []
}

const SELLER_REQUEST_NOTIFICATION_TYPES = new Set([
  'funeral_request_pending',
  'funeral_payment_submitted',
  'funeral_refund_requested',
  'death_certificate_requested',
  'shop_payout_succeeded',
  'shop_payout_failed',
])

export async function serviceRequestNotificationDestination(item: AttentionNotification, userId: string) {
  const type = (item.type || '').toLowerCase()
  const sellerNotification = SELLER_REQUEST_NOTIFICATION_TYPES.has(type)
  const requestId = notificationTarget(item, ['requestId', 'serviceRequestId'])
    ?? (type.includes('request') ? notificationTarget(item, ['id']) : undefined)
  if (!requestId) return sellerNotification ? '/seller?tab=orders' : null

  // Both participants can receive the same notification type, such as a payment confirmation.
  const { data: request } = await supabase
    .from('funeral_service_requests')
    .select('requesterId, shopId')
    .eq('id', requestId)
    .maybeSingle()

  if (request?.requesterId === userId) return `/user/requests/${encodeURIComponent(requestId)}`
  if (request?.shopId === userId) return `/seller/requests/${encodeURIComponent(requestId)}`
  return sellerNotification ? '/seller?tab=orders' : '/user/requests'
}

export const CHAT_NOTIFICATION_TYPES = new Set(['support_message', 'chat_message'])

export function isChatNotificationType(type: string) {
  return CHAT_NOTIFICATION_TYPES.has(String(type || '').toLowerCase())
}

export async function markNotificationRead(id: string) {
  const { error } = await supabase.from('notifications').update({ read: true }).eq('id', id)
  if (error) throw error
}

export async function markNotificationsRead(ids: string[]) {
  if (ids.length === 0) return
  const { error } = await supabase.from('notifications').update({ read: true }).in('id', ids)
  if (error) throw error
}

export async function markNotificationsUnread(ids: string[]) {
  if (ids.length === 0) return
  const { error } = await supabase.from('notifications').update({ read: false }).in('id', ids)
  if (error) throw error
}

export async function deleteNotificationsByIds(ids: string[]) {
  if (ids.length === 0) return
  const { error } = await supabase.from('notifications').delete().in('id', ids)
  if (error) throw error
}
