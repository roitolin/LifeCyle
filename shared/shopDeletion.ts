export type ShopDeletionResult = {
  deleted: boolean
  blockers: {
    activeServices: number
    pendingCashBookings: number
    pendingPayments: number
    pendingWithdrawals: number
    withdrawableBalance: number
    prepaidCommissionBalance: number
  } | null
}

const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })

export function describeShopDeletionBlockers(blockers: ShopDeletionResult['blockers']): string[] {
  if (!blockers) return []
  const { activeServices, pendingCashBookings, pendingPayments, pendingWithdrawals, withdrawableBalance, prepaidCommissionBalance } = blockers
  return [
    activeServices > 0 && `Resolve ${activeServices} open service ${activeServices === 1 ? 'request' : 'requests'}.`,
    pendingCashBookings > 0 && `Settle ${pendingCashBookings} pending cash ${pendingCashBookings === 1 ? 'booking' : 'bookings'}.`,
    pendingPayments > 0 && `Wait for ${pendingPayments} shop ${pendingPayments === 1 ? 'payment' : 'payments'} to finish.`,
    pendingWithdrawals > 0 && `Wait for ${pendingWithdrawals} pending ${pendingWithdrawals === 1 ? 'withdrawal' : 'withdrawals'} to finish.`,
    withdrawableBalance > 0 && `Withdraw the remaining ${peso.format(withdrawableBalance)}.`,
    prepaidCommissionBalance > 0 && `Contact LifeCycle Support to settle ${peso.format(prepaidCommissionBalance)} in prepaid commission credit.`,
  ].filter((item): item is string => typeof item === 'string')
}
