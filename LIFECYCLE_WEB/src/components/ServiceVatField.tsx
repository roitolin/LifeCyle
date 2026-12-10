import { useId } from 'react'
import { SERVICE_VAT_HELP, SERVICE_VAT_LABEL } from '../../../shared/serviceRequestVat'
import './ServiceVatField.css'

type Props = {
  value: string
  onChange: (value: string) => void
  disabled: boolean
}

export default function ServiceVatField({ value, onChange, disabled }: Props) {
  const id = useId()
  return (
    <div className="service-vat-field">
      <label htmlFor={id}>{SERVICE_VAT_LABEL} (₱)</label>
      <input
        id={id}
        inputMode="decimal"
        aria-describedby={`${id}-help`}
        value={value}
        onChange={event => onChange(event.target.value)}
        disabled={disabled}
      />
      <small id={`${id}-help`}>{SERVICE_VAT_HELP}</small>
    </div>
  )
}
