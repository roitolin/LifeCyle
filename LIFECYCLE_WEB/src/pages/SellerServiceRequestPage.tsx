import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import BrandLogo from '@/components/BrandLogo'
import DeathCertificateVaultCard from '@/components/DeathCertificateVaultCard'
import RemainingBalancePaymentCard from '@/components/RemainingBalancePaymentCard'
import ShopCashServiceBooking from '@/components/ShopCashServiceBooking'
import PageBackButton from '@/components/PageBackButton'
import { useAlertDialog } from '@/hooks/useAlertDialog'
import { useConfirmDialog } from '@/hooks/useConfirmDialog'
import { supabase } from '@/lib/supabase'
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh'
import { canPayRemainingBalance } from '@/utils/remainingBalancePayments'
import { acceptFuneralServiceRequest, isNewShopRequest, markShopRequestViewed, type ShopRequestViewState } from '@/utils/serviceRequestFlow'
import './SellerServiceRequestPage.css'

type ShopSummary = {
  id: string
  shopName: string
  serviceFeeAmount?: number | string | null
}

type ServiceRequest = ShopRequestViewState & {
  id: string
  shopId: string
  requesterId: string
  productId: string
  productName: string
  productPrice?: string | number | null
  productFullPrice?: string | number | null
  downpaymentAmountSnapshot?: string | number | null
  downpaymentPercentageSnapshot?: string | number | null
  paymentProvider?: string | null
  providerPaymentMethod?: string | null
  providerPaymentId?: string | null
  providerPaymentCompletedAt?: string | null
  productImageUrl?: string | null
  variationName?: string | null
  packageItems?: string[] | null
  requestType?: string | null
  customDesignNotes?: string | null
  referencePhotoUrl?: string | null
  deceasedFullName?: string | null
  deceasedDateOfBirth?: string | null
  deceasedDateOfPassing?: string | null
  deceasedAge?: number | null
  tributeMessage?: string | null
  contactNumber?: string | null
  status: string
  paymentAmount?: number | string | null
  paymentOption?: 'pending' | 'full' | 'downpayment' | null
  remainingBalance?: number | string | null
  paymentPayerName?: string | null
  paymentGcashName?: string | null
  paymentGcashNumber?: string | null
  paymentReferenceNumber?: string | null
  paymentProofImageUrl?: string | null
  paymentRejectionReason?: string | null
  paymentSubmittedAt?: string | null
  paymentVerifiedAt?: string | null
  cashBookingStatus?: 'reserved' | 'collected' | null
  completionProofImageUrl?: string | null
  shopMarkedCompletedAt?: string | null
  completionProofSeenAt?: string | null
  requesterName?: string | null
  familyCoordinatorName?: string | null
  wakeAddress?: string | null
  churchName?: string | null
  cemeteryName?: string | null
  wakeStartDate?: string | null
  wakeEndDate?: string | null
  burialTime?: string | null
  pickupAddress?: string | null
  memorialPhotoUrl?: string | null
  acceptedAt?: string | null
  declinedAt?: string | null
  cancelledAt?: string | null
  completedAt?: string | null
  shopRespondedAt?: string | null
  createdAt?: string | null
}

const STATUS_META: Record<string, { label: string; detail: string; tone: string }> = {
  pending_shop_acceptance: { label: 'Needs Response', detail: 'Review the request and respond to the family.', tone: 'warning' },
  accepted_by_shop: { label: 'Accepted', detail: 'This service request was accepted by your shop.', tone: 'neutral' },
  awaiting_payment: { label: 'Awaiting Payment', detail: 'The family can now view your payment instructions.', tone: 'neutral' },
  payment_submitted: { label: 'Payment Submitted', detail: 'Check the submitted payment details and proof.', tone: 'warning' },
  paid_waiting_for_split: { label: 'Payment Confirmed', detail: 'The family payment has been confirmed.', tone: 'success' },
  payment_verified: { label: 'Payment Confirmed', detail: 'Payment is verified. Complete the service when ready.', tone: 'success' },
  commission_failed: { label: 'Payout Review', detail: 'The family payment was received. The shop payout is under review.', tone: 'warning' },
  awaiting_customer_confirmation: { label: 'Awaiting Family Confirmation', detail: 'The completion proof was sent to the family.', tone: 'info' },
  completed: { label: 'Completed', detail: 'This service request has been completed.', tone: 'success' },
  declined_by_shop: { label: 'Declined', detail: 'The shop declined this request.', tone: 'danger' },
  cancelled: { label: 'Cancelled', detail: 'This request was cancelled.', tone: 'danger' },
  cancelled_by_requester: { label: 'Cancelled', detail: 'The family cancelled this request.', tone: 'danger' },
}

function titleCase(value: string | null | undefined) {
  if (!value) return 'Standard service'
  return value.replace(/_/g, ' ').replace(/\\b\\w/g, (letter) => letter.toUpperCase())
}

function formatPeso(value: number | string | null | undefined) {
  const amount = Number(String(value ?? '').replace(/[^\\d.]/g, ''))
  if (!Number.isFinite(amount) || amount <= 0) return '—'
  return `₱${new Intl.NumberFormat('en-PH', { maximumFractionDigits: 0 }).format(amount)}`
}

function formatTimestamp(value: string | null | undefined) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
}

function formatDate(value: string | null | undefined) {
  if (!value) return '—'
  const match = /^(\\d{4})-(\\d{2})-(\\d{2})/.exec(value)
  const date = match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })
}

function formatTime(value: string | null | undefined) {
  if (!value) return '—'
  const match = /^(\\d{1,2}):(\\d{2})/.exec(value)
  if (!match) return value
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour > 23 || minute > 59) return value
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour >= 12 ? 'PM' : 'AM'}`
}

function isCustomCasketRequest(request: ServiceRequest) {
  return request.requestType === 'custom_casket' || request.productId === 'custom_casket_design'
}

function formatPaymentChannelLabel(request: ServiceRequest) {
  const base = request.paymentOption === 'downpayment' ? 'Downpayment' : 'Full payment'
  if (request.providerPaymentMethod) {
    const channelMap: Record<string, string> = {
      PH_GCASH: 'GCash',
      PH_MAYA: 'Maya',
      PH_BDO: 'BDO',
      PH_BPI: 'BPI',
      PH_METROBANK: 'Metrobank',
      PH_LANDBANK: 'LandBank',
      PH_CHINABANK: 'Chinabank',
    }
    const raw = String(request.providerPaymentMethod).trim()
    const mapped = channelMap[raw.toUpperCase()] || raw.replace(/^PH_/i, '').replace(/_/g, ' ')
    return `${base} · ${mapped}`
  }
  if (request.paymentGcashNumber) return `${base} · GCash`
  if (request.paymentProvider === 'xendit' || request.providerPaymentId) return `${base} · Online payment`
  return base
}

function DetailList({ children }: { children: ReactNode }) {
  return <dl className="sr-detail-list">{children}</dl>
}

function DetailRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="sr-detail-row">
      <dt>{label}</dt>
      <dd>{value || 'Not provided'}</dd>
    </div>
  )
}

export default function SellerServiceRequestPage() {
  const { requestId = '' } = useParams()
  const navigate = useNavigate()
  const { openAlert, alertDialog } = useAlertDialog()
  const { openConfirm, confirmDialog } = useConfirmDialog()
  const proofInputRef = useRef<HTMLInputElement | null>(null)
  const [shop, setShop] = useState<ShopSummary | null>(null)
  const [request, setRequest] = useState<ServiceRequest | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionBusy, setActionBusy] = useState(false)
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null)
  const [proofFile, setProofFile] = useState<File | null>(null)
  const [proofPreview, setProofPreview] = useState<string | null>(null)
  const [paymentReceiptOpen, setPaymentReceiptOpen] = useState(false)
  const [customPrice, setCustomPrice] = useState('')
  const [rejectMode, setRejectMode] = useState(false)
  const [rejectionReason, setRejectionReason] = useState('')

  const openFamilyChat = useCallback(() => {
    const targetId = String(request?.requesterId || '').trim()
    if (!targetId) {
      openAlert({
        title: 'Chat unavailable',
        message: 'This request does not have a linked family account available to contact.',
        tone: 'warning',
        okLabel: 'Got it',
      })
      return
    }
    window.dispatchEvent(new CustomEvent('open-chat', { detail: { userId: targetId } }))
  }, [openAlert, request?.requesterId])

  const loadRequest = useCallback(async (background = false) => {
    if (!requestId) {
      setError('This service request does not have a valid request ID.')
      setLoading(false)
      return
    }

    if (!background) {
      setLoading(true)
      setError('')
    }
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const user = sessionData.session?.user
      if (!user) {
        navigate('/login', { replace: true })
        return
      }

      const [shopResult, requestResult] = await Promise.all([
        supabase
          .from('funeral_shops')
          .select('id, "shopName", "serviceFeeAmount"')
          .eq('id', user.id)
          .maybeSingle(),
        supabase
          .from('funeral_service_requests')
          .select('*')
          .eq('id', requestId)
          .eq('shopId', user.id)
          .maybeSingle(),
      ])

      if (shopResult.error) throw shopResult.error
      if (requestResult.error) throw requestResult.error
      setShop((shopResult.data as ShopSummary | null) ?? null)
      const nextRequest = requestResult.data as ServiceRequest | null
      setRequest(nextRequest)
      setError(nextRequest ? '' : 'This service request was not found or is not assigned to your shop.')
      if (nextRequest && isNewShopRequest(nextRequest)) {
        void markShopRequestViewed(nextRequest.id, user.id).catch(error => console.warn('Could not mark request as viewed:', error))
      }
    } catch (loadError: unknown) {
      if (!background) setError(loadError instanceof Error ? loadError.message : 'Unable to load this service request.')
    } finally {
      setLoading(false)
    }
  }, [navigate, requestId])

  useEffect(() => {
    void loadRequest()
  }, [loadRequest])

  useRealtimeRefresh([{ table: 'funeral_service_requests', filter: `id=eq.${requestId}` }], () => loadRequest(true), Boolean(requestId) && !loading)

  useEffect(() => {
    return () => {
      if (proofPreview) URL.revokeObjectURL(proofPreview)
    }
  }, [proofPreview])

  useEffect(() => {
    if (!paymentReceiptOpen && !lightboxUrl) return

    const previousOverflow = document.body.style.overflow
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (lightboxUrl) {
        setLightboxUrl(null)
      } else {
        setPaymentReceiptOpen(false)
      }
    }

    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [lightboxUrl, paymentReceiptOpen])

  const notifyRequester = async (config: { type: string; title: string; body: string }) => {
    if (!request) return
    const { data: sessionData } = await supabase.auth.getSession()
    await supabase.from('notifications').insert({
      userId: request.requesterId,
      type: config.type,
      title: config.title,
      body: config.body,
      data: { requestId: request.id, shopId: sessionData.session?.user.id },
      read: false,
    })
  }

  const updateRequestStatus = (nextStatus: 'accepted_by_shop' | 'declined_by_shop') => {
    if (!request || actionBusy) return
    const accepting = nextStatus === 'accepted_by_shop'
    const customRequest = isCustomCasketRequest(request)
    const serviceFee = Number(shop?.serviceFeeAmount) || 0
    const requestProductPrice = Number(request.productPrice) || 0
    const parsedCustomPrice = Number(customPrice.replace(/[^\d.]/g, ''))
    const enteredCustomPrice = Number.isFinite(parsedCustomPrice) && parsedCustomPrice > 0 ? parsedCustomPrice : 0
    const finalAmount = customRequest ? enteredCustomPrice : (requestProductPrice > 0 ? requestProductPrice : serviceFee)

    if (accepting && finalAmount <= 0) {
      openAlert({
        title: customRequest ? 'Custom casket price required' : 'Payment setup required',
        message: customRequest
          ? 'Enter the agreed custom casket price below. It will be saved only when you accept the request.'
          : 'Configure the casket product price or shop default amount before accepting this request.',
        tone: 'warning',
        okLabel: 'Got it',
      })
      return
    }

    openConfirm({
      title: accepting ? 'Accept this request?' : 'Decline this request?',
      message: accepting
        ? 'The family will receive your payment instructions immediately.'
        : 'The family will be notified that your shop cannot take this case.',
      details: accepting
        ? [
            `Payment amount: ${formatPeso(finalAmount)}. The customer can complete payment online.`,
            customRequest
              ? 'This custom design request will not change product stock.'
              : 'One item will be reserved from the product stock.',
          ]
        : ['No stock will be deducted.', 'You cannot process payment after declining the case.'],
      confirmLabel: accepting ? 'Accept request' : 'Decline request',
      cancelLabel: 'Keep reviewing',
      tone: accepting ? 'success' : 'danger',
      onConfirm: async () => {
        setActionBusy(true)
        try {
          if (accepting) {
            await acceptFuneralServiceRequest(request.id, customRequest ? finalAmount : undefined)
          } else {
            const respondedAt = new Date().toISOString()
            const { error: updateError } = await supabase
              .from('funeral_service_requests')
              .update({
                status: 'declined_by_shop',
                declinedAt: respondedAt,
                shopRespondedAt: respondedAt,
                updatedAt: respondedAt,
              })
              .eq('id', request.id)
              .eq('status', 'pending_shop_acceptance')
            if (updateError) throw updateError
          }

          try {
            await notifyRequester({
              type: accepting ? 'funeral_payment_ready' : 'funeral_request_updated',
              title: accepting ? 'Request Accepted - Payment Ready' : 'Request Declined',
              body: accepting
                ? `${shop?.shopName || 'The shop'} accepted your request. Please pay ${formatPeso(finalAmount)} using the payment options in your request.`
                : `${shop?.shopName || 'The shop'} declined your service request.`,
            })
          } catch {
            // A notification failure should not roll back the request update.
          }

          await loadRequest()
          openAlert({
            title: accepting ? 'Request accepted' : 'Request declined',
            message: accepting
              ? 'Payment instructions are now available to the family.'
              : 'The family has been notified of your response.',
            tone: 'info',
            okLabel: 'Done',
          })
        } catch (updateError: unknown) {
          openAlert({
            title: 'Update failed',
            message: updateError instanceof Error ? updateError.message : 'The request could not be updated.',
            tone: 'danger',
            okLabel: 'Dismiss',
          })
        } finally {
          setActionBusy(false)
        }
      },
    })
  }

  const updatePayment = async (outcome: 'verified' | 'rejected') => {
    if (!request || actionBusy) return
    const reason = rejectionReason.trim()
    if (outcome === 'rejected' && !reason) {
      openAlert({
        title: 'Reason required',
        message: 'Add a short reason so the family knows what to correct.',
        tone: 'warning',
        okLabel: 'Got it',
      })
      return
    }

    setActionBusy(true)
    try {
      const now = new Date().toISOString()
      const { error: updateError } = await supabase
        .from('funeral_service_requests')
        .update(
          outcome === 'verified'
            ? {
                status: 'payment_verified',
                paymentVerifiedAt: now,
                paymentRejectionReason: null,
                updatedAt: now,
              }
            : {
                status: 'awaiting_payment',
                paymentVerifiedAt: null,
                paymentRejectionReason: reason,
                updatedAt: now,
              },
        )
        .eq('id', request.id)
        .eq('status', 'payment_submitted')
      if (updateError) throw updateError

      try {
        await notifyRequester({
          type: 'funeral_payment_updated',
          title: outcome === 'verified' ? 'Payment Verified' : 'Payment Needs Review',
          body: outcome === 'verified'
            ? 'The shop verified your payment for this service request.'
            : `The shop could not verify your payment: ${reason}. Please correct it and resubmit.`,
        })
      } catch {
        // A notification failure should not roll back the payment update.
      }

      setRejectMode(false)
      setRejectionReason('')
      await loadRequest()
      openAlert({
        title: outcome === 'verified' ? 'Payment verified' : 'Payment returned',
        message: outcome === 'verified'
          ? 'The case can now move into service.'
          : 'The family can correct the payment details and submit again.',
        tone: 'info',
        okLabel: 'Done',
      })
    } catch (updateError: unknown) {
      openAlert({
        title: 'Payment update failed',
        message: updateError instanceof Error ? updateError.message : 'The payment status could not be updated.',
        tone: 'danger',
        okLabel: 'Dismiss',
      })
    } finally {
      setActionBusy(false)
    }
  }

  const handleProofChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      openAlert({
        title: 'Choose an image',
        message: 'Completion proof must be an image file.',
        tone: 'warning',
        okLabel: 'Got it',
      })
      event.target.value = ''
      return
    }
    if (file.size > 10 * 1024 * 1024) {
      openAlert({
        title: 'Image is too large',
        message: 'Choose a completion proof image smaller than 10 MB.',
        tone: 'warning',
        okLabel: 'Got it',
      })
      event.target.value = ''
      return
    }
    setProofFile(file)
    setProofPreview(URL.createObjectURL(file))
  }

  const clearProof = () => {
    setProofFile(null)
    setProofPreview(null)
    if (proofInputRef.current) proofInputRef.current.value = ''
  }

  const markServiceComplete = () => {
    if (!request || actionBusy) return
    if (!proofFile) {
      openAlert({
        title: 'Completion proof required',
        message: 'Attach a clear photo before sending the case to the family for confirmation.',
        tone: 'warning',
        okLabel: 'Got it',
      })
      return
    }

    openConfirm({
      title: 'Send for family confirmation?',
      message: 'The completion proof will be shared with the family for their review.',
      details: ['The case will remain open until the family confirms it as done.'],
      confirmLabel: 'Send completion',
      cancelLabel: 'Not yet',
      tone: 'success',
      onConfirm: async () => {
        setActionBusy(true)
        try {
          const { data: sessionData } = await supabase.auth.getSession()
          if (!sessionData.session?.user) throw new Error('Your session has expired. Please sign in again.')

          const extension = proofFile.name.split('.').pop() || 'jpg'
          const path = `completion-proof/request_${request.id}_${Date.now()}.${extension}`
          const { error: uploadError } = await supabase.storage
            .from('avatars')
            .upload(path, proofFile, { upsert: true })
          if (uploadError) throw uploadError
          const { data: publicUrlData } = supabase.storage.from('avatars').getPublicUrl(path)

          const now = new Date().toISOString()
          const { error: updateError } = await supabase
            .from('funeral_service_requests')
            .update({
              status: 'awaiting_customer_confirmation',
              completionProofImageUrl: publicUrlData.publicUrl,
              shopMarkedCompletedAt: now,
              completedAt: null,
              updatedAt: now,
            })
            .eq('id', request.id)
            .eq('status', 'payment_verified')
          if (updateError) throw updateError

          try {
            await notifyRequester({
              type: 'funeral_request_completed',
              title: 'Review Your Completion',
              body: `${shop?.shopName || 'The shop'} marked your request as delivered and attached a completion proof. Review it and confirm the request as done.`,
            })
          } catch {
            // A notification failure should not roll back the completion update.
          }

          clearProof()
          await loadRequest()
          openAlert({
            title: 'Sent for confirmation',
            message: 'The family can now review your completion proof and confirm the case as done.',
            tone: 'info',
            okLabel: 'Done',
          })
        } catch (completionError: unknown) {
          openAlert({
            title: 'Could not send completion',
            message: completionError instanceof Error ? completionError.message : 'Please try again.',
            tone: 'danger',
            okLabel: 'Dismiss',
          })
        } finally {
          setActionBusy(false)
        }
      },
    })
  }

  const timeline = useMemo(() => {
    if (!request) return []
    return [
      { label: 'Request created', value: request.createdAt },
      { label: 'Shop responded', value: request.shopRespondedAt },
      { label: 'Payment submitted', value: request.paymentSubmittedAt },
      { label: 'Payment verified', value: request.paymentVerifiedAt },
      { label: 'Sent for family confirmation', value: request.shopMarkedCompletedAt },
      { label: 'Case completed', value: request.completedAt },
      { label: 'Request declined', value: request.declinedAt },
      { label: 'Request cancelled', value: request.cancelledAt },
    ].filter((item): item is { label: string; value: string } => Boolean(item.value))
  }, [request])

  const pageTopbar = (
    <header className="sr-topbar">
      <div className="sr-brand-group">
        <BrandLogo to="/seller" compact />
        {shop && (
          <>
            <span className="sr-brand-divider" aria-hidden="true" />
            <span className="sr-shop-label">{shop.shopName || 'Shop Center'}</span>
          </>
        )}
      </div>
      <div className="page-back-row">
        <PageBackButton fallbackTo="/seller?tab=orders" />
      </div>
    </header>
  )

  if (loading || error || !request) {
    return (
      <div className="sr-page">
        {pageTopbar}
        <main className="sr-state">
          {loading ? (
            <>
              <span className="sr-spinner" aria-hidden="true" />
              <h1>Loading service request</h1>
              <p>Getting the latest request and payment information.</p>
            </>
          ) : (
            <>
              <span className="sr-state-icon" aria-hidden="true">!</span>
              <h1>Service request unavailable</h1>
              <p>{error || 'This service request could not be found.'}</p>
              <Link to="/seller?tab=orders" className="sr-button sr-button-primary">View service requests</Link>
            </>
          )}
        </main>
        {alertDialog}
        {confirmDialog}
      </div>
    )
  }

  const normalizedStatus = String(request.status || '').toLowerCase()
  const isDownpayment = String(request.paymentOption || '').toLowerCase() === 'downpayment'
  const baseMeta = STATUS_META[normalizedStatus] || {
    label: titleCase(normalizedStatus || 'pending'),
    detail: 'Review the latest information for this service request.',
    tone: 'neutral',
  }
  const meta = isDownpayment && ['paid_waiting_for_split', 'payment_verified'].includes(normalizedStatus)
    ? {
        ...baseMeta,
        label: 'Downpayment Confirmed',
      }
    : normalizedStatus === 'payment_submitted' && isDownpayment
      ? {
          ...baseMeta,
          label: 'Downpayment Submitted',
        }
      : baseMeta
  const hasSchedule = Boolean(
    request.wakeAddress || request.churchName || request.cemeteryName
    || request.wakeStartDate || request.wakeEndDate || request.burialTime || request.pickupAddress,
  )
  const hasPayment = Boolean(
    request.paymentAmount
    || request.paymentPayerName
    || request.paymentGcashName
    || request.paymentGcashNumber
    || request.paymentReferenceNumber
    || request.paymentProofImageUrl
    || request.paymentSubmittedAt
    || request.paymentVerifiedAt
    || canPayRemainingBalance(request),
  )
  const requestedServiceImage = isCustomCasketRequest(request)
    ? (request.referencePhotoUrl || request.productImageUrl)
    : request.productImageUrl
  const receiptMeta = ['payment_verified', 'awaiting_customer_confirmation', 'completed'].includes(normalizedStatus)
    ? {
        title: isDownpayment
          ? 'Downpayment Confirmed'
          : normalizedStatus === 'completed'
            ? 'Payment Complete'
            : 'Payment Confirmed',
        message: 'This family payment was reviewed and confirmed by the shop.',
        tone: 'verified',
      }
    : normalizedStatus === 'payment_submitted'
      ? {
          title: isDownpayment ? 'Downpayment under review' : 'Payment under review',
          message: 'Review the submitted payment information before verifying it.',
          tone: 'review',
        }
      : {
          title: 'Family payment',
          message: 'Review the available payment information for this request.',
          tone: 'default',
        }

  return (
    <div className="sr-page">
      {pageTopbar}

      <main className="sr-main">
        <section className="sr-case-header">
          <div>
            <span className="sr-document-kicker">LifeCycle Funeral Services</span>
            <h1>Service Request Record</h1>
            <p>Service request #{request.id.slice(0, 8).toUpperCase()} · Filed {formatTimestamp(request.createdAt)}</p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
            <div className={`sr-status sr-status-${meta.tone}`} role="status">
              <span aria-hidden="true" />
              <strong>{meta.label}</strong>
            </div>
            {isDownpayment && request.paymentVerifiedAt && normalizedStatus !== 'payment_verified' ? (
              <div className="sr-status sr-status-success" role="status">
                <span aria-hidden="true" />
                <strong>Downpayment Confirmed</strong>
              </div>
            ) : null}
          </div>
        </section>

        <div className='sr-layout'>
          <div className="sr-primary-column">
            <ShopCashServiceBooking key={request.id} requestId={request.id} requestStatus={`${normalizedStatus}:${request.cashBookingStatus ?? ''}`} onRecorded={() => void loadRequest(true)} />
            <section className="sr-card sr-product-card">
              <div className="sr-record-overview">
                {request.memorialPhotoUrl ? (
                  <button
                    type="button"
                    className="sr-deceased-photo"
                    onClick={() => setLightboxUrl(request.memorialPhotoUrl as string)}
                    aria-label="View deceased photo"
                  >
                    <img src={request.memorialPhotoUrl} alt={request.deceasedFullName || 'Deceased'} />
                  </button>
                ) : (
                  <div className="sr-deceased-photo sr-deceased-photo-empty" aria-label="No deceased photo provided">
                    <span>No photo</span>
                  </div>
                )}

                <div className="sr-record-person">
                  <span>Deceased</span>
                  <h2>{request.deceasedFullName || 'Name not provided'}</h2>
                  <dl>
                    {request.deceasedDateOfBirth ? <div><dt>Date of birth</dt><dd>{formatDate(request.deceasedDateOfBirth)}</dd></div> : null}
                    <div><dt>Date of passing</dt><dd>{formatDate(request.deceasedDateOfPassing)}</dd></div>
                    <div><dt>Age</dt><dd>{request.deceasedAge ?? 'Not provided'}</dd></div>
                  </dl>
                </div>

                <div className="sr-record-service">
                  <span>Requested service</span>
                  <div>
                    {requestedServiceImage ? (
                      <button
                        type="button"
                        onClick={() => setLightboxUrl(requestedServiceImage as string)}
                        aria-label="View requested service image"
                      >
                        <img src={requestedServiceImage} alt={isCustomCasketRequest(request) ? 'Custom casket reference' : ''} />
                      </button>
                    ) : null}
                    <div>
                      <strong>{request.productName || 'Custom casket service'}</strong>
                      <small>{request.variationName || titleCase(request.requestType)}</small>
                      {request.packageItems?.length ? <small>Packages: {request.packageItems.join(', ')}</small> : null}
                      {isCustomCasketRequest(request) && normalizedStatus === 'pending_shop_acceptance' ? (
                        <label className="sr-custom-price-editor" htmlFor="sr-custom-price">
                          <span>Price upon acceptance</span>
                          <div>
                            <span aria-hidden="true">₱</span>
                            <input
                              id="sr-custom-price"
                              type="number"
                              min="1"
                              max="999999999.99"
                              step="0.01"
                              inputMode="decimal"
                              placeholder="Enter price"
                              value={customPrice}
                              onChange={(event) => setCustomPrice(event.target.value)}
                            />
                          </div>
                          <small>Saved only when accepted</small>
                        </label>
                      ) : (
                        <b>{formatPeso(request.productFullPrice ?? request.productPrice ?? request.paymentAmount)}</b>
                      )}
                    </div>
                  </div>
                </div>
              </div>
              {request.customDesignNotes && (
                <div className="sr-note">
                  <span>Custom design notes</span>
                  <p>{request.customDesignNotes}</p>
                </div>
              )}
              {request.tributeMessage && (
                <div className="sr-note">
                  <span>Tribute message</span>
                  <p>{request.tributeMessage}</p>
                </div>
              )}
            </section>

            <div className="sr-card-grid">
              <section className="sr-card">
                <div className="sr-section-heading">
                  <h2>Family contact</h2>
                </div>
                <DetailList>
                  <DetailRow label="Requestor" value={request.familyCoordinatorName || request.requesterName || 'Not provided'} />
                  <DetailRow label="Contact number" value={request.contactNumber || 'Not provided'} />
                  <DetailRow label="Wake venue" value={request.wakeAddress || 'Not provided'} />
                </DetailList>
                <div className="sr-contact-actions" aria-label="Family contact actions">
                  <a
                    className={`sr-contact-action${request.contactNumber ? '' : ' is-disabled'}`}
                    href={request.contactNumber ? `tel:${request.contactNumber.replace(/[^\d+]/g, '')}` : undefined}
                    aria-disabled={!request.contactNumber}
                    onClick={event => { if (!request.contactNumber) event.preventDefault() }}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7A2 2 0 0 1 22 16.9Z" /></svg>
                    <span>Call family</span>
                  </a>
                  <button
                    type="button"
                    className={`sr-contact-action${request.requesterId ? '' : ' is-disabled'}`}
                    disabled={!request.requesterId}
                    onClick={openFamilyChat}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-8.8 8.5 9.2 9.2 0 0 1-4.1-1l-4.1 1 1.1-3.7A8.2 8.2 0 0 1 3 11.5 8.4 8.4 0 0 1 12 3a8.4 8.4 0 0 1 9 8.5Z" /><path d="M8 11.5h.01M12 11.5h.01M16 11.5h.01" /></svg>
                    <span>Chat with family</span>
                  </button>
                </div>
              </section>

              {hasSchedule && (
                <section className="sr-card">
                  <div className="sr-section-heading">
                    <h2>Schedule and logistics</h2>
                  </div>
                  <DetailList>
                    <DetailRow label="Church / chapel" value={request.churchName || 'Not provided'} />
                    <DetailRow label="Cemetery" value={request.cemeteryName || 'Not provided'} />
                    <DetailRow
                      label="Wake schedule"
                      value={request.wakeStartDate || request.wakeEndDate
                        ? `${formatDate(request.wakeStartDate)} to ${formatDate(request.wakeEndDate)}`
                        : 'Not provided'}
                    />
                    <DetailRow label="Burial time" value={formatTime(request.burialTime)} />
                    <DetailRow label="Pickup address" value={request.pickupAddress || 'Not provided'} />
                  </DetailList>
                </section>
              )}
            </div>

            {hasPayment && (() => {
              const totalServicePrice = request.productFullPrice ?? request.productPrice ?? request.paymentAmount
              const initialReceivedAmount = request.downpaymentAmountSnapshot ?? request.paymentAmount
              const isInitialConfirmed = Boolean(request.paymentVerifiedAt) || ['payment_verified', 'awaiting_customer_confirmation', 'completed'].includes(normalizedStatus)
              const paymentTypeLabel = formatPaymentChannelLabel(request)
              return (
                <section className="sr-card sr-payment-summary">
                  <div className="sr-section-heading">
                    <h2>Family payment</h2>
                  </div>
                  <dl>
                    <div><dt>Status</dt><dd>{receiptMeta.title}</dd></div>
                    <div><dt>Total service price</dt><dd>{formatPeso(totalServicePrice)}</dd></div>
                    <div><dt>Payment type</dt><dd>{paymentTypeLabel}</dd></div>
                    <div><dt>{request.paymentOption === 'downpayment' ? 'Downpayment received' : 'Amount received'}</dt><dd>{formatPeso(initialReceivedAmount)}</dd></div>
                    <div><dt>Reference number</dt><dd>{request.paymentReferenceNumber || request.providerPaymentId || `#PAY-${request.id.slice(0, 8).toUpperCase()}`}</dd></div>
                    <div><dt>{request.paymentVerifiedAt ? 'Confirmed' : 'Submitted'}</dt><dd>{formatTimestamp(request.paymentVerifiedAt || request.paymentSubmittedAt)}</dd></div>
                  </dl>
                  <button
                    type="button"
                    className="sr-view-receipt"
                    onClick={() => setPaymentReceiptOpen(true)}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z" /><path d="M9 8h6M9 12h6" /></svg>
                    View payment receipt
                  </button>
                  {(request.paymentSubmittedAt || request.paymentVerifiedAt) ? (
                    <div className="sr-payment-activity">
                      <h3>Payment activity</h3>
                      <div className="sr-payment-activity-list">
                        {request.paymentSubmittedAt ? (
                          <div>
                            <strong>{isDownpayment ? 'Downpayment submitted' : 'Payment submitted'} · {paymentTypeLabel}</strong>
                            <span>Amount: {formatPeso(initialReceivedAmount)} · {formatTimestamp(request.paymentSubmittedAt)}</span>
                          </div>
                        ) : null}
                        {isInitialConfirmed ? (
                          <div>
                            <strong>{isDownpayment ? 'Downpayment confirmed' : 'Payment confirmed'} · {paymentTypeLabel}</strong>
                            <span>Shop received {formatPeso(initialReceivedAmount)} · Total received: {formatPeso(initialReceivedAmount)} of {formatPeso(totalServicePrice)} · {formatTimestamp(request.paymentVerifiedAt || request.paymentSubmittedAt)}</span>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                  <RemainingBalancePaymentCard request={request} role="shop" />
                </section>
              )
            })()}

            {paymentReceiptOpen && hasPayment && (
              <div className="sr-receipt-modal-overlay" role="presentation" onClick={() => setPaymentReceiptOpen(false)}>
                <div
                  className="sr-receipt-modal"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="sr-payment-receipt-title"
                  onClick={(event) => event.stopPropagation()}
                >
                  <button
                    type="button"
                    className="sr-receipt-modal-close"
                    aria-label="Close payment receipt"
                    onClick={() => setPaymentReceiptOpen(false)}
                    autoFocus
                  >
                    ×
                  </button>
                  <section className="sr-payment-receipt">
                <div className={`sr-receipt-hero sr-receipt-hero-${receiptMeta.tone}`}>
                  <div className="sr-receipt-status-icon" aria-hidden="true">
                    {receiptMeta.tone === 'verified' ? (
                      <svg viewBox="0 0 24 24"><path d="m5 12 4 4L19 6" /></svg>
                    ) : (
                      <svg viewBox="0 0 24 24"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z" /><path d="M9 8h6M9 12h6" /></svg>
                    )}
                  </div>
                  <div className="sr-receipt-hero-copy">
                    <h2 id="sr-payment-receipt-title">{receiptMeta.title}</h2>
                    <p>{receiptMeta.message}</p>
                  </div>
                  <div className="sr-receipt-amount">
                    <span>{receiptMeta.tone === 'verified' ? 'Received' : 'Amount'}</span>
                    <strong>{formatPeso(request.downpaymentAmountSnapshot ?? request.paymentAmount)}</strong>
                  </div>
                </div>

                <div className="sr-receipt-body">
                  <section className="sr-receipt-section">
                    <h3>Order details</h3>
                    <dl className="sr-receipt-order-grid">
                      <div>
                        <dt>Order date</dt>
                        <dd>{formatTimestamp(request.paymentSubmittedAt || request.paymentVerifiedAt || request.createdAt)}</dd>
                      </div>
                      <div>
                        <dt>Order ID</dt>
                        <dd>#{request.id.slice(0, 10).toUpperCase()}</dd>
                      </div>
                      <div>
                        <dt>Service address</dt>
                        <dd>{request.wakeAddress || 'Not provided'}</dd>
                      </div>
                    </dl>
                  </section>

                  <section className="sr-receipt-service">
                    {requestedServiceImage ? (
                      <button
                        type="button"
                        className="sr-receipt-service-image"
                        onClick={() => setLightboxUrl(requestedServiceImage as string)}
                        aria-label="View service image"
                      >
                        <img src={requestedServiceImage} alt={isCustomCasketRequest(request) ? 'Custom casket reference' : ''} />
                      </button>
                    ) : (
                      <div className="sr-receipt-service-image sr-receipt-service-fallback" aria-hidden="true">LC</div>
                    )}
                    <div>
                      <strong>{request.productName || 'Funeral service'}</strong>
                      <span>{request.variationName || 'Service arrangement'}</span>
                      <span>{request.deceasedFullName || 'Family service'}</span>
                    </div>
                    <b>{formatPeso(request.productFullPrice ?? request.productPrice ?? request.paymentAmount)}</b>
                  </section>

                  <section className="sr-receipt-section sr-receipt-info">
                    <h3>Receipt information</h3>
                    <DetailList>
                      <DetailRow label="Payment type" value={formatPaymentChannelLabel(request)} />
                      <DetailRow label="Sender" value={request.paymentPayerName || request.familyCoordinatorName || 'Not provided'} />
                      {request.paymentGcashName ? <DetailRow label="Account name" value={request.paymentGcashName} /> : null}
                      {request.paymentGcashNumber ? <DetailRow label="Account number" value={request.paymentGcashNumber} /> : null}
                      <DetailRow label="Reference number" value={request.paymentReferenceNumber || request.providerPaymentId || `#PAY-${request.id.slice(0, 8).toUpperCase()}`} />
                      <DetailRow label="Total service price" value={formatPeso(request.productFullPrice ?? request.productPrice ?? request.paymentAmount)} />
                      <DetailRow label={request.paymentOption === 'downpayment' ? 'Downpayment received' : 'Amount received'} value={formatPeso(request.downpaymentAmountSnapshot ?? request.paymentAmount)} />
                      {request.paymentVerifiedAt && (
                        <DetailRow label="Verified" value={formatTimestamp(request.paymentVerifiedAt)} />
                      )}
                    </DetailList>
                  </section>

                  {request.paymentRejectionReason && (
                    <div className="sr-inline-alert sr-inline-alert-danger">
                      <strong>Previous review note</strong>
                      <p>{request.paymentRejectionReason}</p>
                    </div>
                  )}
                </div>
                  </section>
                </div>
              </div>
            )}
          </div>

          <aside className="sr-side-column">
            <section className="sr-card sr-action-card">
              <div className="sr-section-heading">
                <h2>
                  {['pending_shop_acceptance', 'payment_submitted', 'payment_verified'].includes(normalizedStatus)
                    ? 'Action required'
                    : 'Case status'}
                </h2>
              </div>
              <p className="sr-action-help">{meta.detail}</p>

              {normalizedStatus === 'pending_shop_acceptance' && (
                <div className="sr-action-stack">
                  <button
                    type="button"
                    className="sr-button sr-button-primary"
                    disabled={actionBusy}
                    onClick={() => updateRequestStatus('accepted_by_shop')}
                  >
                    Accept request
                  </button>
                  <button
                    type="button"
                    className="sr-button sr-button-danger-quiet"
                    disabled={actionBusy}
                    onClick={() => updateRequestStatus('declined_by_shop')}
                  >
                    Decline request
                  </button>
                </div>
              )}

              {normalizedStatus === 'payment_submitted' && (
                <div className="sr-action-stack">
                  <button
                    type="button"
                    className="sr-button sr-button-primary"
                    disabled={actionBusy}
                    onClick={() => {
                      openConfirm({
                        title: 'Verify this payment?',
                        message: 'Confirm that the amount, sender, and reference number match your payment record.',
                        confirmLabel: 'Verify payment',
                        cancelLabel: 'Review again',
                        tone: 'success',
                        onConfirm: () => updatePayment('verified'),
                      })
                    }}
                  >
                    Verify payment
                  </button>
                  {!rejectMode ? (
                    <button
                      type="button"
                      className="sr-button sr-button-secondary"
                      disabled={actionBusy}
                      onClick={() => setRejectMode(true)}
                    >
                      Payment needs correction
                    </button>
                  ) : (
                    <div className="sr-reject-form">
                      <label htmlFor="sr-rejection-reason">Reason for correction</label>
                      <textarea
                        id="sr-rejection-reason"
                        rows={3}
                        maxLength={300}
                        value={rejectionReason}
                        onChange={(event) => setRejectionReason(event.target.value)}
                        placeholder="Example: The reference number does not match our record."
                      />
                      <div>
                        <button
                          type="button"
                          className="sr-text-button"
                          onClick={() => {
                            setRejectMode(false)
                            setRejectionReason('')
                          }}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="sr-button sr-button-danger"
                          disabled={actionBusy || !rejectionReason.trim()}
                          onClick={() => void updatePayment('rejected')}
                        >
                          Return payment
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {normalizedStatus === 'payment_verified' && (
                <div className="sr-completion">
                  {proofPreview ? (
                    <div className="sr-upload-preview">
                      <button type="button" onClick={() => setLightboxUrl(proofPreview)}>
                        <img src={proofPreview} alt="Completion proof preview" />
                      </button>
                      <div>
                        <strong>{proofFile?.name}</strong>
                        <button type="button" onClick={clearProof}>Remove</button>
                      </div>
                    </div>
                  ) : (
                    <label className="sr-upload">
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0L7 9m5-5 5 5M5 20h14" /></svg>
                      <strong>Attach completion proof</strong>
                      <span>Image file, up to 10 MB</span>
                      <input
                        ref={proofInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleProofChange}
                      />
                    </label>
                  )}
                  <button
                    type="button"
                    className="sr-button sr-button-primary"
                    disabled={actionBusy || !proofFile}
                    onClick={markServiceComplete}
                  >
                    {actionBusy ? 'Sending…' : 'Send for family confirmation'}
                  </button>
                </div>
              )}

              {normalizedStatus === 'awaiting_customer_confirmation' && (
                <div className="sr-inline-alert sr-inline-alert-info">
                  <strong>{request.completionProofSeenAt ? 'Seen by the family' : 'Delivered to the family'}</strong>
                  <p>
                    {request.completionProofSeenAt
                      ? `The family viewed the proof on ${formatTimestamp(request.completionProofSeenAt)}.`
                      : 'The exact time will appear here after the family opens the proof.'}
                  </p>
                </div>
              )}

              {!['pending_shop_acceptance', 'payment_submitted', 'payment_verified', 'awaiting_customer_confirmation'].includes(normalizedStatus) && (
                <div className="sr-inline-alert">
                  <strong>No action required</strong>
                  <p>This case is currently {meta.label.toLowerCase()}.</p>
                </div>
              )}
            </section>

            {request.completionProofImageUrl && (
              <section className="sr-card">
                <div className="sr-section-heading">
                  <h2>Completion proof</h2>
                </div>
                <button
                  type="button"
                  className="sr-completion-proof"
                  onClick={() => setLightboxUrl(request.completionProofImageUrl as string)}
                >
                  <img src={request.completionProofImageUrl} alt="Completion proof" />
                  <span>Open full image</span>
                </button>
              </section>
            )}

            <DeathCertificateVaultCard serviceRequestId={request.id} role="shop" />

            <section className="sr-card">
              <div className="sr-section-heading">
                <h2>Activity</h2>
              </div>
              {timeline.length ? (
                <ol className="sr-timeline">
                  {timeline.map((item, index) => (
                    <li key={item.label} className={index === timeline.length - 1 ? 'current' : ''}>
                      <span aria-hidden="true" />
                      <div>
                        <strong>{item.label}</strong>
                        <time>{formatTimestamp(item.value)}</time>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="sr-empty-copy">No case activity has been recorded yet.</p>
              )}
            </section>
          </aside>
        </div>
      </main>

      {lightboxUrl && (
        <div className="sr-lightbox" role="presentation" onClick={() => setLightboxUrl(null)}>
          <button type="button" aria-label="Close image" onClick={() => setLightboxUrl(null)}>×</button>
          <img src={lightboxUrl} alt="Full-size case attachment" onClick={(event) => event.stopPropagation()} />
        </div>
      )}

      {alertDialog}
      {confirmDialog}
    </div>
  )
}
