import { supabase } from '@/lib/supabase'
import type { ServicePaymentOption } from '@/utils/serviceXendit'

export type CashServiceBooking = {
  available: boolean
  status?: 'reserved' | 'collected'
  amount?: number
  downpaymentAvailable?: boolean
  downpaymentAmount?: number | null
  paymentOption?: ServicePaymentOption
  receiptNumber?: string
}

export async function getCashServiceBooking(requestId: string) {
  const { data, error } = await supabase.rpc('get_cash_service_booking', { p_request_id: requestId })
  if (error) throw error
  return data as CashServiceBooking
}

export async function reserveCashServiceBooking(requestId: string, amount: number, paymentOption: ServicePaymentOption) {
  const { error } = await supabase.rpc('reserve_cash_service_booking', {
    p_request_id: requestId,
    p_expected_amount: amount,
    p_payment_option: paymentOption,
  })
  if (error) throw error
}

export async function recordCashServiceReceipt(requestId: string, receiptNumber: string) {
  const { error } = await supabase.rpc('record_cash_service_receipt', {
    p_request_id: requestId,
    p_receipt_number: receiptNumber,
  })
  if (error) throw error
}

export async function cancelUnpaidCashServiceBooking(requestId: string) {
  const { error } = await supabase.rpc('cancel_unpaid_cash_service_booking', { p_request_id: requestId })
  if (error) throw error
}

export const cashBookingPeso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })
