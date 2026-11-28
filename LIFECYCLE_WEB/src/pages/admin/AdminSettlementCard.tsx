import { useEffect, useState, type FormEvent } from 'react'
import { PAYOUT_CHANNELS, type PayoutChannel } from './adminPayoutChannels'
import { getAdminSettlementAccounts, saveAdminSettlementAccount, type AdminSettlementAccount } from '@/utils/adminSettlementAccount'

type Draft = { accountHolder: string; accountNumber: string }
const mask = (value: string) => `•••• ${value.slice(-4)}`
const accountChannel = (channel: PayoutChannel) => channel.type === 'wallet' ? 'ewallet' : 'bank'

export default function AdminSettlementCard() {
  const [accounts, setAccounts] = useState<AdminSettlementAccount[] | null>(null)
  const [selected, setSelected] = useState<PayoutChannel | null>(null)
  const [draft, setDraft] = useState<Draft>({ accountHolder: '', accountNumber: '' })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [visibleAccountId, setVisibleAccountId] = useState<number | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    getAdminSettlementAccounts().then((saved) => { if (active) setAccounts(saved) })
      .catch(() => { if (active) setError('Unable to load the receiver accounts.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const findAccount = (channel: PayoutChannel) => accounts?.find(
    (account) => account.providerName === channel.label && account.channel === accountChannel(channel),
  )
  const selectedAccount = selected ? findAccount(selected) : undefined

  const openSetup = (channel: PayoutChannel) => {
    const account = findAccount(channel)
    setSelected(channel)
    setDraft({ accountHolder: account?.accountHolder ?? '', accountNumber: account?.accountNumber ?? '' })
    setVisibleAccountId(null)
    setError('')
  }
  const back = () => { setSelected(null); setError('') }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!selected || saving) return
    const accountHolder = draft.accountHolder.trim()
    const accountNumber = draft.accountNumber.trim().replace(/[\s-]+/g, '')
    if (accountHolder.length < 2 || accountHolder.length > 120 || !/^[0-9A-Za-z]{6,30}$/.test(accountNumber) || (selected.type === 'wallet' && !/^09\d{9}$/.test(accountNumber))) {
      setError(selected.type === 'wallet' ? 'Enter the registered name and an 11-digit mobile number beginning with 09.' : 'Enter the registered name and a valid bank account number.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const saved = await saveAdminSettlementAccount({
        channel: accountChannel(selected), providerName: selected.label, accountHolder, accountNumber,
      })
      setAccounts((previous) => [...(previous ?? []).filter((account) => account.id !== saved.id), saved]
        .sort((left, right) => left.id - right.id))
      setSelected(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save the receiver account.')
    } finally { setSaving(false) }
  }

  const logo = (channel: PayoutChannel) => channel.logoUrl
    ? <img src={channel.logoUrl} alt="" aria-hidden="true" />
    : <span aria-hidden="true">{channel.shortName}</span>

  return <section className="payments-settlement-card" aria-label="Platform receiver accounts">
    {selected ? <div className="payments-receiver-setup">
      <button type="button" className="payments-receiver-back" onClick={back} disabled={saving}>← Payout destinations</button>
      <div className="payments-receiver-panel">
        <header className="payments-receiver-setup-head">
          <span className="payments-receiver-logo">{logo(selected)}</span>
          <div><span>{selected.type === 'wallet' ? 'E-wallet receiver' : 'Bank receiver'}</span><h3>{selectedAccount ? 'Edit' : 'Add'} {selected.label}</h3></div>
        </header>
        <form className="payments-receiver-form" onSubmit={(event) => void submit(event)}>
          <div className="payments-receiver-readonly"><span>Selected destination</span><strong>{selected.label}</strong></div>
          <label><span>Registered account holder</span><input required maxLength={120} autoComplete="name" value={draft.accountHolder} placeholder={selected.type === 'wallet' ? 'Name registered to the wallet' : 'Name registered to the bank account'} onChange={(event) => setDraft({ ...draft, accountHolder: event.target.value })} /></label>
          <label><span>{selected.type === 'wallet' ? 'Registered mobile number' : 'Bank account number'}</span><input required inputMode="numeric" maxLength={30} autoComplete="off" value={draft.accountNumber} placeholder={selected.type === 'wallet' ? '09XXXXXXXXX' : 'Enter account number'} onChange={(event) => setDraft({ ...draft, accountNumber: event.target.value })} /><small>Enter the exact details registered with {selected.label}.</small></label>
          <div className="payments-receiver-notice"><strong>Xendit setup required</strong><span>To use this account for withdrawals, add it in your Xendit Dashboard.</span></div>
          {error ? <p className="auth-message auth-message-error" role="alert">{error}</p> : null}
          <footer><button type="button" className="ghost-btn" onClick={back} disabled={saving}>Cancel</button><button type="submit" className="solid-btn" disabled={saving}>{saving ? 'Saving...' : 'Save receiver account'}</button></footer>
        </form>
      </div>
    </div> : <>
      <header className="payments-receiver-heading"><h3>Platform receiver accounts</h3><p>Record one account per bank or wallet for LifeCycle withdrawals.</p></header>
      {loading ? <p className="payments-receiver-loading">Loading receiver accounts...</p> : null}
      {accounts && <>
        <div className="payments-receiver-summary"><div><span>Accounts recorded</span><strong>{accounts.length}</strong></div><div><span>Checkout</span><strong>Xendit</strong><small>Currently in Test Mode</small></div></div>
        <div className="payments-receiver-notice"><strong>Settlement setup</strong><span>Manage withdrawals and customer checkout methods in the <a href="https://dashboard.xendit.co/" target="_blank" rel="noopener noreferrer">Xendit Dashboard</a>.</span></div>
        <section className="payments-receiver-panel"><header><h4>Saved receiver accounts</h4></header>
          {accounts.length === 0 && <div className="payments-receiver-empty"><strong>No receiver accounts yet</strong><span>Choose GCash, Maya, or a Philippine bank below.</span></div>}
          {accounts.map((account) => {
            const channel = PAYOUT_CHANNELS.find((item) => item.label === account.providerName && accountChannel(item) === account.channel)
              ?? { code: String(account.id), label: account.providerName, type: account.channel === 'ewallet' ? 'wallet' : 'bank', shortName: account.providerName.slice(0, 2).toUpperCase(), logoUrl: '' }
            const visible = account.id === visibleAccountId
            const numberAction = visible ? 'Hide number' : 'Show number'
            return <div className="payments-receiver-saved" key={account.id}>
              <span className="payments-receiver-logo">{logo(channel)}</span>
              <div className="payments-receiver-saved-copy"><span>{account.channel === 'ewallet' ? 'E-wallet' : 'Philippine bank'}</span><strong>{account.providerName}</strong><p>{account.accountHolder}</p><small>{visible ? account.accountNumber : mask(account.accountNumber)}</small></div>
              <span className="payments-receiver-recorded">Recorded only</span>
              <div className="payments-receiver-saved-actions"><button type="button" aria-label={`${numberAction} for ${account.providerName}`} onClick={() => setVisibleAccountId(visible ? null : account.id)}>{numberAction}</button><button type="button" aria-label={`Edit ${account.providerName}`} onClick={() => openSetup(channel)}>Edit</button></div>
            </div>
          })}
        </section>
        <section className="payments-receiver-panel payments-receiver-methods"><header><h4>Add or edit a receiver account</h4></header>
          {(['wallet', 'bank'] as const).map((type) => <div className="payments-receiver-group" key={type}><span>{type === 'wallet' ? 'E-wallets' : 'Philippine banks'}</span>
            {PAYOUT_CHANNELS.filter((channel) => channel.type === type).map((channel) => {
              const account = findAccount(channel)
              return <button type="button" className="payments-receiver-row" key={channel.code} onClick={() => openSetup(channel)}>
                <span className="payments-receiver-logo">{logo(channel)}</span><span className="payments-receiver-row-copy"><strong>{channel.label}</strong>{account && <small>{account.accountHolder} · {mask(account.accountNumber)}</small>}</span><span className="payments-receiver-row-state">{account ? 'Edit' : 'Add'}</span><span aria-hidden="true">›</span>
              </button>
            })}</div>)}
        </section>
      </>}
      {error ? <p className="auth-message auth-message-error" role="alert">{error}</p> : null}
    </>}
  </section>
}
