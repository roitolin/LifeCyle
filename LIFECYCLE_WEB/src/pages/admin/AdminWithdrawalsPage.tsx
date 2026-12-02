import { useCallback, useEffect, useRef, useState } from 'react'
import { useConfirmDialog } from '@/hooks/useConfirmDialog'
import { supabase } from '@/lib/supabase'
import { getShopWithdrawalStatusLabel } from '../../../../shared/shopWithdrawalBalance'
import './AdminPaymentsPage.css'
import './AdminOperations.css'
import './AdminPayoutAccountsPage.css'

type WithdrawalReview = {
  id: string
  shopName: string
  amount: number | string
  referenceNo: string
  payoutId: string | null
  status: string
  providerStatus: string | null
  createdAt: string
  confirmedAt: string | null
}

const pageSize = 50
const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })
const manilaDateTime = new Intl.DateTimeFormat('en-PH', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila',
})

export default function AdminWithdrawalsPage() {
  const [rows, setRows] = useState<WithdrawalReview[]>([])
  const [offset, setOffset] = useState(0)
  const [readyOnly, setReadyOnly] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)
  const { openConfirm, confirmDialog } = useConfirmDialog()

  const load = useCallback(async (background = false) => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    if (!background) setLoading(true)
    const { data, error } = await supabase.rpc('list_shop_withdrawal_reviews', {
      p_offset: offset,
      p_needs_review: readyOnly,
    }, { get: true }).abortSignal(controller.signal)
    if (controller.signal.aborted) return
    if (error) setError(`Withdrawals could not be loaded: ${error.message}`)
    else {
      setRows(data ?? [])
      setError('')
    }
    setLoading(false)
  }, [offset, readyOnly])

  useEffect(() => {
    void load()
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load(true)
    }, 20_000)
    return () => {
      window.clearInterval(interval)
      request.current?.abort()
    }
  }, [load])

  const confirmTransfer = (withdrawal: WithdrawalReview) => {
    openConfirm({
      title: 'Confirm this transfer?',
      message: `Confirm that ${peso.format(Number(withdrawal.amount))} was transferred to ${withdrawal.shopName}.`,
      details: [`Reference ${withdrawal.referenceNo}`],
      confirmLabel: 'Confirm transferred',
      pendingLabel: 'Confirming…',
      tone: 'success',
      onConfirm: async () => {
        const { data, error } = await supabase.rpc('confirm_shop_withdrawal', { p_withdrawal_id: withdrawal.id })
        if (error) throw new Error(error.message)
        setRows(current => readyOnly ? current.filter(row => row.id !== withdrawal.id) : current.map(row =>
          row.id === withdrawal.id ? { ...row, status: 'transferred', confirmedAt: data } : row,
        ))
        await load(true)
      },
    })
  }

  return (
    <section className="panel payments-panel payout-page-container">
      <header className="payments-header">
        <div className="payments-header-text">
          <h2>Withdrawals</h2>
          <p className="panel-sub">Review shop payouts and confirm successful transfers.</p>
        </div>
        <button type="button" className="ghost-btn" disabled={loading} onClick={() => void load()}>Refresh</button>
      </header>
      <label className="payout-ready-filter mb-4 flex items-center gap-2">
        <input type="checkbox" checked={readyOnly} onChange={event => {
          setReadyOnly(event.target.checked)
          setOffset(0)
        }} />
        Ready to confirm
      </label>
      {error && <p role="alert" className="panel-sub">{error}</p>}
      {loading ? <p role="status">Loading withdrawals…</p> : !error && rows.length === 0 ? (
        <p className="panel-sub">{readyOnly ? 'No transfers are ready to confirm.' : 'No withdrawals recorded.'}</p>
      ) : (
        <div className="table-wrap payout-table-wrap">
          <table className="request-table admin-responsive-table">
            <thead>
              <tr><th scope="col">Shop</th><th scope="col">Amount</th><th scope="col">Requested</th><th scope="col">Reference</th><th scope="col">Provider</th><th scope="col">Status</th><th scope="col">Action</th></tr>
            </thead>
            <tbody>
              {rows.slice(0, pageSize).map(row => (
                <tr key={row.id}>
                  <td data-label="Shop">{row.shopName}</td>
                  <td data-label="Amount">{peso.format(Number(row.amount))}</td>
                  <td data-label="Requested">{manilaDateTime.format(new Date(row.createdAt))}</td>
                  <td data-label="Reference"><span className="payout-primary">{row.referenceNo}</span>
                    {row.payoutId && <span className="payout-secondary">{row.payoutId}</span>}
                  </td>
                  <td data-label="Provider">{row.providerStatus === 'succeeded' ? 'Succeeded'
                    : row.providerStatus ? getShopWithdrawalStatusLabel(row.providerStatus) : '—'}</td>
                  <td data-label="Status"><span className={`payout-status ${row.status === 'transferred' ? 'verified' : row.status === 'in_progress' ? 'pending' : ''}`}>
                    {getShopWithdrawalStatusLabel(row.status)}
                  </span>
                    {row.confirmedAt && <span className="payout-verified-date">Confirmed {manilaDateTime.format(new Date(row.confirmedAt))}</span>}
                  </td>
                  <td data-label="Action">
                    {row.status === 'in_progress' && row.providerStatus === 'succeeded' ? (
                      <button type="button" className="ghost-btn table-action" onClick={() => confirmTransfer(row)}>
                        Confirm transferred
                      </button>
                    ) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(offset > 0 || rows.length > pageSize) && (
        <div className="payout-header-actions">
          <button type="button" className="ghost-btn" disabled={loading || offset === 0} onClick={() => setOffset(offset - pageSize)}>Previous</button>
          <button type="button" className="ghost-btn" disabled={loading || rows.length <= pageSize} onClick={() => setOffset(offset + pageSize)}>Next</button>
        </div>
      )}
      {confirmDialog}
    </section>
  )
}
