import { useEffect, useId, useState } from 'react'
import { formatServiceVat, SERVICE_VAT_LABEL, type ServiceVatAmount } from '../../../shared/serviceRequestVat'
import { useConfirmDialog } from '@/hooks/useConfirmDialog'
import {
  cancelUnpaidCashServiceBooking,
  cashBookingPeso,
  getCashServiceBooking,
  reserveCashServiceBooking,
  type CashServiceBooking,
} from '@/utils/cashServiceBooking'
import { startServiceOnlineCheckout, type ServicePaymentOption } from '@/utils/serviceXendit'
import RequestPaymentLayout from './RequestPaymentLayout'

type Props = {
  requestId: string
  productName?: string | null
  productImageUrl?: string | null
  variationName?: string | null
  packageItems?: string[] | null
  shopName?: string | null
  cashStatus?: 'reserved' | 'collected' | null
  total: number
  serviceVatAmount?: ServiceVatAmount
  downpayment?: number
  savedPaymentAmount?: number
  paymentNotice?: string | null
  onPaymentChanged: () => void
}

export default function RequestPaymentActions({
  requestId, productName, productImageUrl, variationName, packageItems, shopName, cashStatus,
  total, serviceVatAmount, downpayment = 0, savedPaymentAmount = 0, paymentNotice, onPaymentChanged,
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
    <RequestPaymentLayout
      requestId={requestId}
      shopName={shopName}
      productName={productName}
      productImageUrl={productImageUrl}
      variationName={variationName}
      packageItems={packageItems}
      amounts={[
        { label: 'Service price', value: servicePrice },
        { label: SERVICE_VAT_LABEL, value: formatServiceVat(serviceVatAmount) },
        ...(remainingBalance > 0 ? [{ label: 'Remaining balance', value: remainingBalance }] : []),
      ]}
      due={{
        label: isCashPayment ? 'Cash due' : isDownpayment ? 'Down payment due' : 'Total to pay',
        value: amount > 0 ? amount : null,
      }}
      action={reserved ? (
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
          {busy ? 'Please wait…' : method === 'cash' ? 'Confirm booking' : method === 'online' ? 'Pay' : 'Continue'}
        </button>
      )}
    >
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
      {confirmDialog}
    </RequestPaymentLayout>
  )
}
