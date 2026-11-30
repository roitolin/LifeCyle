import { useCallback, useEffect, useState } from 'react'
import { useConfirmDialog } from '@/hooks/useConfirmDialog'
import { uploadChatMediaWeb } from '@/lib/supabaseStorage'
import {
  deleteShopQuickReply,
  emptyQuickReply,
  loadShopQuickReplies,
  replyTypes,
  saveShopQuickReply,
  type ShopQuickReply,
  type ShopQuickReplyDraft,
} from '@/utils/shopQuickReplies'
import './ShopQuickReplyEditor.css'

export default function ShopQuickReplyEditor({ shopId }: { shopId: string }) {
  const { openConfirm, confirmDialog } = useConfirmDialog()
  const [replies, setReplies] = useState<ShopQuickReply[]>([])
  const [draft, setDraft] = useState<ShopQuickReplyDraft | null>(null)
  const [editingId, setEditingId] = useState<string>()
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      setReplies(await loadShopQuickReplies(shopId))
    } catch (cause) {
      const code = typeof cause === 'object' && cause && 'code' in cause ? cause.code : null
      setLoadError(code === 'PGRST205' || code === '42P01'
        ? 'Quick replies need a database update.'
        : 'Could not load quick replies.')
    } finally {
      setLoading(false)
    }
  }, [shopId])

  useEffect(() => { void load() }, [load])

  const edit = (reply?: ShopQuickReply) => {
    setEditingId(reply?.id)
    setDraft(reply ?? emptyQuickReply)
    setError('')
    setFeedback('')
  }

  const save = async () => {
    if (!draft || busy) return
    setBusy(true)
    setError('')
    try {
      const reply = await saveShopQuickReply(shopId, draft, editingId)
      setReplies(current => editingId ? current.map(item => item.id === reply.id ? reply : item) : [...current, reply])
      setDraft(null)
      setFeedback('Quick reply saved.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the quick reply. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const upload = async (file: File) => {
    const mediaType = draft?.response_type
    if (busy || (mediaType !== 'image' && mediaType !== 'video')) return
    if (!file.type.startsWith(`${mediaType}/`)) {
      setError(`Choose a valid ${mediaType} file.`)
      return
    }
    setBusy(true)
    setError('')
    try {
      const { mediaUrl } = await uploadChatMediaWeb(file, { mediaType })
      setDraft(current => current ? { ...current, response_body: mediaUrl } : current)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not upload the attachment. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const remove = (reply: ShopQuickReply) => openConfirm({
    title: 'Delete quick reply?',
    message: `Customers will no longer see “${reply.question}” in chat.`,
    confirmLabel: 'Delete',
    tone: 'danger',
    onConfirm: async () => {
      await deleteShopQuickReply(shopId, reply.id)
      setReplies(current => current.filter(item => item.id !== reply.id))
      if (editingId === reply.id) setDraft(null)
      setFeedback('Quick reply deleted.')
    },
  })

  return (
    <section className="sc-settings-panel shop-reply-editor">
      <header className="sc-settings-panel-header">
        <div>
          <h3>Reply buttons</h3>
          <p>Add questions customers can tap to get an automatic answer in chat.</p>
        </div>
        {!draft && !loading && !loadError ? (
          <button type="button" className="sc-btn sc-btn-primary" onClick={() => edit()}>Add quick reply</button>
        ) : null}
      </header>
      {loading ? <p className="shop-reply-editor-state" role="status">Loading quick replies…</p> : null}
      {loadError ? (
        <div className="shop-reply-editor-state" role="alert">
          <p>{loadError}</p>
          <button type="button" className="sc-btn sc-btn-secondary" onClick={() => void load()}>Try again</button>
        </div>
      ) : null}
      {!loading && !loadError && !draft && replies.length === 0 ? (
        <p className="shop-reply-editor-state">No quick replies yet.</p>
      ) : null}
      {replies.length > 0 ? (
        <ul className="shop-reply-editor-list">
          {replies.map(reply => (
            <li key={reply.id} className="shop-reply-editor-row">
              <div>
                <strong>{reply.question}</strong>
                <small>{replyTypes.find(type => type.value === reply.response_type)?.label}</small>
              </div>
              <div className="shop-reply-editor-actions">
                <button type="button" className="sc-btn sc-btn-secondary" disabled={busy} onClick={() => edit(reply)} aria-label={`Edit ${reply.question}`}>Edit</button>
                <button type="button" className="sc-btn sc-btn-secondary" disabled={busy} onClick={() => remove(reply)} aria-label={`Delete ${reply.question}`}>Delete</button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {draft ? (
        <form className="shop-reply-editor-form" onSubmit={event => { event.preventDefault(); void save() }}>
          <fieldset disabled={busy}>
            <legend>{editingId ? 'Edit quick reply' : 'New quick reply'}</legend>
            <label>
              <span>Button question</span>
              <input required maxLength={100} value={draft.question} placeholder="When are you online?" onChange={event => setDraft({ ...draft, question: event.target.value })} />
            </label>
            <label>
              <span>Reply type</span>
              <select value={draft.response_type} onChange={event => setDraft({
                ...draft,
                response_type: event.target.value as ShopQuickReplyDraft['response_type'],
                response_body: '',
              })}>
                {replyTypes.map(type => <option key={type.value} value={type.value}>{type.label}</option>)}
              </select>
            </label>
            {draft.response_type === 'text' ? (
              <label>
                <span>Reply message</span>
                <textarea required maxLength={1200} rows={4} value={draft.response_body} onChange={event => setDraft({ ...draft, response_body: event.target.value })} />
              </label>
            ) : (
              <label>
                <span>{`Direct ${draft.response_type} address`}</span>
                <input required type="url" inputMode="url" maxLength={2048} placeholder="https://" value={draft.response_body} onChange={event => setDraft({ ...draft, response_body: event.target.value })} />
              </label>
            )}
            {draft.response_type === 'image' || draft.response_type === 'video' ? (
              <label>
                <span>Or upload {draft.response_type === 'image' ? 'an image' : 'a video'}</span>
                <input type="file" accept={`${draft.response_type}/*`} onChange={event => {
                  const file = event.currentTarget.files?.[0]
                  event.currentTarget.value = ''
                  if (file) void upload(file)
                }} />
              </label>
            ) : null}
          </fieldset>
          {error ? <p role="alert">{error}</p> : null}
          <div className="shop-reply-editor-actions">
            <button type="button" className="sc-btn sc-btn-secondary" disabled={busy} onClick={() => setDraft(null)}>Cancel</button>
            <button type="submit" className="sc-btn sc-btn-primary" disabled={busy}>{busy ? 'Working…' : 'Save quick reply'}</button>
          </div>
        </form>
      ) : null}
      <p className="shop-reply-editor-feedback" role="status">{feedback}</p>
      {confirmDialog}
    </section>
  )
}
