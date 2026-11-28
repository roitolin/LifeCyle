import { supabase } from '@/lib/supabase'

export type AdminSettlementAccount = {
  id: number
  channel: 'bank' | 'ewallet'
  providerName: string
  accountHolder: string
  accountNumber: string
  updatedAt: string | null
}

const accountColumns = 'id, channel, provider_name, account_holder, account_number, updated_at'

function toAccount(row: {
  id: number
  channel: AdminSettlementAccount['channel']
  provider_name: string
  account_holder: string
  account_number: string
  updated_at: string | null
}): AdminSettlementAccount {
  return {
    id: row.id,
    channel: row.channel,
    providerName: row.provider_name,
    accountHolder: row.account_holder,
    accountNumber: row.account_number,
    updatedAt: row.updated_at,
  }
}

export async function getAdminSettlementAccounts(): Promise<AdminSettlementAccount[]> {
  const { data, error } = await supabase.from('admin_settlement_account')
    .select(accountColumns)
    .order('id')
  if (error) throw error
  return data.map(toAccount)
}

export async function saveAdminSettlementAccount(
  account: Omit<AdminSettlementAccount, 'id' | 'updatedAt'>,
): Promise<AdminSettlementAccount> {
  const { data: { user }, error: userError } = await supabase.auth.getUser()
  if (userError || !user) throw userError || new Error('Please sign in again.')
  const { data, error } = await supabase.from('admin_settlement_account').upsert({
    channel: account.channel,
    provider_name: account.providerName.trim(),
    account_holder: account.accountHolder.trim(),
    account_number: account.accountNumber.trim(),
    updated_at: new Date().toISOString(),
    updated_by: user.id,
  }, { onConflict: 'channel,provider_name' }).select(accountColumns).single()
  if (error) throw error
  return toAccount(data)
}
