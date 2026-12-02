import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { supabase } from '@/lib/supabase'
import { isReportPhotoMime, maxReportPhotoBytes, reportReasons, submitAbuseReport } from '../../../shared/reportEvidence'
import './ReportPhotoDialog.css'

type Props = {
  reporterId: string
  targetUserId: string
  targetName: string
  conversationId: string
  onClose: () => void
}

export default function ConversationReportDialog({ reporterId, targetUserId, targetName, conversationId, onClose }: Props) {
  const titleId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const submitting = useRef(false)
  const [reason, setReason] = useState(reportReasons[0])
  const [details, setDetails] = useState('')
  const [photo, setPhoto] = useState<{ file: File; preview: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => { if (dialog.current && !dialog.current.open) dialog.current.showModal() }, [])

  useEffect(() => {
    if (photo) return () => URL.revokeObjectURL(photo.preview)
  }, [photo])

  const choosePhoto = (file?: File) => {
    if (!file) return
    if (!isReportPhotoMime(file.type) || file.size === 0) {
      setError('Choose a JPG, PNG, or WebP photo.')
      return
    }
    if (file.size > maxReportPhotoBytes) {
      setError('Choose a photo that is 10 MB or smaller.')
      return
    }
    setError('')
    setPhoto({ file, preview: URL.createObjectURL(file) })
  }

  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting.current || submitted) return
    submitting.current = true
    setBusy(true)
    setError('')
    try {
      await submitAbuseReport(supabase, {
        id: crypto.randomUUID(), reporterId, targetUserId, targetName, conversationId,
        source: 'chat', reason, details: details.trim() || null,
      }, photo && isReportPhotoMime(photo.file.type) ? { body: photo.file, contentType: photo.file.type } : undefined)
      setSubmitted(true)
    } catch {
      setError('The report couldn’t be sent. Please try again.')
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return (
    <dialog ref={dialog} className="report-photo-dialog" aria-labelledby={titleId} onCancel={event => {
      event.preventDefault()
      if (!submitting.current) onClose()
    }}>
      <h2 id={titleId}>{submitted ? 'Report submitted' : 'Report account'}</h2>
      {submitted ? (
        <>
          <p role="status">The moderation team will review your report.</p>
          <div className="report-photo-actions"><button type="button" onClick={onClose}>Done</button></div>
        </>
      ) : (
        <form onSubmit={send} className="report-photo-form">
          <p>Report your conversation with <strong>{targetName}</strong>.</p>
          <label>Reason
            <select value={reason} onChange={event => setReason(event.target.value)} disabled={busy}>
              {reportReasons.map(option => <option key={option}>{option}</option>)}
            </select>
          </label>
          <label>Details (optional)
            <textarea value={details} onChange={event => setDetails(event.target.value)} maxLength={1500} rows={4} disabled={busy} />
          </label>
          <label>Photo evidence (optional)
            <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => {
              choosePhoto(event.target.files?.[0])
              event.target.value = ''
            }} />
          </label>
          {photo && <img className="report-photo-preview" src={photo.preview} alt="Selected evidence photo" />}
          {photo && <button type="button" className="report-photo-remove" disabled={busy} onClick={() => { setPhoto(null); setError('') }}>Remove photo</button>}
          {error && <p role="alert" className="report-photo-error">{error}</p>}
          <div className="report-photo-actions">
            <button type="button" disabled={busy} onClick={onClose}>Cancel</button>
            <button type="submit" disabled={busy}>{busy ? 'Sending report…' : 'Send report'}</button>
          </div>
        </form>
      )}
    </dialog>
  )
}
