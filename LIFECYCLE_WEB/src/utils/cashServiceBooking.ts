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

export type CashCommissionDeduction = {
  request_id: string
  commission: number | string
  payment_option: ServicePaymentOption
  receipt_number: string
  collected_at: string
}

export async function listCashCommissionDeductions(shopId: string) {
  const pageSize = 500
  const deductions = new Map<string, CashCommissionDeduction>()
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await supabase.from('cash_service_bookings')
      .select('request_id,commission,payment_option,receipt_number,collected_at')
      .eq('shop_id', shopId)
      .eq('status', 'collected')
      .order('collected_at', { ascending: false })
      .order('request_id')
      .range(start, start + pageSize - 1)
    if (error) throw error
    const page = (data ?? []) as CashCommissionDeduction[]
    for (const deduction of page) deductions.set(deduction.request_id, deduction)
    if (page.length < pageSize) return [...deductions.values()]
  }
}

export async function claimCashDeductionNotice(shopId: string) {
  const { data, error } = await supabase.rpc('claim_cash_deduction_notice', { p_shop_id: shopId })
  if (error) throw error
  return Number(data) || 0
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
