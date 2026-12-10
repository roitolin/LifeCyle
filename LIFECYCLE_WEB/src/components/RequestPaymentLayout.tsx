import { useId, type ReactNode } from 'react'
import { cashBookingPeso } from '@/utils/cashServiceBooking'
import './RequestPaymentActions.css'

type Props = {
  requestId: string
  shopName?: string | null
  productName?: string | null
  productImageUrl?: string | null
  variationName?: string | null
  packageItems?: string[] | null
  amounts: { label: string; value: number | string }[]
  due: { label: string; value: number | null }
  children: ReactNode
  action: ReactNode
}

export default function RequestPaymentLayout({
  requestId, shopName, productName, productImageUrl, variationName, packageItems, amounts, due, children, action,
}: Props) {
  const id = useId()
  const includedItems = Array.isArray(packageItems) ? packageItems : []
  const inclusions = [...new Set(includedItems.filter(item => typeof item === 'string').map(item => item.trim()).filter(Boolean))]

  return (
    <div className="request-payment-layout">
      <aside className="request-payment-summary" aria-labelledby={`${id}-summary`}>
        <h2 id={`${id}-summary`}>Order summary</h2>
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
          {amounts.map(({ label, value }) => (
            <div key={label}><dt>{label}</dt><dd>{typeof value === 'string' ? value : value ? cashBookingPeso.format(value) : '—'}</dd></div>
          ))}
          <div className="request-payment-due">
            <dt>{due.label}</dt>
            <dd>{due.value != null && Number.isFinite(due.value) ? cashBookingPeso.format(due.value) : '—'}</dd>
          </div>
        </dl>
      </aside>
      <section className="request-payment-booking" aria-labelledby={`${id}-booking`}>
        <h2 id={`${id}-booking`}>Booking</h2>
        <dl>
          <div><dt>Request</dt><dd>#{requestId.slice(0, 8).toUpperCase()}</dd></div>
          {shopName && <div><dt>Funeral shop</dt><dd>{shopName}</dd></div>}
        </dl>
      </section>
      <section className="request-payment-fields" aria-labelledby={`${id}-details`}>
        <h2 id={`${id}-details`}>Payment details</h2>
        {children}
      </section>
      {action && <div className="request-payment-actions">{action}</div>}
    </div>
  )
}
