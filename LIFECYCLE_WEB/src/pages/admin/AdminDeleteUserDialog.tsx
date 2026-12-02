import { useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'

type Props = {
  userId: string
  accountLabel: string
  onClose: () => void
  onDeleted: () => void
}

export default function AdminDeleteUserDialog({ userId, accountLabel, onClose, onDeleted }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const submitting = useRef(false)
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  const close = () => {
    if (submitting.current) return
    dialogRef.current?.close()
    onClose()
  }

  const deleteAccount = async () => {
    if (submitting.current || confirmation !== 'DELETE') return
    submitting.current = true
    setBusy(true)
    setError('')

    try {
      const { data, error: requestError } = await supabase.rpc('admin_delete_account', {
        p_user_id: userId,
        p_confirmation: confirmation,
      })
      if (requestError) {
        const showMessage = ['42501', '22023', 'P0001', 'P0002'].includes(requestError.code)
        setError(showMessage ? requestError.message : 'Could not delete this account. Try again.')
      } else if (data === true) {
        dialogRef.current?.close()
        onDeleted()
      } else {
        setError('Could not verify the account deletion. Try again.')
      }
    } catch {
      setError('Could not delete this account. Try again.')
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="admin-user-dialog"
      aria-labelledby="admin-delete-user-title"
      aria-describedby="admin-delete-user-account"
      onCancel={event => {
        event.preventDefault()
        close()
      }}
    >
      <header>
        <h2 id="admin-delete-user-title">Delete user account</h2>
        <p id="admin-delete-user-account">{accountLabel}</p>
      </header>
      <form onSubmit={event => {
        event.preventDefault()
        void deleteAccount()
      }}>
        <p className="admin-delete-explanation">This permanently removes the user’s profile and sign-in access.</p>
        <div className="admin-user-dialog-field">
          <label htmlFor="admin-delete-user-confirmation">Type <strong>DELETE</strong> to confirm</label>
          <input
            id="admin-delete-user-confirmation"
            value={confirmation}
            onChange={event => setConfirmation(event.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            disabled={busy}
          />
        </div>
        {error ? <p role="alert" className="admin-delete-error">{error}</p> : null}
        <footer>
          <button type="button" onClick={close} disabled={busy}>Cancel</button>
          <button
            type="submit"
            className="admin-user-dialog-submit"
            disabled={busy || confirmation !== 'DELETE'}
            aria-busy={busy}
          >
            {busy ? 'Deleting…' : 'Delete user'}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
