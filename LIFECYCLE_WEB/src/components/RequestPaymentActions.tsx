import { useEffect, useId, useState } from 'react'
import { useConfirmDialog } from '@/hooks/useConfirmDialog'
import {
  cancelUnpaidCashServiceBooking,
  cashBookingPeso,
  getCashServiceBooking,
  reserveCashServiceBooking,
  type CashServiceBooking,
} from '@/utils/cashServiceBooking'
import { startServiceOnlineCheckout, type ServicePaymentOption } from '@/utils/serviceXendit'
import './RequestPaymentActions.css'

type Props = {
  requestId: string
  productName?: string | null
  productImageUrl?: string | null
  variationName?: string | null
  packageItems?: string[] | null
  shopName?: string | null
  cashStatus?: 'reserved' | 'collected' | null
  total: number
  downpayment?: number
  savedPaymentAmount?: number
  paymentNotice?: string | null
  onPaymentChanged: () => void
}

export default function RequestPaymentActions({
  requestId, productName, productImageUrl, variationName, packageItems, shopName, cashStatus,
  total, downpayment = 0, savedPaymentAmount = 0, paymentNotice, onPaymentChanged,
}: Props) {
  const methodId = useId()
  const { openConfirm, confirmDialog } = useConfirmDialog()
  const [cash, setCash] = useState<CashServiceBooking | null>(null)
  const [selectedAmount, setSelectedAmount] = useState<ServicePaymentOption | null>(null)
  const [method, setMethod] = useState<'cash' | 'online' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [cancelled, setCancelled] = useState(false)
  const reserved = !cancelled && (cashStatus === 'reserved' || cash?.status === 'reserved')
  const hasDownpayment = downpayment > 0 && downpayment <= total
  const paymentOption = hasDownpayment ? selectedAmount : 'full'
  const cashAmount = paymentOption === 'downpayment' ? cash?.downpaymentAmount : cash?.amount
  const canPayCash = cashAmount != null && (paymentOption === 'downpayment' ? cash?.downpaymentAvailable : cash?.available)
  const selectedPrice = paymentOption === 'downpayment' ? downpayment : total
  const amount = reserved ? (cash?.amount ?? (savedPaymentAmount || total))
    : method === 'cash' ? (cashAmount ?? selectedPrice) : selectedPrice
  const isDownpayment = reserved ? cash?.paymentOption === 'downpayment' : paymentOption === 'downpayment'
  const remainingBalance = isDownpayment ? Math.max(0, total - amount) : 0
  const isCashPayment = reserved || method === 'cash'
  const servicePrice = isCashPayment && !isDownpayment ? amount : total
  const includedItems = Array.isArray(packageItems) ? packageItems : []
  const inclusions = [...new Set(includedItems.filter(item => typeof item === 'string').map(item => item.trim()).filter(Boolean))]
  const shop = shopName || 'the funeral shop'

  useEffect(() => {
    let active = true
    void getCashServiceBooking(requestId).then(booking => {
      if (active) setCash(booking)
    }).catch(() => {
      if (active) setCash({ available: false })
    })
    return () => { active = false }
  }, [requestId, cashStatus])

  const confirmPayment = async () => {
    if (busy || !method || !paymentOption || (method === 'cash' && (!canPayCash || cashAmount == null))) return
    setBusy(true)
    setError('')
    try {
      if (method === 'online') {
        const result = await startServiceOnlineCheckout(requestId, paymentOption)
        if (result.paid || result.status === 'payment_verified') {
          onPaymentChanged()
        } else if (result.checkoutUrl) {
          window.location.assign(result.checkoutUrl)
        }
        return
      }
      if (cashAmount == null) return
      await reserveCashServiceBooking(requestId, cashAmount, paymentOption)
      setCash({ amount: cashAmount, available: false, status: 'reserved', paymentOption })
      onPaymentChanged()
    } catch (failure) {
      setError((failure as { message?: string }).message || 'Could not continue. Try again.')
      if (method === 'cash') {
        const latest = await getCashServiceBooking(requestId).catch(() => null)
        if (latest) {
          setCash(latest)
          const stillAvailable = paymentOption === 'downpayment' ? latest.downpaymentAvailable : latest.available
          if (!stillAvailable && latest.status !== 'reserved') setMethod(null)
        }
      }
    } finally {
      setBusy(false)
    }
  }

  if (cancelled) return <p role="status">Cash booking cancelled.</p>

  return (
    <div className="request-payment-layout">
      <section className="request-payment-booking" aria-labelledby="payment-booking-title">
        <h2 id="payment-booking-title">Booking</h2>
        <dl>
          <div><dt>Request</dt><dd>#{requestId.slice(0, 8).toUpperCase()}</dd></div>
          {shopName && <div><dt>Funeral shop</dt><dd>{shopName}</dd></div>}
        </dl>
      </section>
      <section className="request-payment-fields" aria-labelledby="payment-details-title">
        <h2 id="payment-details-title">Payment details</h2>
        {!reserved && paymentNotice && <p className="request-payment-error" role="status">{paymentNotice}</p>}
        {reserved && (
          <header className="request-payment-heading" role="status">
            <h3>Cash booking confirmed</h3>
            <p>Pay in cash at {shop}.</p>
          </header>
        )}
        {!reserved && hasDownpayment && (
          <fieldset className="request-payment-methods" disabled={busy}>
            <legend>Payment amount</legend>
            {(['full', 'downpayment'] as const).map(option => (
              <label key={option} className="request-payment-method">
                <input type="radio" name={`${methodId}-amount`} checked={paymentOption === option} onChange={() => {
                  setSelectedAmount(option)
                  setMethod(null)
                  setError('')
                }} />
                <span className="request-payment-option-copy">
                  <strong>{option === 'full' ? 'Full payment' : 'Down payment'}</strong>
                  {option === 'downpayment' && <small>{cashBookingPeso.format(total - downpayment)} remaining</small>}
                </span>
                <span className="request-payment-option-value">
                  {cashBookingPeso.format(option === 'full' ? total : downpayment)}
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {!reserved && paymentOption && (
          <fieldset className="request-payment-methods" id={methodId} disabled={busy}>
            <legend>Payment method</legend>
            <label className="request-payment-method">
              <input type="radio" name={methodId} checked={method === 'cash'} disabled={!canPayCash}
                onChange={() => setMethod('cash')} />
              <strong className="request-payment-option-copy">Cash</strong>
              {!canPayCash && <small className="request-payment-option-value">{cash ? 'Unavailable' : 'Checking…'}</small>}
            </label>
            <label className="request-payment-method">
              <input type="radio" name={methodId} checked={method === 'online'} onChange={() => setMethod('online')} />
              <strong>Online payment</strong>
            </label>
          </fieldset>
        )}
        {error && <p className="request-payment-error" role="alert">{error}</p>}
      </section>
      <aside className="request-payment-summary" aria-labelledby="payment-order-summary">
        <h2 id="payment-order-summary">Order summary</h2>
        <div className="request-payment-item">
          {productImageUrl && <img src={productImageUrl} alt="" />}
          <div>
            <strong>{productName || 'Funeral service'}</strong>
            {variationName && variationName !== productName && <span>{variationName}</span>}
          </div>
        </div>
        {inclusions.length > 0 && (
          <div className="request-payment-inclusions">
            <h3>Package inclusions</h3>
            <ul>{inclusions.map(item => <li key={item}>{item}</li>)}</ul>
          </div>
        )}
        <dl className="request-payment-amounts">
          <div><dt>Service price</dt><dd>{servicePrice > 0 ? cashBookingPeso.format(servicePrice) : '—'}</dd></div>
          {remainingBalance > 0 && (
            <div><dt>Remaining balance</dt><dd>{cashBookingPeso.format(remainingBalance)}</dd></div>
          )}
          <div className="request-payment-due">
            <dt>{isCashPayment ? 'Cash due' : isDownpayment ? 'Down payment due' : 'Total to pay'}</dt>
            <dd>{amount > 0 ? cashBookingPeso.format(amount) : '—'}</dd>
          </div>
        </dl>
      </aside>
      <div className="request-payment-actions">
        {reserved ? (
          <button type="button" className="request-payment-text-button" disabled={busy} onClick={() => openConfirm({
            title: 'Cancel this cash booking?',
            message: 'Only cancel if you have not paid the funeral shop.',
            confirmLabel: 'Cancel booking',
            cancelLabel: 'Keep booking',
            tone: 'danger',
            onConfirm: async () => {
              setBusy(true)
              setError('')
              try {
                await cancelUnpaidCashServiceBooking(requestId)
                setCancelled(true)
                onPaymentChanged()
              } catch (failure) {
                setError((failure as { message?: string }).message || 'Unable to cancel the cash booking.')
              } finally {
                setBusy(false)
              }
            },
          })}>Cancel unpaid booking</button>
        ) : (
          <button type="button" className="request-payment-submit"
            disabled={busy || !method || !paymentOption || (method === 'cash' && !canPayCash)}
            onClick={() => void confirmPayment()}>
            {busy ? 'Please wait…' : method === 'cash' ? 'Confirm booking' : method === 'online' ? 'Continue to Xendit' : 'Continue'}
          </button>
        )}
      </div>
      {confirmDialog}
    </div>
  )
}
