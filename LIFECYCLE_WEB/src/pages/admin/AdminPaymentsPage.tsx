import { useEffect, useState } from 'react'
import AdminCommissionTopup from './AdminCommissionTopup'
import { Link, useSearchParams } from 'react-router-dom'
import AttentionBadge from '@/components/AttentionBadge'
import AttentionRecord from '@/components/AttentionRecord'
import { useNotificationAttention } from '@/hooks/useNotificationAttention'
import { adminPaymentSection, adminPaymentRecordKeys, attentionLabel, attentionPage, notificationTarget, type AdminPaymentSection } from '@/utils/notificationAttention'
import { supabase } from '@/lib/supabase'
import { useAlertDialog } from '@/hooks/useAlertDialog'
import { useConfirmDialog } from '@/hooks/useConfirmDialog'
import { getPaymentSetting, savePaymentSetting } from '@/utils/paymentSettings'
import { getServiceVatRate, saveServiceVatRate, SERVICE_VAT_RATE_HELP } from '../../../../shared/serviceVatSettings'
import { addMonths, SUBSCRIPTION_MONTHS } from '@/utils/subscription'
import { buildCsv, csvTimestamp, dateStamp, downloadCsv } from '@/utils/exportCsv'
import { createNotification } from '@/utils/supabaseNotifications'
import { PAYOUT_CHANNEL_LOGOS } from '@/assets/paymentLogoAssets'
import AdminShopPaymentReceipt from './AdminShopPaymentReceipt'
import AdminCommissionsPanel from './AdminCommissionsPanel'
import AdminPaymentUpdates from './AdminPaymentUpdates'
import AdminSettlementCard from './AdminSettlementCard'
import './AdminPaymentsPage.css'

function formatUpdatedAt(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
}

function formatPeso(value: string): string {
  const parsed = Number(String(value).replace(/[^\d.]/g, ''))
  if (!Number.isFinite(parsed) || parsed <= 0) return '—'
  return `₱${parsed.toLocaleString('en-PH', { maximumFractionDigits: 2 })}`
}

export type PaymentSubmission = {
  id: string
  shopId: string
  payerName: string
  gcashName: string
  gcashNumber: string
  referenceNumber: string
  amount: number
  proofImageUrl: string | null
  status: string
  createdAt: string
  verifiedAt: string | null
  expiresAt: string | null
  rejectionReason: string | null
  shopName: string
  ownerEmail: string
  ownerFullName: string
  paymentProvider: 'manual' | 'legacy' | 'xendit'
  providerPaymentId: string | null
  providerPaymentMethod: string | null
}

function getSellerIdentity(entry: PaymentSubmission) {
  const primary = entry.payerName || entry.ownerFullName || entry.ownerEmail || '-'
  const primaryKey = primary.trim().toLowerCase()
  const secondary = [entry.ownerFullName, entry.ownerEmail].find(
    (value) => value && value.trim().toLowerCase() !== primaryKey,
  ) || ''

  return { primary, secondary }
}

function getPaymentMethodInfo(entry: PaymentSubmission) {
  const rawMethod = entry.providerPaymentMethod?.trim().toUpperCase() || ''
  const logo = (rawMethod && PAYOUT_CHANNEL_LOGOS[rawMethod])
    || (entry.gcashNumber || entry.gcashName ? PAYOUT_CHANNEL_LOGOS['PH_GCASH'] : null)

  let label = 'Online payment'
  if (rawMethod === 'PH_GCASH') label = 'GCash'
  else if (rawMethod === 'PH_MAYA') label = 'Maya'
  else if (rawMethod === 'PH_BDO') label = 'BDO'
  else if (rawMethod === 'PH_BPI') label = 'BPI'
  else if (rawMethod === 'PH_METROBANK') label = 'Metrobank'
  else if (rawMethod) label = rawMethod.replace(/^PH_/i, '').replace(/_/g, ' ')
  else if (entry.gcashNumber || entry.gcashName) label = 'GCash'
  else if (entry.paymentProvider === 'manual') label = 'Manual transfer'

  return { label, logo }
}

function getPaymentStatusInfo(status: string) {
  const s = String(status || '').toLowerCase()
  if (s === 'verified') return { label: 'Payment Confirmed', className: 'status-pill is-live' }
  if (s === 'rejected') return { label: 'Needs correction', className: 'status-pill is-empty' }
  return { label: 'Needs review', className: 'status-pill pending' }
}

function ServiceVatSettings() {
  const [rate, setRate] = useState('')
  const [savedRate, setSavedRate] = useState<string>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    getServiceVatRate(supabase).then(value => {
      setSavedRate(value)
      setRate(value)
    }).catch(() => setError('Unable to load the service VAT rate.'))
  }, [])

  const save = async () => {
    setSaving(true)
    setError('')
    try {
      const value = await saveServiceVatRate(supabase, rate)
      setSavedRate(value)
      setRate(value)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save the service VAT rate.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="payments-card">
      <div className="payments-card-head">
        <h3>Service VAT</h3>
        <p>{SERVICE_VAT_RATE_HELP}</p>
      </div>
      <form className="payments-form-grid" onSubmit={event => { event.preventDefault(); void save() }}>
        <div className="payments-field">
          <label htmlFor="service-vat-rate">VAT rate (%)</label>
          <div className="payments-field-input">
            <span className="payments-field-icon" aria-hidden="true">%</span>
            <input id="service-vat-rate" inputMode="decimal" value={rate}
              onChange={event => setRate(event.target.value)} disabled={savedRate === undefined || saving} />
          </div>
          {savedRate !== undefined && <span className="payments-field-hint" role="status">
            {savedRate === '' ? 'No rate set yet.' : `Current rate: ${savedRate}%`}
          </span>}
        </div>
        {error && <p className="auth-message auth-message-error" role="alert">{error}</p>}
        <button className="solid-btn" type="submit" disabled={savedRate === undefined || rate === savedRate || saving}>
          {saving ? 'Saving…' : 'Save VAT rate'}
        </button>
      </form>
    </section>
  )
}

export default function AdminPaymentsPage() {
  const { openAlert, alertDialog } = useAlertDialog()
  const { openConfirm, confirmDialog } = useConfirmDialog()
  const [feeAmount, setFeeAmount] = useState('')
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const [payments, setPayments] = useState<PaymentSubmission[]>([])
  const [paymentsLoading, setPaymentsLoading] = useState(true)
  const [payingId, setPayingId] = useState('')
  const [paymentsError, setPaymentsError] = useState('')
  const [showUnseenSubmissions, setShowUnseenSubmissions] = useState(false)
  const [rejectingPayment, setRejectingPayment] = useState<PaymentSubmission | null>(null)
  const [rejectionReason, setRejectionReason] = useState('')
  const [params, setParams] = useSearchParams()
  const { items, markSeen } = useNotificationAttention()
  const tabParam = params.get('tab')
  const activeTab = tabParam === 'commissions' || tabParam === 'setup' ? tabParam : 'submissions'
  const selectedPaymentId = params.get('paymentId')
  const selectedPayment = activeTab === 'submissions' ? payments.find(entry => entry.id === selectedPaymentId) : undefined
  const submissionKeys = adminPaymentRecordKeys('submissions')
  const submissionUpdates = items.filter(item => adminPaymentSection(item) === 'submissions')
  const setupUpdates = items.filter(item => adminPaymentSection(item) === 'setup')
  const commissionCount = items.filter(item => adminPaymentSection(item) === 'commissions').length
  const withdrawalCount = items.filter(item => attentionPage(item, true) === '/admin/payout-accounts').length
  const submissionIds = new Set(payments.map(entry => entry.id))
  const unseenSubmissionIds = new Set(submissionUpdates.map(item => notificationTarget(item, submissionKeys)))
  const unlinkedSubmissions = submissionUpdates.filter(item => !submissionIds.has(notificationTarget(item, submissionKeys) ?? ''))
  const visiblePayments = showUnseenSubmissions ? payments.filter(entry => unseenSubmissionIds.has(entry.id)) : payments

  const setActiveTab = (tab: AdminPaymentSection) => setParams({ tab })
  const setSelectedPayment = (payment: PaymentSubmission | null) => {
    if (!payment && !selectedPaymentId) return
    const next = new URLSearchParams(params)
    if (payment) next.set('paymentId', payment.id)
    else next.delete('paymentId')
    setParams(next, { replace: true })
  }
  const markSubmissionSeen = (id: string) => {
    markSeen(submissionUpdates.filter(item => notificationTarget(item, submissionKeys) === id).map(item => item.id))
  }

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const setting = await getPaymentSetting()
      setFeeAmount(setting.feeAmount > 0 ? String(setting.feeAmount) : '')
      setUpdatedAt(setting.updatedAt)
    } catch {
      setError('Unable to load the payment settings right now.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const loadSubmissions = async () => {
    setPaymentsLoading(true)
    setPaymentsError('')
    try {
      const { data, error: fetchError } = await supabase
        .from('shop_payments')
        .select(`
          *,
          users!shop_payments_shopId_fkey (
            email,
            "fullName",
            funeral_shops!funeral_shops_id_fkey ( shopName )
          )
        `)
        .order('createdAt', { ascending: false })

      if (fetchError) throw fetchError

      const list: PaymentSubmission[] = (data || []).map((row: any) => ({
        id: row.id,
        shopId: row.shopId || '',
        payerName: row.payerName || '',
        gcashName: row.gcashName || '',
        gcashNumber: row.gcashNumber || '',
        referenceNumber: row.referenceNumber || '',
        amount: Number(row.amount) || 0,
        proofImageUrl: row.proofImageUrl || null,
        status: row.status || 'pending',
        createdAt: row.createdAt || '',
        verifiedAt: row.verifiedAt || null,
        expiresAt: row.expiresAt || null,
        rejectionReason: row.rejectionReason || null,
        shopName: row.users?.funeral_shops?.shopName || '',
        ownerEmail: row.users?.email || '',
        ownerFullName: row.users?.fullName || '',
        paymentProvider: row.paymentProvider === 'xendit'
          ? 'xendit'
          : row.paymentProvider === 'manual'
            ? 'manual'
            : 'legacy',
        providerPaymentId: row.providerPaymentId || null,
        providerPaymentMethod: row.providerPaymentMethod || null,
      }))
      setPayments(list)
    } catch {
      setPaymentsError('Unable to load payment submissions right now.')
    } finally {
      setPaymentsLoading(false)
    }
  }

  useEffect(() => {
    void loadSubmissions()
  }, [])

  const exportPayments = () => {
    const csv = buildCsv(payments, [
      { header: 'Payment ID', value: (row) => row.id },
      { header: 'Shop Name', value: (row) => row.shopName || '' },
      { header: 'Owner Full Name', value: (row) => row.ownerFullName || '' },
      { header: 'Owner Email', value: (row) => row.ownerEmail || '' },
      { header: 'Payer Name', value: (row) => row.payerName || '' },
      { header: 'GCash Account Name', value: (row) => row.gcashName || '' },
      { header: 'GCash Number', value: (row) => row.gcashNumber || '' },
      { header: 'Reference Number', value: (row) => row.referenceNumber || '' },
      { header: 'Amount', value: (row) => row.amount || 0 },
      { header: 'Status', value: (row) => row.status || '' },
      { header: 'Rejection Reason', value: (row) => row.rejectionReason || '' },
      { header: 'Submitted At', value: (row) => csvTimestamp(row.createdAt || null) },
      { header: 'Verified At', value: (row) => csvTimestamp(row.verifiedAt || null) },
      { header: 'Expires At', value: (row) => csvTimestamp(row.expiresAt || null) },
    ])
    downloadCsv(`payments-${dateStamp()}.csv`, csv)
  }

  const setPaymentStatus = async (paymentId: string, nextStatus: 'verified' | 'rejected') => {
    const item = payments.find((entry) => entry.id === paymentId)
    if (nextStatus === 'rejected') {
      if (item) {
        setSelectedPayment(null)
        setRejectionReason('')
        setRejectingPayment(item)
      }
      return
    }
    setSelectedPayment(null)
    openConfirm({
      title: nextStatus === 'verified' ? 'Verify this payment?' : 'Reject this payment?',
      message: nextStatus === 'verified'
        ? `Verify the ₱${item?.amount ? Number(item.amount).toLocaleString('en-PH') : '—'} payment submitted by ${item?.payerName || item?.ownerEmail || 'this seller'}?`
        : `Reject the payment submitted by ${item?.payerName || item?.ownerEmail || 'this seller'}?`,
      details:
        nextStatus === 'verified'
          ? ['The payment will be marked verified.', 'The seller can then Go Live on their shop to start their 1 month of live access.']
          : ['The payment will be marked rejected.', 'The seller will be notified to resubmit.'],
      tone: nextStatus === 'verified' ? 'success' : 'danger',
      confirmLabel: nextStatus === 'verified' ? 'Verify Payment' : 'Reject Payment',
      cancelLabel: 'Cancel',
      onConfirm: async () => {
        setPayingId(paymentId)
        try {
          if (nextStatus === 'verified') {
            const now = new Date()
            const verifiedAt = now.toISOString()
            const expiresAt = addMonths(now, SUBSCRIPTION_MONTHS).toISOString()

            const { data: updatedPayment, error: updateError } = await supabase
              .from('shop_payments')
              .update({ status: nextStatus, verifiedAt, expiresAt, rejectionReason: null })
              .eq('id', paymentId)
              .eq('status', 'pending')
              .select('id')
              .maybeSingle()
            if (updateError) throw updateError
            if (!updatedPayment) throw new Error('This payment was already reviewed.')
          } else {
            const { error: updateError } = await supabase
              .from('shop_payments')
              .update({ status: nextStatus, verifiedAt: null, expiresAt: null })
              .eq('id', paymentId)
            if (updateError) throw updateError
          }
          markSubmissionSeen(paymentId)
          if (item?.shopId) {
            try {
              await createNotification({
                userId: item.shopId,
                type: 'shop_payment_verified',
                title: 'Registration Payment Verified',
                body: 'Your payment was verified. You can now make your shop live.',
                data: { paymentId },
              })
            } catch (notificationError) {
              console.warn('Payment verified, but the shop notification could not be created:', notificationError)
            }
          }
          await loadSubmissions()
        } catch (err: any) {
          setPaymentsError('Update failed: ' + (err?.message || 'Unknown error.'))
        } finally {
          setPayingId('')
        }
      },
    })
  }

  const confirmPaymentRejection = async () => {
    const item = rejectingPayment
    const reason = rejectionReason.trim()
    if (!item || payingId) return
    if (!reason) {
      openAlert({ title: 'Reason Required', message: 'Explain why this payment could not be verified.', tone: 'warning', okLabel: 'Got It' })
      return
    }

    setPayingId(item.id)
    try {
      const { data, error: updateError } = await supabase
        .from('shop_payments')
        .update({ status: 'rejected', rejectionReason: reason, verifiedAt: null, expiresAt: null })
        .eq('id', item.id)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle()
      if (updateError) throw updateError
      if (!data) throw new Error('This payment was already reviewed.')
      markSubmissionSeen(item.id)

      try {
        await createNotification({
          userId: item.shopId,
          type: 'shop_payment_rejected',
          title: 'Registration Payment Needs Review',
          body: `The admin could not verify your payment: ${reason}`,
          data: { paymentId: item.id, rejectionReason: reason },
        })
      } catch (notificationError) {
        console.warn('Payment rejected, but the shop notification could not be created:', notificationError)
      }
      setRejectingPayment(null)
      setRejectionReason('')
      await loadSubmissions()
    } catch (err: any) {
      setPaymentsError('Update failed: ' + (err?.message || 'Unknown error.'))
    } finally {
      setPayingId('')
    }
  }

  const handleDiscard = () => {
    if (saving) return
    void load()
  }

  const handleSave = async () => {
    if (saving) return

    const parsedFee = Number(String(feeAmount).replace(/[^\d.]/g, ''))
    if (!String(feeAmount).trim() || !Number.isFinite(parsedFee) || parsedFee <= 0) {
      openAlert({ title: 'Invalid Amount', message: 'Please enter a valid registration fee amount.', tone: 'warning', okLabel: 'Got It' })
      return
    }

    setSaving(true)
    setError('')
    try {
      await savePaymentSetting(parsedFee)

      setUpdatedAt(new Date().toISOString())

      openAlert({
        title: 'Settings Saved',
        message: 'Payment settings updated successfully.',
        tone: 'info',
        okLabel: 'Done',
      })
    } catch (err: any) {
      setError('Save failed: ' + (err?.message || 'Unknown error.'))
    } finally {
      setSaving(false)
    }
  }
  const pendingPaymentCount = payments.filter((entry) => entry.status === 'pending' && entry.paymentProvider === 'manual').length
  const verifiedPayments = payments.filter((entry) => entry.status === 'verified')
  const verifiedPaymentTotal = verifiedPayments.reduce((total, entry) => total + Number(entry.amount || 0), 0)

  return (
    <section className="panel payments-panel">
      <header className="payments-header">
        <div className="payments-header-text">
          <h2>Payments</h2>
          <p className="panel-sub">
            Review shop registration payments and manage platform subscription fees.
          </p>
        </div>
        <span className={`payments-status-pill${Number(feeAmount) > 0 ? ' is-live' : ' is-empty'}`}>
          <span className="payments-status-dot" aria-hidden="true" />
          {Number(feeAmount) > 0 ? 'Active' : 'Fee Required'}
        </span>
      </header>

      <div className="payments-tabs" role="tablist" aria-label="Payment sections">
        <button
          type="button"
          role="tab"
          aria-label={attentionLabel('Submissions', submissionUpdates.length)}
          aria-selected={activeTab === 'submissions'}
          className={`payments-tab${activeTab === 'submissions' ? ' is-active' : ''}`}
          onClick={() => setActiveTab('submissions')}
        >
          Submissions <AttentionBadge count={submissionUpdates.length} />
        </button>
        <button
          type="button"
          role="tab"
          aria-label={attentionLabel('Commissions', commissionCount)}
          aria-selected={activeTab === 'commissions'}
          className={`payments-tab${activeTab === 'commissions' ? ' is-active' : ''}`}
          onClick={() => setActiveTab('commissions')}
        >
          Commissions <AttentionBadge count={commissionCount} />
        </button>
        <button
          type="button"
          role="tab"
          aria-label={attentionLabel('Payment Setup', setupUpdates.length)}
          aria-selected={activeTab === 'setup'}
          className={activeTab === 'setup' ? 'payments-tab is-active' : 'payments-tab'}
          onClick={() => setActiveTab('setup')}
        >
          Payment Setup <AttentionBadge count={setupUpdates.length} />
        </button>
        <Link
          to="/admin/payout-accounts"
          aria-label={attentionLabel('Shop Withdrawal Accounts', withdrawalCount)}
          className="payments-tab"
          style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <span>Shop Withdrawal Accounts</span>
          <AttentionBadge count={withdrawalCount} />
        </Link>
      </div>

      {activeTab === 'commissions' ? (
        <>
          <AdminCommissionTopup />
          <AdminCommissionsPanel />
        </>
      ) : null}

      {activeTab === 'setup' ? (
        <>
          <AdminPaymentUpdates items={setupUpdates} />
          {loading ? <p className="panel-sub payments-loading">Loading payment settings...</p> : null}
          {error ? <p className="auth-message auth-message-error payments-error">{error}</p> : null}
        </>
      ) : null}

      {activeTab === 'setup' && !loading ? (
        <>
          <div className="payments-summary">
            <div className="payments-summary-item">
              <span className="payments-summary-label">Registration Fee</span>
              <strong className="payments-summary-value">{formatPeso(feeAmount)}</strong>
            </div>
            <div className="payments-summary-item">
              <span className="payments-summary-label">Last Updated</span>
              <strong className="payments-summary-value payments-summary-date">{formatUpdatedAt(updatedAt)}</strong>
            </div>
          </div>

          <div className="payments-grid">
            <section className="payments-card">
              <div className="payments-card-head">
                <h3>Registration Fee</h3>
                <p>The amount verified sellers must pay after their shop is approved.</p>
              </div>

              <div className="payments-form-grid">
                <div className="payments-field">
                  <label htmlFor="payments-fee">Registration Fee (₱) *</label>
                  <div className="payments-field-input">
                    <span className="payments-field-icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" width="17" height="17">
                        <line x1="12" y1="1" x2="12" y2="23" stroke="currentColor" strokeWidth="1.8" />
                        <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                      </svg>
                    </span>
                    <input
                      id="payments-fee"
                      type="text"
                      inputMode="decimal"
                      placeholder="e.g. 500"
                      value={feeAmount}
                      onChange={(event) => setFeeAmount(event.target.value)}
                    />
                  </div>
                  <span className="payments-field-hint">Partners pay this exact amount through secure online checkout.</span>
                </div>
              </div>
            </section>

            <section className="payments-card">
              <div className="payments-card-head">
                <h3>Payment Gateway</h3>
                <p>Registration and renewal payments are processed securely via online checkout.</p>
              </div>

              <div className="payments-gateway-status">
                <strong>Automated Checkout Active</strong>
                <p>Partners pay registration and renewal fees through secure online checkout. Payments and subscription terms are verified automatically.</p>
              </div>
            </section>
            <ServiceVatSettings />
            <AdminSettlementCard />
          </div>

          <footer className="payments-actions">
            <button type="button" className="ghost-btn" onClick={handleDiscard} disabled={saving}>
              Discard Changes
            </button>
            <button type="button" className="solid-btn" onClick={() => void handleSave()} disabled={saving}>
              {saving ? 'Saving...' : 'Save Fee'}
            </button>
          </footer>
        </>
      ) : null}

      {activeTab === 'submissions' ? (
        <section className="payments-submissions">
          <header className="payments-submissions-head">
            <div>
              <h3>Payment Submissions</h3>
              <p className="panel-sub">Review seller payments and verify them so the shop can go live.</p>
            </div>
            <button type="button" className="ghost-btn admin-export-btn" onClick={exportPayments}>
              Export CSV
            </button>
          </header>

          <div className="payments-submission-summary" aria-label="Payment submission summary">
            <article>
              <span>Needs review</span>
              <strong>{pendingPaymentCount}</strong>
            </article>
            <article>
              <span>Verified</span>
              <strong>{verifiedPayments.length}</strong>
            </article>
            <article>
              <span>Verified total</span>
              <strong>{verifiedPaymentTotal > 0 ? formatPeso(String(verifiedPaymentTotal)) : '—'}</strong>
            </article>
          </div>

          {paymentsLoading ? <p className="panel-sub payments-loading">Loading payment submissions...</p> : null}
          {paymentsError ? <p className="auth-message auth-message-error payments-error">{paymentsError}</p> : null}
          {!paymentsLoading && !paymentsError ? <AdminPaymentUpdates items={unlinkedSubmissions} /> : null}
          {(submissionUpdates.length > 0 || showUnseenSubmissions) && (
            <button type="button" className="ghost-btn table-action payments-unseen-filter" aria-pressed={showUnseenSubmissions} onClick={() => setShowUnseenSubmissions(value => !value)}>
              {showUnseenSubmissions ? 'Show all submissions' : 'Show unseen submissions'}
            </button>
          )}
          {!paymentsLoading && visiblePayments.length === 0 ? <p className="panel-sub">{showUnseenSubmissions ? 'No unseen submissions to show.' : 'No payment submissions yet.'}</p> : null}

          {!paymentsLoading && visiblePayments.length > 0 ? (
            <div className="table-wrap">
              <table className="request-table admin-responsive-table">
                <thead>
                  <tr>
                    <th>Seller</th>
                    <th>Shop</th>
                    <th>Method</th>
                    <th>Amount</th>
                    <th>Submitted</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visiblePayments.map((entry) => {
                    const busy = payingId === entry.id
                    const sellerIdentity = getSellerIdentity(entry)
                    const method = getPaymentMethodInfo(entry)
                    const statusInfo = getPaymentStatusInfo(entry.status)
                    return (
                      <tr key={entry.id}>
                        <td data-label="Seller">
                          {sellerIdentity.primary}
                          {sellerIdentity.secondary ? <div className="row-muted">{sellerIdentity.secondary}</div> : null}
                          <div className="row-muted">{entry.gcashNumber || ''}</div>
                        </td>
                        <td data-label="Shop">{entry.shopName || '-'}</td>
                        <td data-label="Method">
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            {method.logo ? (
                              <img
                                src={method.logo}
                                alt=""
                                style={{ height: 16, width: 'auto', objectFit: 'contain' }}
                              />
                            ) : null}
                            <span>{method.label}</span>
                          </span>
                        </td>
                        <td data-label="Amount">{entry.amount > 0 ? `₱${Number(entry.amount).toLocaleString('en-PH')}` : '—'}</td>
                        <td data-label="Submitted">{formatUpdatedAt(entry.createdAt)}</td>
                        <td data-label="Status">
                          <span className={statusInfo.className}>{statusInfo.label}</span>
                          <AttentionRecord admin markWhenVisible={false} pages={['/admin/payments']} paymentSection="submissions" target={entry.id} keys={submissionKeys} />
                        </td>
                        <td data-label="Actions">
                          <div className="request-actions">
                            <button
                              type="button"
                              className="ghost-btn table-action"
                              disabled={busy}
                              onClick={() => setSelectedPayment(entry)}
                            >
                              View receipt
                            </button>
                            {entry.status === 'pending' && entry.paymentProvider === 'manual' ? (
                              <>
                                <button
                                  type="button"
                                  className="ghost-btn table-action"
                                  disabled={busy}
                                  onClick={() => void setPaymentStatus(entry.id, 'verified')}
                                >
                                  Verify
                                </button>
                                <button
                                  type="button"
                                  className="ghost-btn table-action"
                                  disabled={busy}
                                  onClick={() => void setPaymentStatus(entry.id, 'rejected')}
                                >
                                  Reject
                                </button>
                              </>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      ) : null}

      {selectedPayment ? (
        <AdminShopPaymentReceipt
          payment={selectedPayment}
          busy={payingId === selectedPayment.id}
          onClose={() => setSelectedPayment(null)}
          onReject={() => void setPaymentStatus(selectedPayment.id, 'rejected')}
          onVerify={() => void setPaymentStatus(selectedPayment.id, 'verified')}
        />
      ) : null}

      {rejectingPayment ? (
        <div className="payments-modal-overlay" role="presentation" onClick={() => setRejectingPayment(null)}>
          <div
            className="payments-modal payments-reject-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="payments-reject-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="payments-modal-header">
              <div className="payments-modal-heading">
                <h3 id="payments-reject-title">Reject Payment</h3>
                <p>Explain what {rejectingPayment.shopName || 'the shop'} needs to correct.</p>
              </div>
              <button type="button" className="payments-modal-close" aria-label="Close" onClick={() => setRejectingPayment(null)}>×</button>
            </div>
            <div className="payments-modal-body">
              <label className="payments-reject-label" htmlFor="payments-rejection-reason">Reason for rejection *</label>
              <textarea
                id="payments-rejection-reason"
                className="payments-reject-reason"
                value={rejectionReason}
                onChange={(event) => setRejectionReason(event.target.value)}
                placeholder="Example: The reference number is not visible in the screenshot."
                rows={5}
                autoFocus
              />
              <p className="payments-reject-hint">This reason will be shown to the shop and included in its notification.</p>
            </div>
            <div className="payments-modal-footer">
              <button type="button" className="ghost-btn" onClick={() => setRejectingPayment(null)} disabled={Boolean(payingId)}>Cancel</button>
              <button
                type="button"
                className="solid-btn payments-reject-confirm"
                onClick={() => void confirmPaymentRejection()}
                disabled={!rejectionReason.trim() || Boolean(payingId)}
              >
                {payingId ? 'Rejecting...' : 'Reject & Notify Shop'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {alertDialog}
      {confirmDialog}
    </section>
  )
}
