import { useEffect, useId, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { openReportEvidence } from '../../../shared/reportEvidence'
import './ReportPhotoDialog.css'

export default function AdminReportPhoto({ evidencePath, evidenceURL }: { evidencePath?: string | null; evidenceURL?: string | null }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [open, setOpen] = useState(false)
  const [url, setUrl] = useState('')
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!open) return
    if (dialog.current && !dialog.current.open) dialog.current.showModal()
    let active = true
    void openReportEvidence(supabase, evidencePath, evidenceURL).then(
      value => { if (active) setUrl(value) },
      () => { if (active) setError(true) },
    )
    return () => { active = false }
  }, [evidencePath, evidenceURL, open])

  const close = () => { setOpen(false); setUrl(''); setError(false) }

  return (
    <>
      <button type="button" className="ghost-btn table-action" onClick={() => setOpen(true)}>View photo evidence</button>
      {open && (
        <dialog ref={dialog} className="report-photo-dialog report-photo-viewer" aria-labelledby={titleId} onCancel={event => {
          event.preventDefault()
          close()
        }}>
          <h2 id={titleId}>Photo evidence</h2>
          {error ? <p role="alert">The evidence photo couldn’t be loaded. Close and reopen it to try again.</p>
            : url ? <img src={url} alt="Photo attached to this report" onError={() => setError(true)} />
            : <p role="status">Loading evidence photo…</p>}
          <div className="report-photo-actions"><button type="button" onClick={close}>Close</button></div>
        </dialog>
      )}
    </>
  )
}
