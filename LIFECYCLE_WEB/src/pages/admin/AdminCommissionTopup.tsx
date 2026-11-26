import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

type Shop = { id: string; shopName: string | null }

export default function AdminCommissionTopup() {
  const [open, setOpen] = useState(false)
  const [shops, setShops] = useState<Shop[]>([])
  const [shopId, setShopId] = useState('')
  const [amount, setAmount] = useState('')
  const [reference, setReference] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!open) return
    let active = true
    void supabase.from('funeral_shops').select('id, shopName').order('shopName').then(({ data, error }) => {
      if (!active) return
      if (error) setMessage('Unable to load funeral shops.')
      else setShops(data ?? [])
    })
    return () => { active = false }
  }, [open])

  return (
    <details className="panel" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>Record a cash booking commission top-up</summary>
      <p className="panel-sub">Confirm the money cleared in the LifeCycle account before recording the transaction.</p>
      <form onSubmit={async event => {
        event.preventDefault()
        if (saving || !shopId || Number(amount) <= 0 || !reference.trim()) return
        setSaving(true)
        setMessage('')
        try {
          const result = await supabase.rpc('record_verified_commission_topup', {
            p_shop_id: shopId,
            p_amount: Number(amount),
            p_reference: reference.trim(),
          })
          if (result.error) throw result.error
          setMessage('Verified top-up recorded.')
          setAmount('')
          setReference('')
        } catch (error) {
          setMessage((error as { message?: string }).message || 'Unable to record the top-up.')
        } finally {
          setSaving(false)
        }
      }}>
        <label>Funeral shop <select value={shopId} onChange={event => setShopId(event.target.value)} required>
          <option value="">Select a shop</option>
          {shops.map(shop => <option key={shop.id} value={shop.id}>{shop.shopName || shop.id}</option>)}
        </select></label>
        <label>Amount (PHP) <input type="number" min="0.01" step="0.01" value={amount} onChange={event => setAmount(event.target.value)} required /></label>
        <label>Cleared transaction reference <input value={reference} onChange={event => setReference(event.target.value)} required minLength={3} maxLength={120} /></label>
        <button type="submit" disabled={saving}>{saving ? 'Recording…' : 'Record verified top-up'}</button>
        {message && <p role="status">{message}</p>}
      </form>
    </details>
  )
}
