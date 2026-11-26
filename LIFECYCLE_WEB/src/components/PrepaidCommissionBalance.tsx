import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { cashBookingPeso } from '@/utils/cashServiceBooking'

export default function PrepaidCommissionBalance() {
  const [balance, setBalance] = useState<number | null>(null)

  useEffect(() => {
    let active = true
    void supabase.rpc('get_prepaid_commission_balance').then(({ data, error }) => {
      if (active && !error) setBalance(Number(data))
    })
    return () => { active = false }
  }, [])

  if (balance == null) return null

  return (
    <section className="sr-card">
      <h2>Cash booking commission balance</h2>
      <p><strong>{cashBookingPeso.format(balance)}</strong> available for new cash bookings.</p>
      <p>Contact LifeCycle for top-up instructions. Your balance updates after LifeCycle verifies the transfer.</p>
    </section>
  )
}
