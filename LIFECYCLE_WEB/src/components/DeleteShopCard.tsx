import { useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { describeShopDeletionBlockers, type ShopDeletionResult } from '../../../shared/shopDeletion'
import './DeleteShopCard.css'

export default function DeleteShopCard({ onDeleted }: { onDeleted: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [confirmation, setConfirmation] = useState('')
  const [blockers, setBlockers] = useState<string[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const checkShop = async (confirm = false) => {
    setBusy(true)
    setError('')
    setBlockers(null)
    try {
      const { data, error: requestError } = await supabase.rpc('shop_deletion', {
        p_confirmation: confirm ? 'DELETE' : null,
      })
      if (requestError) throw requestError
      const result = data as ShopDeletionResult | null
      if (result?.deleted) {
        dialog.current?.close()
        onDeleted()
        return
      }
      if (!result?.blockers) throw new Error('The shop status could not be checked.')
      const outstanding = describeShopDeletionBlockers(result.blockers)
      if (outstanding.length) setConfirmation('')
      setBlockers(outstanding)
    } catch {
      setError('The shop status could not be checked. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="sc-settings-panel sc-delete-shop">
      <header className="sc-settings-panel-header">
        <div>
          <h3>Delete Shop</h3>
          <p>Permanently remove your storefront and listings. LifeCycle keeps your personal account and transaction history.</p>
        </div>
        <button className="sc-delete-shop-danger" type="button" onClick={() => {
          setConfirmation('')
          dialog.current?.showModal()
          void checkShop()
        }}>Delete Shop</button>
      </header>
      <dialog
        ref={dialog}
        className="sc-delete-shop-dialog"
        aria-labelledby="delete-shop-title"
        onCancel={event => { if (busy) event.preventDefault() }}
      >
        <form onSubmit={event => {
          event.preventDefault()
          if (!busy && blockers?.length === 0 && confirmation === 'DELETE') void checkShop(true)
        }}>
          <h2 id="delete-shop-title">Delete Shop</h2>
          {busy && <p role="status">Checking your shop for outstanding activity…</p>}
          {error && <p role="alert" className="sc-delete-shop-error">{error}</p>}
          {!!blockers?.length && (
            <>
              <p>Complete these steps before you can delete your shop.</p>
              <ul>{blockers.map(blocker => <li key={blocker}>{blocker}</li>)}</ul>
            </>
          )}
          {blockers?.length === 0 && (
            <label>
              Type <strong>DELETE</strong> to permanently delete your storefront and listings.
              <input value={confirmation} onChange={event => setConfirmation(event.target.value)} autoComplete="off" spellCheck={false} />
            </label>
          )}
          <div className="sc-delete-shop-actions">
            <button type="button" onClick={() => dialog.current?.close()} disabled={busy}>Cancel</button>
            {(error || !!blockers?.length) && <button type="button" onClick={() => void checkShop()} disabled={busy}>Check again</button>}
            {blockers?.length === 0 && (
              <button type="submit" className="sc-delete-shop-danger" disabled={busy || confirmation !== 'DELETE'}>Delete Shop</button>
            )}
          </div>
        </form>
      </dialog>
    </section>
  )
}
