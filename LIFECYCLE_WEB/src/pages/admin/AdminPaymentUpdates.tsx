import { useNotificationAttention } from '@/hooks/useNotificationAttention'
import { Link } from 'react-router-dom'
import { adminPaymentRecordKeys, adminPaymentSection, attentionUpdateLabel, notificationTarget, type AttentionNotification } from '@/utils/notificationAttention'
import AttentionBadge from '@/components/AttentionBadge'

export default function AdminPaymentUpdates({ items, heading = 'Unseen payment updates' }: {
  items: AttentionNotification[]
  heading?: string
}) {
  const { markSeen } = useNotificationAttention()
  if (!items.length) return null

  return (
    <section className="payments-attention-updates" aria-label={heading}>
      <h3>{heading} <AttentionBadge count={items.length} /><span className="sr-only"> ({items.length})</span></h3>
      <ul>
        {items.map(item => {
          const label = item.title?.trim() || attentionUpdateLabel(item)
          const requestId = adminPaymentSection(item) === 'commissions'
            ? notificationTarget(item, adminPaymentRecordKeys('commissions'))
            : undefined
          const orderLabel = requestId && `Order #${requestId.slice(0, 8).toUpperCase()}`
          const shopName = notificationTarget(item, ['shopName'])?.trim()
          const details = [orderLabel, shopName].filter(Boolean).join(' · ')
          return (
            <li key={item.id}>
              <div className="payments-attention-update-details">
                <strong>{label}</strong>
                {details && <span className="row-muted">{details}</span>}
              </div>
              <div className="payments-attention-update-actions">
                {requestId && (
                  <Link className="ghost-btn table-action" to={`/admin/orders/${encodeURIComponent(requestId)}`} aria-label={`View ${orderLabel}`}>
                    View order
                  </Link>
                )}
                <button
                  type="button"
                  className="payments-mark-read"
                  aria-label={`Mark as read: ${label}${details ? ` (${details})` : ''}`}
                  onClick={() => markSeen([item.id])}
                >
                  Mark as read
                </button>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
