export type AttentionNotification = {
  id: string
  type?: string
  title?: string
  data?: Record<string, unknown> | null
}

export type AdminPaymentSection = 'submissions' | 'commissions' | 'setup'

export function adminPaymentSection(item: AttentionNotification): AdminPaymentSection | null {
  const type = (item.type || '').toLowerCase()
  if (type.includes('payout_account') || !/payment|payout|commission/.test(type)) return null
  if (/payment_(account|settings|setup)/.test(type)) return 'setup'
  if (type.startsWith('shop_payment_') || type === 'admin_shop_payment_received') return 'submissions'
  if (type === 'admin_payment_received' || /payout|commission/.test(type) || notificationTarget(item, ['requestId', 'serviceRequestId'])) return 'commissions'
  return 'submissions'
}

export function adminPaymentRecordKeys(section: 'submissions' | 'commissions') {
  return section === 'commissions' ? ['requestId', 'serviceRequestId'] : ['paymentId', 'shopPaymentId']
}

export function attentionUpdateLabel(item: AttentionNotification) {
  switch ((item.type || '').toLowerCase()) {
    case 'admin_payment_received': return 'Payment received'
    case 'admin_payout_completed': return 'Payout sent'
    case 'admin_payout_failed': return 'Payout failed'
    case 'shop_payment_submitted': return 'Payment submitted'
    case 'admin_shop_payment_received': return 'Registration payment received'
    case 'shop_payment_account_registered': return 'Payment account registered'
    case 'shop_application_submitted': return 'Application submitted'
    case 'withdrawal_account_submitted': return 'Bank account submitted'
    case 'abuse_report': return 'New report'
    case 'feedback_new': return 'New feedback'
    case 'rating_update': return 'Rating updated'
    case 'service_request_created':
    case 'funeral_request_pending': return 'Request submitted'
    case 'funeral_request_updated': return 'Request updated'
    case 'funeral_request_completed': return 'Service completed'
    case 'funeral_payment_ready': return 'Payment requested'
    case 'funeral_payment_submitted': return 'Payment submitted'
    case 'funeral_payment_updated': return 'Payment updated'
    case 'funeral_payment_verified': return 'Payment confirmed'
    case 'funeral_payment_rejected': return 'Payment rejected'
    default: return item.title?.trim() || 'Unseen update'
  }
}

export function attentionPage(item: AttentionNotification, admin: boolean): string | null {
  const type = (item.type || '').toLowerCase()
  if (admin) {
    if (type === 'abuse_report') return '/admin/moderation'
    if (type === 'feedback_new' || type === 'rating_update') return '/admin/feedback'
    if (type.includes('payout_account') || type === 'withdrawal_account_submitted') return '/admin/payout-accounts'
    if (adminPaymentSection(item)) return '/admin/payments'
    if (/support|chat|message/.test(type)) return '/admin/support'
    if (/request|order|booking|casket/.test(type) && !type.includes('account_deletion')) return '/admin/orders'
    if (type.includes('shop')) return '/admin/funeral-shops'
    if (/user|account|signup/.test(type)) return '/admin/users'
    return null
  }
  if (/support|chat|message/.test(type)) return null
  if (/payment|receipt/.test(type)) return '/user/purchase'
  if (item.data?.requestId || item.data?.serviceRequestId || /request|order|booking|casket/.test(type)) return '/user/requests'
  return null
}

export function notificationTarget(item: AttentionNotification, keys: readonly string[]) {
  return keys.map(key => item.data?.[key]).find((value): value is string => typeof value === 'string' && value.length > 0)
}

export function countAttentionByPage(items: AttentionNotification[], admin: boolean) {
  const counts = new Map<string, number>()
  for (const item of items) {
    const page = attentionPage(item, admin)
    if (page) counts.set(page, (counts.get(page) ?? 0) + 1)
  }
  counts.set('/user/notifications', items.length)
  return counts
}

export function attentionLabel(label: string, count: number) {
  return count > 0 ? `${label}, ${count} unseen update${count === 1 ? '' : 's'}` : label
}

export function adminAttentionDestination(item: AttentionNotification) {
  const page = attentionPage(item, true)
  const requestId = notificationTarget(item, ['requestId', 'serviceRequestId'])
  const shopId = notificationTarget(item, ['shopId'])
  const userId = notificationTarget(item, ['userId'])
  const conversationId = notificationTarget(item, ['conversationId'])
  if (page === '/admin/payments') {
    const section = adminPaymentSection(item)
    const params = new URLSearchParams({ tab: section ?? 'submissions' })
    if (section === 'commissions' && requestId) params.set('requestId', requestId)
    if (section === 'submissions') {
      const paymentId = notificationTarget(item, adminPaymentRecordKeys(section))
      if (paymentId) params.set('paymentId', paymentId)
    }
    return `${page}?${params}`
  }
  if (page === '/admin/orders' && requestId) return `/admin/orders/${encodeURIComponent(requestId)}`
  if (page === '/admin/funeral-shops' && shopId) return `${page}/${encodeURIComponent(shopId)}/details`
  if (page === '/admin/users' && userId) return `${page}/${encodeURIComponent(userId)}`
  if (page === '/admin/support' && conversationId) return `${page}?conversation=${encodeURIComponent(conversationId)}`
  return page || '/admin/dashboard'
}
