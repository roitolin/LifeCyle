import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh'
import { useConfirmDialog } from '@/hooks/useConfirmDialog'
import {
  approveShopCashBalancePayment, balanceChannelLabel, canPayRemainingBalance, getBalanceReceiptUrl,
  loadBalancePayments, reviewBalancePayment, submitBalancePayment, submitOnlineBalancePayment, syncOnlineBalancePayment,
  type BalancePayment, type BalanceRequest,
} from '@/utils/remainingBalancePayments'
import RequestPaymentLayout from './RequestPaymentLayout'
import './RemainingBalancePaymentCard.css'
import { formatServiceVat, SERVICE_VAT_LABEL } from '../../../shared/serviceRequestVat'

type Props = { request: BalanceRequest; role?: 'customer' | 'shop'; checkoutPage?: boolean }

const SUBMITTED_METHOD_LABELS: Record<string, string> = {
  cash: 'Cash',
  wallet: 'Online · E-wallet',
  bank: 'Online · Bank transfer',
}

const peso = (value: number | string) => new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 2 }).format(Number(value))
const message = (error: unknown) => error && typeof error === 'object' && 'message' in error ? String(error.message) : 'Please try again.'
const timestamp = (value: string) => new Date(value).toLocaleString('en-PH', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
})

export default function RemainingBalancePaymentCard(props: Props) {
  return canPayRemainingBalance(props.request) ? <BalancePanel key={props.request.id} {...props} /> : null
}

function BalancePanel({ request, role = 'customer', checkoutPage = false }: Props) {
  const headingId = useId()
  const [payments, setPayments] = useState<BalancePayment[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'online' | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const loadLiveBalance = useRef<(() => Promise<void>) | null>(null)
  const checkoutOpenedRef = useRef(new URLSearchParams(window.location.search).get('xendit') === 'success')
  const [reason, setReason] = useState('')
  const [rejecting, setRejecting] = useState(false)
  const [viewerUrl, setViewerUrl] = useState('')
  const [receiptOpen, setReceiptOpen] = useState(false)
  const [openingReceipt, setOpeningReceipt] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const { openConfirm, confirmDialog } = useConfirmDialog()
  const { id: requestId } = request
  const checkoutStorageKey = `lifecycle-balance-checkout:${requestId}`
  const checkoutPath = `/user/requests/${requestId}/payment?balance=1`

  useEffect(() => {
    let active = true
    let sequence = 0
    const load = async (background = false) => {
      if (busyRef.current) return
      const version = ++sequence
      if (!background) {
        setLoading(true)
        setLoadError('')
      }
      try {
        const data = await loadBalancePayments(requestId)
        if (active && sequence === version) setPayments(data)
      } catch (error) { if (active && sequence === version) setLoadError(message(error)) }
      finally { if (active && sequence === version) setLoading(false) }
    }
    loadLiveBalance.current = () => load(true)
    const synchronizeAfterCheckout = async () => {
      let checkoutWasOpened = checkoutOpenedRef.current
      checkoutOpenedRef.current = false
      try {
        checkoutWasOpened ||= window.sessionStorage.getItem(checkoutStorageKey) === '1'
        if (checkoutWasOpened) window.sessionStorage.removeItem(checkoutStorageKey)
      } catch {
        // The restored page can still sync using the in-memory flag.
      }
      if (!checkoutWasOpened) {
        await load()
        return
      }

      try {
        await syncOnlineBalancePayment(requestId)
      } catch (error) {
        console.warn('Unable to sync remaining balance checkout:', error)
      }
      await load()
    }
    const onFocus = () => { if (!document.hidden) void synchronizeAfterCheckout() }
    void synchronizeAfterCheckout()
    window.addEventListener('focus', onFocus)
    window.addEventListener('pageshow', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      active = false
      loadLiveBalance.current = null
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('pageshow', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [checkoutStorageKey, requestId, refreshKey])

  useRealtimeRefresh([{ table: 'funeral_balance_payments', filter: `request_id=eq.${requestId}` }], () => loadLiveBalance.current?.(), Boolean(requestId) && !loading)

  useEffect(() => {
    const dialog = dialogRef.current
    if ((viewerUrl || receiptOpen) && dialog && !dialog.open) dialog.showModal()
    return () => { if (dialog?.open) dialog.close() }
  }, [viewerUrl, receiptOpen])

  const current = payments.find(payment => payment.status !== 'rejected')
  const latestRejection = !current ? payments[0] : undefined
  const paid = current?.status === 'verified'
  const providerBacked = Boolean(current?.provider_reference_id)
  const isShop = role === 'shop'
  const downpaymentAmount = Number(request.downpaymentAmountSnapshot ?? request.paymentAmount) || 0
  const remainingBalanceAmount = Number(request.remainingBalance) || 0
  const totalOrderAmount = Number(request.productFullPrice ?? request.productPrice) || (downpaymentAmount + remainingBalanceAmount)

  const formatPaymentType = (payment: BalancePayment) => {
    if (payment.method === 'cash') return 'Cash'
    if (payment.provider_reference_id) {
      const channel = payment.provider_payment_method
      return channel && channel !== 'ANY' ? `Online · ${balanceChannelLabel(channel)}` : 'Online payment'
    }
    const base = SUBMITTED_METHOD_LABELS[payment.method] || payment.method
    return payment.receiver_channel ? `${base} (${balanceChannelLabel(payment.receiver_channel)})` : base
  }

  const activityEvents = useMemo(() => {
    const events: { key: string; label: string; value: string }[] = []
    const chronological = [...payments].reverse()
    chronological.forEach(payment => {
      const paymentTypeLabel = formatPaymentType(payment)
      const amountNum = Number(payment.amount) || 0
      events.push({
        key: `${payment.id}-submitted`,
        label: `Remaining balance submitted · ${paymentTypeLabel}`,
        value: `Amount: ${peso(amountNum)} · ${timestamp(payment.submitted_at)}`,
      })
      if (payment.status === 'verified' && payment.reviewed_at) {
        const cumulativeTotal = downpaymentAmount + amountNum
        events.push({
          key: `${payment.id}-verified`,
          label: `Balance payment approved · ${paymentTypeLabel}`,
          value: `Shop received ${peso(amountNum)} · Total received: ${peso(cumulativeTotal)} of ${peso(totalOrderAmount)} · ${timestamp(payment.reviewed_at)}`,
        })
      } else if (payment.status === 'rejected' && payment.reviewed_at) {
        events.push({
          key: `${payment.id}-rejected`,
          label: `Remaining balance rejected (${paymentTypeLabel})${payment.rejection_reason ? `: ${payment.rejection_reason}` : ''}`,
          value: timestamp(payment.reviewed_at),
        })
      }
    })
    return events
  }, [payments, downpaymentAmount, totalOrderAmount])

  const openReceipt = async (path?: string | null, showSummary = true) => {
    if (openingReceipt) return
    setActionError('')
    if (path) {
      setOpeningReceipt(true)
      try {
        setViewerUrl(await getBalanceReceiptUrl(path))
        setReceiptOpen(showSummary)
      } catch (error) {
        setActionError(message(error))
      } finally {
        setOpeningReceipt(false)
      }
    } else {
      setViewerUrl('')
      setReceiptOpen(true)
    }
  }

  const submitCash = async () => {
    if (busyRef.current || current) return
    busyRef.current = true; setBusy(true); setActionError('')
    try {
      const saved = await submitBalancePayment({ requestId, method: 'cash' })
      setPayments(previous => [saved, ...previous])
    } catch (error) { setActionError(message(error)) }
    finally { busyRef.current = false; setBusy(false) }
  }

  const submitOnline = async () => {
    if (busyRef.current || paid || (current && !providerBacked)) return
    busyRef.current = true; setBusy(true); setActionError('')
    try {
      const saved = await submitOnlineBalancePayment({ requestId })
      if (saved.paid) {
        setRefreshKey(key => key + 1)
        return
      }
      if (!saved.checkoutUrl) throw new Error('Checkout link is unavailable.')
      checkoutOpenedRef.current = true
      try {
        window.sessionStorage.setItem(checkoutStorageKey, '1')
      } catch {
        // Storage may be unavailable in private browsing.
      }
      window.location.assign(saved.checkoutUrl)
    } catch (error) { setActionError(message(error)) }
    finally { busyRef.current = false; setBusy(false) }
  }

  const review = async (status: 'verified' | 'rejected') => {
    if (!isShop || !current || busyRef.current) return
    busyRef.current = true; setBusy(true); setActionError('')
    try {
      const saved = await reviewBalancePayment(current.id, status, reason)
      setPayments(previous => previous.map(payment => payment.id === saved.id ? saved : payment))
      setRejecting(false); setReason('')
    } catch (error) { setActionError(message(error)) }
    finally { busyRef.current = false; setBusy(false) }
  }

  const approveCashDirectly = async () => {
    if (!isShop || busyRef.current) return
    busyRef.current = true; setBusy(true); setActionError('')
    try {
      const saved = await approveShopCashBalancePayment(requestId)
      setPayments(previous => {
        const exists = previous.some(payment => payment.id === saved.id)
        return exists ? previous.map(payment => payment.id === saved.id ? saved : payment) : [saved, ...previous]
      })
    } catch (error) { setActionError(message(error)) }
    finally { busyRef.current = false; setBusy(false) }
  }

  const receiptRefText = current
    ? (current.reference_number || current.provider_reference_id || (current.method === 'cash' ? `#CASH-${current.id.slice(0, 8).toUpperCase()}` : `#BAL-${current.id.slice(0, 8).toUpperCase()}`))
    : ''

  if (checkoutPage) {
    const paymentPendingReview = current && !providerBacked && !paid
    const canCheckout = !loading && !loadError && !paid && !paymentPendingReview
    const choosingMethod = canCheckout && !current
    const payingCash = choosingMethod && paymentMethod === 'cash'
    const continuePayment = () => {
      if (payingCash) {
        openConfirm({
          title: 'Pay in cash?',
          message: `Pay ${peso(remainingBalanceAmount)} in cash at the shop.`,
          confirmLabel: 'Confirm',
          onConfirm: submitCash,
        })
      } else {
        void submitOnline()
      }
    }

    return (
      <RequestPaymentLayout
        requestId={requestId}
        shopName={request.shopName}
        productName={request.productName}
        productImageUrl={request.productImageUrl}
        variationName={request.variationName}
        packageItems={request.packageItems}
        amounts={[
          { label: 'Service price', value: totalOrderAmount },
          { label: SERVICE_VAT_LABEL, value: formatServiceVat(request.serviceVatAmount) },
          { label: 'Down payment paid', value: -downpaymentAmount },
        ]}
        due={{ label: 'Remaining balance due', value: paid ? 0 : remainingBalanceAmount }}
        action={canCheckout && (
          <button type="button" className="request-payment-submit" disabled={busy || (choosingMethod && !paymentMethod)} onClick={continuePayment}>
            {busy ? (payingCash ? 'Saving…' : 'Opening checkout…')
              : payingCash ? 'Confirm cash payment'
              : current ? 'Resume payment'
              : paymentMethod === 'online' ? 'Pay' : 'Continue'}
          </button>
        )}
      >
        {choosingMethod ? (
          <fieldset className="request-payment-methods" disabled={busy}>
            <legend>Payment method</legend>
            {(['cash', 'online'] as const).map(method => (
              <label key={method} className="request-payment-method">
                <input type="radio" name={`${headingId}-method`} checked={paymentMethod === method} onChange={() => {
                  setPaymentMethod(method)
                  setActionError('')
                }} />
                <strong>{method === 'cash' ? 'Cash' : 'Online payment'}</strong>
              </label>
            ))}
          </fieldset>
        ) : !loadError && (
          <div className="request-payment-heading" role="status">
            {loading ? <p>Checking payment status…</p> : (
              <>
                <h3>{paid ? 'Balance paid' : paymentPendingReview ? 'Awaiting shop confirmation' : 'Online payment'}</h3>
                <p>{paid ? 'Your remaining balance has been received.' : paymentPendingReview
                  ? 'The shop is reviewing your balance payment.' : 'Resume your online payment.'}</p>
              </>
            )}
          </div>
        )}
        {(loadError || actionError) && <p className="request-payment-error" role="alert">{loadError || actionError}</p>}
        {confirmDialog}
      </RequestPaymentLayout>
    )
  }

  return (
    <section className="rb-payment" aria-labelledby={headingId} aria-busy={loading || busy}>
      <header className="rbp-header">
        <div>
          <h2 id={headingId}>Remaining balance</h2>
        </div>
        <div className="rbp-header-right">
          <strong className={`rbp-amount${paid ? ' is-paid' : ''}`}>{peso(paid ? 0 : Number(request.remainingBalance))}</strong>
          <button type="button" className="rbp-refresh lc-refresh-button" aria-label="Refresh balance payment status" disabled={loading || busy} onClick={() => setRefreshKey(key => key + 1)}>↻</button>
        </div>
      </header>
      {loading ? <p className="rbp-muted" role="status">Loading…</p> : loadError ? <p className="rbp-error" role="alert">{loadError}</p> : current ? (
        <div className="rbp-stack">
          <dl className="rbp-details">
            <div><dt>Status</dt><dd className={paid ? 'is-paid' : 'is-pending'}>{paid ? 'Paid' : providerBacked ? 'Awaiting online payment confirmation' : 'Awaiting shop confirmation'}</dd></div>
            <div><dt>Payment type</dt><dd>{formatPaymentType(current)}</dd></div>
            <div><dt>{paid ? 'Amount received' : 'Amount submitted'}</dt><dd>{peso(current.amount)}</dd></div>
            <div><dt>Total received</dt><dd className={paid ? 'is-paid' : undefined}>{peso(downpaymentAmount + (paid ? Number(current.amount) : 0))} of {peso(totalOrderAmount)}</dd></div>
            <div><dt>Submitted</dt><dd>{timestamp(current.submitted_at)}</dd></div>
            {current.reviewed_at ? <div><dt>Confirmed</dt><dd>{timestamp(current.reviewed_at)}</dd></div> : null}
            {current.receiver_channel ? <div><dt>Account</dt><dd>{balanceChannelLabel(current.receiver_channel)} · {current.receiver_number}</dd></div> : null}
            {current.payer_name ? <div><dt>Sender</dt><dd>{current.payer_name}</dd></div> : null}
            <div><dt>Reference</dt><dd>{receiptRefText}</dd></div>
          </dl>
          <div className="rbp-actions">
            <button type="button" className="rbp-secondary" disabled={openingReceipt} onClick={() => void openReceipt(current.proof_image_path, true)}>
              {openingReceipt ? 'Opening…' : 'View balance receipt'}
            </button>
            {!isShop && !paid && providerBacked ? (
              <Link className="rbp-primary" to={checkoutPath}>Continue secure checkout</Link>
            ) : null}
            {isShop && !paid && !providerBacked ? (
              <>
                <button type="button" className="rbp-primary" disabled={busy} onClick={() => openConfirm({
                  title: current.method === 'cash' ? 'Approve cash payment?' : 'Confirm payment?',
                  message: `Confirm receiving ${peso(current.amount)}${current.method === 'cash' ? ' in cash' : ''}?`,
                  confirmLabel: current.method === 'cash' ? 'Approve' : 'Confirm', tone: 'success', onConfirm: () => review('verified'),
                })}>{busy ? 'Saving…' : current.method === 'cash' ? 'Approve cash payment' : 'Confirm payment'}</button>
                <button type="button" className="rbp-secondary" disabled={busy} aria-expanded={rejecting} onClick={() => setRejecting(value => !value)}>Reject</button>
              </>
            ) : null}
          </div>
          {isShop && !paid && !providerBacked && rejecting ? (
            <div className="rbp-stack">
              <label className="rbp-label">Reason for rejection<textarea className="rbp-input" value={reason} onChange={event => setReason(event.target.value)} minLength={3} maxLength={500} rows={2} disabled={busy} placeholder="Reason for rejection" /></label>
              <div className="rbp-actions">
                <button type="button" className="rbp-primary" disabled={busy || reason.trim().length < 3} onClick={() => void review('rejected')}>Send rejection</button>
              </div>
            </div>
          ) : null}
        </div>
      ) : isShop ? (
        <div className="rbp-stack">
          <dl className="rbp-details">
            <div><dt>Status</dt><dd>Unpaid</dd></div>
            <div><dt>Total received</dt><dd>{peso(downpaymentAmount)} of {peso(totalOrderAmount)}</dd></div>
          </dl>
          <div className="rbp-actions">
            <button type="button" className="rbp-primary" disabled={busy} onClick={() => openConfirm({
              title: 'Approve cash payment?',
              message: `Mark ${peso(Number(request.remainingBalance))} as paid in cash?`,
              confirmLabel: 'Approve', tone: 'success', onConfirm: approveCashDirectly,
            })}>{busy ? 'Saving…' : 'Approve cash payment'}</button>
          </div>
        </div>
      ) : (
        <div className="rbp-stack">
          {latestRejection?.status === 'rejected' ? <p className="rbp-error" role="status">Rejected: {latestRejection.rejection_reason}</p> : null}
          <div className="rbp-actions">
            <Link className="rbp-primary" to={checkoutPath}>Pay</Link>
          </div>
        </div>
      )}

      {!loading && activityEvents.length > 0 ? (
        <div className="rbp-activity">
          <h3 className="rbp-activity-title">Balance payment activity</h3>
          <div className="rbp-activity-list">
            {activityEvents.map(event => (
              <div key={event.key} className="rbp-activity-item">
                <strong>{event.label}</strong>
                <span>{event.value}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {actionError ? <p className="rbp-error" role="alert">{actionError}</p> : null}

      <dialog ref={dialogRef} className="rbp-viewer" aria-label="Balance payment receipt" onClose={() => { setViewerUrl(''); setReceiptOpen(false) }} onClick={event => { if (event.target === event.currentTarget) dialogRef.current?.close() }}>
        <div className="rbp-viewer-inner">
          <div className="rbp-viewer-handle" aria-hidden="true" />
          <div className="rbp-viewer-head">
            <div>
              <h3 className="rbp-receipt-title">{current && receiptOpen ? 'Balance Payment Receipt' : 'Uploaded Receipt'}</h3>
              {current && receiptOpen ? <p className="rbp-receipt-sub">{receiptRefText}</p> : null}
            </div>
            <button type="button" className="rbp-viewer-close" aria-label="Close receipt" onClick={() => dialogRef.current?.close()}>×</button>
          </div>

          {current && receiptOpen ? (
            <div className="rbp-receipt-summary">
              <div className="rbp-receipt-hero">
                <div>
                  <span>{paid ? 'Amount paid' : 'Amount submitted'}</span>
                  <strong>{peso(current.amount)}</strong>
                </div>
                <b className={`rbp-receipt-pill ${paid ? 'is-paid' : 'is-pending'}`}>
                  {paid ? 'Paid' : 'Awaiting confirmation'}
                </b>
              </div>
              <dl className="rbp-receipt-rows">
                <div><dt>Payment type</dt><dd>{formatPaymentType(current)}</dd></div>
                {current.payer_name ? <div><dt>Sender</dt><dd>{current.payer_name}</dd></div> : null}
                {current.receiver_channel ? <div><dt>Shop account</dt><dd>{balanceChannelLabel(current.receiver_channel)} · {current.receiver_number}</dd></div> : null}
                <div><dt>Submitted</dt><dd>{timestamp(current.submitted_at)}</dd></div>
                {current.reviewed_at ? <div><dt>Confirmed</dt><dd>{timestamp(current.reviewed_at)}</dd></div> : null}
                <div><dt>Total service price</dt><dd>{peso(totalOrderAmount)}</dd></div>
                {!isShop && <div><dt>{SERVICE_VAT_LABEL}</dt><dd>{formatServiceVat(request.serviceVatAmount)}</dd></div>}
                <div><dt>Downpayment paid</dt><dd>{peso(downpaymentAmount)}</dd></div>
                <div><dt>Remaining balance paid</dt><dd>{peso(current.amount)}</dd></div>
                <div><dt>Total received by shop</dt><dd className={paid ? 'is-paid' : undefined}>{peso(downpaymentAmount + (paid ? Number(current.amount) : 0))}</dd></div>
              </dl>
            </div>
          ) : null}

          {viewerUrl ? (
            <div className="rbp-viewer-image-wrap">
              <img src={viewerUrl} alt="Balance transfer receipt" />
            </div>
          ) : null}
        </div>
      </dialog>
      {confirmDialog}
    </section>
  )
}
