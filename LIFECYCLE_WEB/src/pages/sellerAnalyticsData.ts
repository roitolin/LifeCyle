export const SELLER_REQUEST_LIMIT = 250

export const sellerAnalyticsRanges = [
  { id: '7d', label: 'Last 7 days', days: 7, step: 1 },
  { id: '30d', label: 'Last 30 days', days: 30, step: 5 },
  { id: '90d', label: 'Last 90 days', days: 90, step: 15 },
  { id: '6m', label: 'Last 6 months', months: 6 },
] as const

export type SellerAnalyticsRange = (typeof sellerAnalyticsRanges)[number]

type AnalyticsRequest = {
  status: string
  createdAt?: string | null
  paymentAmount?: number | string | null
  paymentOption?: string | null
  downpaymentAmountSnapshot?: number | string | null
  productPrice?: string
  productId?: string | null
  productName?: string | null
  requestType?: string | null
}

export type SellerAnalyticsProduct = { id: string; name: string; stock: number; active: boolean }

const confirmedStatuses = new Set(['payment_verified', 'awaiting_customer_confirmation', 'completed'])
const acceptedStatuses = new Set(['accepted_by_shop', 'awaiting_payment', 'payment_submitted', ...confirmedStatuses])
const closedStatuses = new Set(['declined_by_shop', 'cancelled', 'cancelled_by_requester'])

export function isCustomCasketRequest(request: Pick<AnalyticsRequest, 'requestType' | 'productId'>) {
  return request.requestType === 'custom_casket' || request.productId === 'custom_casket_design'
}

export function getSellerRequestMetrics(request: AnalyticsRequest) {
  const status = String(request.status || '').trim().toLowerCase()
  const isDownpayment = request.paymentOption === 'downpayment'
  const amount = Number(request.paymentAmount ?? (isDownpayment ? request.downpaymentAmountSnapshot : request.productPrice))
  return {
    status,
    accepted: acceptedStatuses.has(status),
    completed: status === 'completed',
    confirmedValue: confirmedStatuses.has(status) && Number.isFinite(amount) && amount > 0 ? amount : 0,
  }
}

const monthLabel = new Intl.DateTimeFormat('en-PH', { month: 'short' })
const dayLabel = new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric' })

export function buildSellerAnalytics(requests: AnalyticsRequest[], range: SellerAnalyticsRange, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const periodStarts = 'months' in range
    ? Array.from({ length: range.months + 1 }, (_, index) =>
      new Date(today.getFullYear(), today.getMonth() - range.months + 1 + index, 1))
    : Array.from({ length: range.days / range.step + 1 }, (_, index) =>
      new Date(today.getFullYear(), today.getMonth(), today.getDate() - range.days + 1 + index * range.step))
  const label = 'months' in range ? monthLabel : dayLabel
  const trend = periodStarts.slice(0, -1).map(start => ({
    key: start.getTime(),
    label: label.format(start),
    cases: 0,
    accepted: 0,
    completed: 0,
    confirmedValue: 0,
  }))
  const outcomes = {
    completed: { label: 'Completed', count: 0, color: '#15803d' },
    active: { label: 'In progress', count: 0, color: '#365b87' },
    awaiting: { label: 'Awaiting acceptance', count: 0, color: '#d97706' },
    closed: { label: 'Declined or cancelled', count: 0, color: '#64748b' },
    other: { label: 'Other statuses', count: 0, color: '#94a3b8' },
  }
  let total = 0
  let accepted = 0
  let confirmedValue = 0
  let customRequests = 0
  const payments = {
    full: { count: 0, amount: 0 },
    downpayment: { count: 0, amount: 0 },
    other: { count: 0, amount: 0 },
  }
  const products = new Map<string, { name: string; requests: number; completed: number; confirmedValue: number }>()
  for (const request of requests) {
    if (!request.createdAt) continue
    const time = new Date(request.createdAt).getTime()
    if (!Number.isFinite(time) || time > now.getTime()) continue
    const index = trend.findIndex((period, position) => time >= period.key && time < periodStarts[position + 1].getTime())
    if (index === -1) continue
    const metrics = getSellerRequestMetrics(request)
    const period = trend[index]
    total += 1
    period.cases += 1
    confirmedValue += metrics.confirmedValue
    period.confirmedValue += metrics.confirmedValue
    if (metrics.accepted) {
      accepted += 1
      period.accepted += 1
    }
    if (metrics.confirmedValue > 0) {
      const option = request.paymentOption
      const payment = option === 'full' || option === 'downpayment' ? payments[option] : payments.other
      payment.count += 1
      payment.amount += metrics.confirmedValue
    }
    if (isCustomCasketRequest(request)) {
      customRequests += 1
    } else {
      const name = request.productName?.trim()
      if (name) {
        const key = request.productId || name
        const product = products.get(key) ?? { name, requests: 0, completed: 0, confirmedValue: 0 }
        product.requests += 1
        if (metrics.completed) product.completed += 1
        product.confirmedValue += metrics.confirmedValue
        products.set(key, product)
      }
    }
    if (metrics.completed) {
      outcomes.completed.count += 1
      period.completed += 1
    } else if (metrics.accepted) {
      outcomes.active.count += 1
    } else if (metrics.status === 'pending_shop_acceptance') {
      outcomes.awaiting.count += 1
    } else if (closedStatuses.has(metrics.status)) {
      outcomes.closed.count += 1
    } else {
      outcomes.other.count += 1
    }
  }

  const topProducts = Array.from(products, ([id, product]) => ({ id, ...product }))
    .sort((a, b) => b.requests - a.requests || b.completed - a.completed || a.name.localeCompare(b.name))
    .slice(0, 5)

  return {
    total,
    accepted,
    completed: outcomes.completed.count,
    acceptanceRate: total ? (accepted / total) * 100 : 0,
    confirmedValue,
    averageCaseValue: accepted ? confirmedValue / accepted : 0,
    customRequests,
    payments,
    topProducts,
    outcomes: Object.values(outcomes).filter(outcome => outcome.count > 0),
    trend,
  }
}

export function buildSellerInventory(products: SellerAnalyticsProduct[]) {
  const alerts = products.flatMap(product => {
    if (!product.active) return [{ ...product, status: 'Inactive' }]
    if (product.stock <= 0) return [{ ...product, status: 'Out of stock' }]
    if (product.stock <= 3) return [{ ...product, status: 'Low stock' }]
    return []
  })
  const lowStock = alerts.filter(product => product.status === 'Low stock').length
  const outOfStock = alerts.filter(product => product.status === 'Out of stock').length
  const inactive = alerts.length - lowStock - outOfStock
  return {
    lowStock, outOfStock, inactive,
    available: products.length - alerts.length + lowStock,
    alerts: alerts.sort((a, b) => Number(b.active) - Number(a.active) || a.stock - b.stock || a.name.localeCompare(b.name)).slice(0, 5),
  }
}
