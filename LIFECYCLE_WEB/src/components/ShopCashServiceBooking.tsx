import { useEffect, useState } from 'react'
import { cashBookingPeso, getCashServiceBooking, recordCashServiceReceipt, type CashServiceBooking } from '@/utils/cashServiceBooking'

export default function ShopCashServiceBooking({ requestId, requestStatus, onRecorded }: {
  requestId: string
  requestStatus: string
  onRecorded: () => void
}) {
  const [booking, setBooking] = useState<CashServiceBooking | null>(null)
  const [receipt, setReceipt] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    void getCashServiceBooking(requestId).then(value => {
      if (active) setBooking(value)
    }).catch(() => {
      if (active) setBooking(null)
    })
    return () => { active = false }
  }, [requestId, requestStatus])

  if (!booking?.status) return null

  return (
    <section className="sr-card">
      <h2>Cash at the shop</h2>
      {booking.status === 'collected' ? (
        <p>Received {cashBookingPeso.format(Number(booking.amount))}. Receipt {booking.receiptNumber}.</p>
      ) : (
        <form onSubmit={async event => {
          event.preventDefault()
          if (saving || !receipt.trim()) return
          setSaving(true)
          setError('')
          try {
            await recordCashServiceReceipt(requestId, receipt)
            setBooking({ ...booking, status: 'collected', receiptNumber: receipt.trim().toUpperCase() })
            onRecorded()
          } catch (failure) {
            setError((failure as { message?: string }).message || 'Unable to record the cash receipt.')
          } finally {
            setSaving(false)
          }
        }}>
          <p>Booking confirmed. Record the receipt after collecting {cashBookingPeso.format(Number(booking.amount))} in cash.</p>
          <label>Receipt number <input value={receipt} onChange={event => setReceipt(event.target.value)} required maxLength={100} /></label>
          <button type="submit" className="sxm-pay-btn" disabled={saving || !receipt.trim()}>
            {saving ? 'Recording…' : 'Record cash received'}
          </button>
          {error && <p role="alert">{error}</p>}
        </form>
      )}
    </section>
  )
}
