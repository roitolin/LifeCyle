import { useMemo, useState } from 'react'
import AnalyticsDonutChart from '@/components/analytics/AnalyticsDonutChart'
import { lineCoordinates } from '@/components/analytics/analyticsChartUtils'
import { DashboardSkeleton } from '@/components/ContentSkeleton'
import { buildCsv, dateStamp, downloadCsv } from '@/utils/exportCsv'
import { buildSellerAnalytics, buildSellerInventory, SELLER_REQUEST_LIMIT, sellerAnalyticsRanges, type SellerAnalyticsProduct, type SellerAnalyticsRange } from './sellerAnalyticsData'
import '@/components/analytics/Analytics.css'

type SellerAnalyticsProps = {
  requests: Parameters<typeof buildSellerAnalytics>[0]
  products: SellerAnalyticsProduct[]
  openWork: { newRequests: number; unpaidOrders: number; paymentsToVerify: number; toProcessShipment: number; awaitingFamilyConfirmation: number }
  loading: boolean
  formatPeso: (value: number) => string
  onRefresh: () => void
  onReviewProducts: () => void
  onOpenCases: () => void
  onOpenPayments: (filter: 'all' | 'review') => void
}

export default function SellerAnalytics({
  requests, products, openWork, loading, formatPeso, onRefresh, onReviewProducts, onOpenCases, onOpenPayments,
}: SellerAnalyticsProps) {
  const [range, setRange] = useState<SellerAnalyticsRange>(sellerAnalyticsRanges[3])
  const analytics = useMemo(() => buildSellerAnalytics(requests, range), [requests, range])
  const inventory = useMemo(() => buildSellerInventory(products), [products])
  const paymentBreakdown = [
    { label: 'Full payments', ...analytics.payments.full },
    { label: 'Downpayments', ...analytics.payments.downpayment },
    { label: 'Other confirmed payments', ...analytics.payments.other },
  ].filter(payment => payment.count > 0)
  const maxCases = Math.max(4, Math.ceil(Math.max(...analytics.trend.map(period => period.cases)) / 4) * 4)
  const receivedPoints = lineCoordinates(analytics.trend.map(period => period.cases), maxCases)
  const completedPoints = lineCoordinates(analytics.trend.map(period => period.completed), maxCases)
  const receivedLine = receivedPoints.map(point => `${point.x},${point.y}`).join(' ')
  const completedLine = completedPoints.map(point => `${point.x},${point.y}`).join(' ')

  const exportAnalytics = () => {
    const csv = buildCsv(analytics.trend, [
      { header: 'Period', value: row => row.label },
      { header: 'Requests received', value: row => row.cases },
      { header: 'Completed requests', value: row => row.completed },
      { header: 'Confirmed payments (PHP)', value: row => row.confirmedValue },
      { header: 'Accepted requests', value: row => row.accepted },
    ])
    downloadCsv(`shop-analytics-${range.id}-${dateStamp()}.csv`, csv)
  }

  return (
    <section className="analytics-page seller-analytics-page lc-page-enter">
      <header className="analytics-header">
        <div>
          <h2>Analytics</h2>
          <p>Service requests, confirmed payments, and product inventory.</p>
        </div>
        <div className="analytics-actions">
          <label className="analytics-range">
            <span>Date range</span>
            <select value={range.id} onChange={event => {
              const selected = sellerAnalyticsRanges.find(option => option.id === event.target.value)
              if (selected) setRange(selected)
            }}>
              {sellerAnalyticsRanges.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select>
          </label>
          <button type="button" className="analytics-button secondary lc-refresh-button" onClick={onRefresh} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          <button type="button" className="analytics-button primary" onClick={exportAnalytics} disabled={loading || analytics.total === 0}>
            Export CSV
          </button>
        </div>
      </header>

      {loading ? <DashboardSkeleton kind="analytics" /> : (
        <div>
          {requests.length >= SELLER_REQUEST_LIMIT && <p className="analytics-empty">Based on the latest {SELLER_REQUEST_LIMIT} service requests.</p>}
          <div className="analytics-kpis">
            <article><span>Confirmed payments</span><strong title={formatPeso(analytics.confirmedValue)}>{formatPeso(analytics.confirmedValue)}</strong><small>For requests in this period</small></article>
            <article><span>Accepted requests</span><strong>{analytics.accepted}</strong><small>{analytics.acceptanceRate.toFixed(1)}% acceptance rate</small></article>
            <article><span>Completed requests</span><strong>{analytics.completed}</strong><small>Of requests received</small></article>
            <article>
              <span>Service requests</span><strong>{analytics.total}</strong>
              <small>{analytics.customRequests} custom casket · {analytics.total - analytics.customRequests} other</small>
            </article>
          </div>

          <div className="analytics-grid analytics-grid-main">
            <article className="analytics-card analytics-trend-card">
              <div className="analytics-card-head">
                <h3>Service request trend</h3>
                <div className="analytics-legend" aria-label="Chart legend">
                  <span><i className="requests" />Received</span>
                  <span><i className="completed" />Completed</span>
                </div>
              </div>
              {analytics.total > 0 ? (
                <div className="analytics-chart" role="img" aria-label={`${analytics.total} requests received, ${analytics.completed} completed. ${range.label}.`}>
                  <div className="analytics-chart-layout">
                    <div className="analytics-y-axis" aria-hidden="true">
                      {[4, 3, 2, 1, 0].map(mark => <span key={mark}>{maxCases * mark / 4}</span>)}
                    </div>
                    <div className="analytics-chart-main">
                      <svg viewBox="0 0 720 190" preserveAspectRatio="none" aria-hidden="true">
                        {[16, 55.5, 95, 134.5, 174].map(y => <line key={y} x1="22" x2="698" y1={y} y2={y} className="grid-line" />)}
                        <polygon points={`22,174 ${receivedLine} 698,174`} className="trend-area" />
                        <polyline points={receivedLine} className="trend-line requests" />
                        <polyline points={completedLine} className="trend-line completed" />
                        {receivedPoints.map((point, index) => (
                          <circle key={analytics.trend[index].key} cx={point.x} cy={point.y} r="3.2" className="trend-point requests">
                            <title>{analytics.trend[index].label} · {point.value} received</title>
                          </circle>
                        ))}
                      </svg>
                      <div className="analytics-axis-labels" aria-hidden="true">
                        {analytics.trend.map(period => <span key={period.key}>{period.label}</span>)}
                      </div>
                    </div>
                  </div>
                </div>
              ) : <p className="analytics-empty">No service requests in this period.</p>}
            </article>

            <article className="analytics-card analytics-status-card">
              <div className="analytics-card-head"><h3>Request outcomes</h3></div>
              <div className={analytics.total ? 'analytics-donut-layout' : 'analytics-empty-chart'}>
                <AnalyticsDonutChart
                  segments={analytics.outcomes.map(outcome => ({ ...outcome, value: outcome.count }))}
                  total={analytics.total}
                  centreLabel="requests"
                  ariaLabel={analytics.total ? 'Request outcomes' : 'No request outcomes'}
                />
                {analytics.total ? (
                  <div className="analytics-pie-legend">
                    {analytics.outcomes.map(outcome => (
                      <div key={outcome.label}>
                        <i style={{ backgroundColor: outcome.color }} />
                        <span title={outcome.label}>{outcome.label}</span>
                        <strong>{outcome.count}</strong>
                        <small>{Math.round(outcome.count / analytics.total * 100)}%</small>
                      </div>
                    ))}
                  </div>
                ) : <p>No outcomes in this period.</p>}
              </div>
            </article>
          </div>

          <div className="analytics-grid analytics-grid-bottom">
            <article className="analytics-card">
              <div className="analytics-card-head"><h3>Activity by period</h3></div>
              <div className="analytics-table-wrap">
                <table className="analytics-table">
                  <thead><tr><th scope="col">Period</th><th scope="col">Received</th><th scope="col">Accepted</th><th scope="col">Completed</th></tr></thead>
                  <tbody>
                    {analytics.trend.map(period => (
                      <tr key={period.key}><th scope="row">{period.label}</th><td>{period.cases}</td><td>{period.accepted}</td><td>{period.completed}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>

            <article className="analytics-card">
              <div className="analytics-card-head"><h3>Payment breakdown</h3></div>
              <dl className="analytics-finance-list">
                <div><dt>Confirmed payments</dt><dd>{formatPeso(analytics.confirmedValue)}</dd></div>
                {paymentBreakdown.map(payment => (
                  <div key={payment.label}><dt>{payment.label} ({payment.count})</dt><dd>{formatPeso(payment.amount)}</dd></div>
                ))}
                <div><dt>Average per accepted request</dt><dd>{formatPeso(analytics.averageCaseValue)}</dd></div>
              </dl>
              <button type="button" className="analytics-button secondary seller-analytics-review" onClick={() => onOpenPayments('all')}>Open Family Payments</button>
            </article>

            <article className="analytics-card">
              <div className="analytics-card-head"><h3>Open work</h3><span className="analytics-card-note">Current queue</span></div>
              <dl className="analytics-finance-list">
                <div><dt>Awaiting shop acceptance</dt><dd>{openWork.newRequests}</dd></div>
                <div><dt>Awaiting payment</dt><dd>{openWork.unpaidOrders}</dd></div>
                <div>
                  <dt>{openWork.paymentsToVerify > 0 ? (
                    <button type="button" className="seller-analytics-text-button" onClick={() => onOpenPayments('review')}>Payments to verify</button>
                  ) : 'Payments to verify'}</dt>
                  <dd>{openWork.paymentsToVerify}</dd>
                </div>
                <div><dt>Payment verified</dt><dd>{openWork.toProcessShipment}</dd></div>
                <div><dt>Awaiting family confirmation</dt><dd>{openWork.awaitingFamilyConfirmation}</dd></div>
              </dl>
              <button type="button" className="analytics-button secondary seller-analytics-review" onClick={onOpenCases}>View service requests</button>
            </article>
          </div>

          <div className="analytics-grid seller-analytics-catalog">
            <article className="analytics-card">
              <div className="analytics-card-head"><h3>Most requested products</h3><span className="analytics-card-note">Top 5</span></div>
              {analytics.topProducts.length ? (
                <div className="analytics-table-wrap">
                  <table className="analytics-table">
                    <thead><tr><th scope="col">Product</th><th scope="col">Requests</th><th scope="col">Completed</th><th scope="col">Confirmed payments</th></tr></thead>
                    <tbody>
                      {analytics.topProducts.map(product => (
                        <tr key={product.id}>
                          <th scope="row">{product.name}</th><td>{product.requests}</td>
                          <td>{product.completed}</td><td>{formatPeso(product.confirmedValue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p className="analytics-empty">No product requests in this period.</p>}
            </article>

            <article className="analytics-card">
              <div className="analytics-card-head"><h3>Inventory</h3><span className="analytics-card-note">Current stock</span></div>
              <dl className="analytics-finance-list">
                <div><dt>Available listings</dt><dd>{inventory.available}</dd></div>
                <div><dt>Low stock</dt><dd>{inventory.lowStock}</dd></div>
                <div><dt>Out of stock</dt><dd>{inventory.outOfStock}</dd></div>
                <div><dt>Inactive listings</dt><dd>{inventory.inactive}</dd></div>
              </dl>
              {inventory.alerts.length > 0 && (
                <ul className="seller-analytics-stock" aria-label="Products needing attention">
                  {inventory.alerts.map(product => (
                    <li key={product.id}>
                      <span>{product.name}</span>
                      <small>{product.status === 'Low stock' ? `${product.stock} left` : product.status}</small>
                    </li>
                  ))}
                </ul>
              )}
              <button type="button" className="analytics-button secondary seller-analytics-review" onClick={onReviewProducts}>Review products</button>
            </article>
          </div>
        </div>
      )}
    </section>
  )
}
