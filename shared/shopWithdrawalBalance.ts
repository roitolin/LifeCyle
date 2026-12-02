export const SHOP_DAILY_WITHDRAWAL_LIMIT = 100_000
export const SHOP_WITHDRAWAL_LIMIT_TEXT = 'One withdrawal per Philippine calendar day, up to ₱100,000.'
export const SHOP_WITHDRAWAL_ALREADY_REQUESTED = 'You already requested a withdrawal today. You can request another after midnight Philippine time.'

const philippineDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
})

export type ShopWithdrawalRecord = {
  id: string
  shopId: string
  amount: number | string
  channelCode: string
  accountName: string
  accountNumber: string
  referenceNo: string
  payoutId?: string | null
  status: string
  failureCode?: string | null
  createdAt?: string | null
  completedAt?: string | null
  withdrawalDay?: string | null
  providerStatus?: string | null
  confirmedAt?: string | null
}

type WithdrawalReceipt = {
  payoutId?: string | null
  referenceNo?: string | null
  payoutAmount?: number | string | null
  payoutStatus?: string | null
  withdrawalId?: string | null
  createdAt?: string | null
  withdrawalDay?: string | null
}

export function shopHasWithdrawalToday(withdrawals: ShopWithdrawalRecord[], now = new Date()) {
  const dateKey = (date: Date) => {
    const parts = philippineDate.formatToParts(date)
    return ['year', 'month', 'day'].map(part => parts.find(item => item.type === part)?.value).join('-')
  }
  const today = dateKey(now)
  return withdrawals.some(row => {
    if (row.withdrawalDay) return row.withdrawalDay === today
    const createdAt = row.createdAt ? new Date(row.createdAt) : null
    return createdAt !== null && !Number.isNaN(createdAt.valueOf()) && dateKey(createdAt) === today
  })
}

export function getShopWithdrawalStatusLabel(status?: string | null) {
  switch (String(status || '').toLowerCase()) {
    case 'transferred':
    case 'succeeded': return 'Transferred'
    case 'failed': return 'Failed'
    case 'cancelled':
    case 'canceled': return 'Canceled'
    case 'reversed': return 'Reversed'
    default: return 'In progress'
  }
}

export function withdrawalUsesBalance(status?: string | null) {
  return !['failed', 'cancelled', 'canceled', 'reversed'].includes(String(status ?? '').trim().toLowerCase())
}

export function createWithdrawalReceiptRecord(
  receipt: WithdrawalReceipt,
  shopId: string,
  requestedAmount: number,
  account: Pick<ShopWithdrawalRecord, 'channelCode' | 'accountName' | 'accountNumber'>,
): ShopWithdrawalRecord | null {
  const payoutId = receipt.payoutId?.trim() || null
  const referenceNo = receipt.referenceNo?.trim() || ''
  if (!payoutId && !referenceNo) return null

  const payoutAmount = Number(receipt.payoutAmount)
  const amount = Number.isFinite(payoutAmount) && payoutAmount > 0 ? payoutAmount : requestedAmount
  const status = receipt.payoutStatus?.trim().toLowerCase() || 'in_progress'
  return {
    id: receipt.withdrawalId || `receipt-${referenceNo || payoutId}`,
    shopId,
    amount,
    channelCode: account.channelCode,
    accountName: account.accountName,
    accountNumber: account.accountNumber,
    referenceNo,
    payoutId,
    status,
    createdAt: receipt.createdAt || new Date().toISOString(),
    withdrawalDay: receipt.withdrawalDay,
  }
}

export function isSameShopWithdrawal(first: ShopWithdrawalRecord, second: ShopWithdrawalRecord) {
  return first.shopId === second.shopId && (
    first.id === second.id
    || Boolean(first.referenceNo && first.referenceNo === second.referenceNo)
    || Boolean(first.payoutId && first.payoutId === second.payoutId)
  )
}

export function mergeShopWithdrawalRecords(recorded: ShopWithdrawalRecord[], receipts: ShopWithdrawalRecord[]) {
  return [...recorded, ...receipts.filter(receipt => !recorded.some(row => isSameShopWithdrawal(row, receipt)))]
}

export function calculateShopWithdrawalBalance<T extends { payoutId?: string | null; payoutStatus?: string | null }>(
  sales: T[],
  withdrawals: ShopWithdrawalRecord[],
  getPayoutAmount: (sale: T) => number,
) {
  const received = Math.round(sales.reduce((sum, sale) => sum + getPayoutAmount(sale), 0) * 100) / 100
  const activeWithdrawals = withdrawals.filter(row => withdrawalUsesBalance(row.status))
  const payoutIds = new Set(activeWithdrawals.map(row => row.payoutId).filter(Boolean))
  const legacyPaid = sales
    .filter(sale => sale.payoutId && !payoutIds.has(sale.payoutId) && withdrawalUsesBalance(sale.payoutStatus))
    .reduce((sum, sale) => sum + getPayoutAmount(sale), 0)
  const withdrawn = activeWithdrawals.reduce((sum, row) => sum + (Number(row.amount) || 0), 0) + legacyPaid
  const available = Math.max(0, Math.round((received - withdrawn) * 100) / 100)
  return { received, available }
}
