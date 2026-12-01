import { useEffect, useRef } from 'react'
import { useNotificationAttention } from '@/hooks/useNotificationAttention'
import { adminPaymentSection, attentionPage, attentionUpdateLabel, notificationTarget, type AdminPaymentSection } from '@/utils/notificationAttention'
import './AttentionBadge.css'

export default function AttentionRecord({ pages, target, keys, admin = false, markWhenVisible = true, paymentSection }: {
  pages: string[]
  target: string
  keys: readonly string[]
  admin?: boolean
  markWhenVisible?: boolean
  paymentSection?: AdminPaymentSection
}) {
  const { items, markSeen } = useNotificationAttention()
  const markerRef = useRef<HTMLSpanElement>(null)
  const matches = items.filter(item => {
    const page = attentionPage(item, admin)
    return page && pages.includes(page) && notificationTarget(item, keys) === target &&
      (!paymentSection || adminPaymentSection(item) === paymentSection)
  })
  const signature = matches.map(item => item.id).join(',')
  useEffect(() => {
    const marker = markerRef.current
    if (!signature || !marker || !markWhenVisible) return
    let visible = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = () => {
      clearTimeout(timer)
      if (visible && document.visibilityState === 'visible') {
        timer = setTimeout(() => markSeen(signature.split(',')), 900)
      }
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      schedule()
    })
    observer.observe(marker)
    document.addEventListener('visibilitychange', schedule)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [markSeen, markWhenVisible, signature])

  if (!signature) return null
  const countsByLabel = new Map<string, number>()
  for (const item of matches) {
    const label = attentionUpdateLabel(item)
    countsByLabel.set(label, (countsByLabel.get(label) ?? 0) + 1)
  }
  const reasons = Array.from(countsByLabel, ([label, count]) => count > 1 ? `${label} (${count})` : label)

  return (
    <span ref={markerRef} className="attention-record">
      <span className="sr-only">Unseen updates: </span>
      {reasons.join(' · ')}
    </span>
  )
}
