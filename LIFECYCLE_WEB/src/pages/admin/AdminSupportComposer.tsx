import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { detectChatMediaType } from '@/lib/supabaseStorage'
import { QUICK_EMOJIS, QUICK_STICKERS } from '@/utils/chatContent'
import '@/components/ChatWidget.css'

export type SupportReply = {
  text: string
  attachment?: { file: File; durationSeconds?: number }
  clearDraft?: boolean
}

type Props = {
  text: string
  sending: boolean
  fromRequest: boolean
  error: string
  onTextChange: (text: string) => void
  onSend: (reply: SupportReply) => Promise<boolean>
}

const iconPaths = {
  mic: 'M12 14a3.5 3.5 0 0 0 3.5-3.5v-5a3.5 3.5 0 1 0-7 0v5A3.5 3.5 0 0 0 12 14zm5.5-3.5a1 1 0 1 1 2 0 7.5 7.5 0 0 1-6.5 7.43V20h2a1 1 0 1 1 0 2H9a1 1 0 1 1 0-2h2v-2.07A7.5 7.5 0 0 1 4.5 10.5a1 1 0 1 1 2 0 5.5 5.5 0 0 0 11 0z',
  photo: 'M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zm0 2a1 1 0 0 0-1 1v8.59l3.3-3.3a1 1 0 0 1 1.4 0l2.3 2.3 3.3-3.3a1 1 0 0 1 1.4 0L19 12.59V6a1 1 0 0 0-1-1H6zm2.5 5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z',
  sticker: 'M7 3h10a4 4 0 0 1 4 4v7.5a1.5 1.5 0 0 1-.44 1.06l-5 5A1.5 1.5 0 0 1 14.5 21H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zm7 16v-3a2 2 0 0 1 2-2h3l-5 5zM9 10.5a1.25 1.25 0 1 0 0-2.5 1.25 1.25 0 0 0 0 2.5zm6 0a1.25 1.25 0 1 0 0-2.5 1.25 1.25 0 0 0 0 2.5zm-6.12 2.42a.85.85 0 0 0-1.26 1.14A5.1 5.1 0 0 0 11.5 15.8a5.1 5.1 0 0 0 2.9-.84.85.85 0 1 0-.96-1.4 3.4 3.4 0 0 1-1.94.54 3.4 3.4 0 0 1-2.62-1.18z',
  emoji: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-3.5 7a1.35 1.35 0 1 1 0 2.7 1.35 1.35 0 0 1 0-2.7zm7 0a1.35 1.35 0 1 1 0 2.7 1.35 1.35 0 0 1 0-2.7zm-3.5 8.2c-2.52 0-4.63-1.48-5.38-3.55a.85.85 0 0 1 1.6-.58c.52 1.44 2.02 2.43 3.78 2.43s3.26-.99 3.78-2.43a.85.85 0 1 1 1.6.58c-.75 2.07-2.86 3.55-5.38 3.55z',
  send: 'M3.4 20.4 20.85 12.92a1 1 0 0 0 0-1.84L3.4 3.6a.993.993 0 0 0-1.39.91L2 9.12c0 .5.37.93.87.99L17 12 2.87 13.88c-.5.07-.87.5-.87 1l.01 4.61c0 .71.73 1.2 1.39.91z',
  like: 'M2 20h2c.55 0 1-.45 1-1v-9c0-.55-.45-1-1-1H2v11zm19.83-7.12c.11-.25.17-.52.17-.8V11c0-1.1-.9-2-2-2h-5.5l.92-4.65c.05-.22.02-.46-.08-.66-.23-.45-.52-.86-.88-1.22L14 2 7.59 8.41C7.21 8.79 7 9.3 7 9.83v7.84A2.33 2.33 0 0 0 9.33 20h8.11c.7 0 1.36-.37 1.72-.97l2.67-6.15z',
}

function ComposerIcon({ name }: { name: keyof typeof iconPaths }) {
  return <svg viewBox="0 0 24 24" width="21" height="21" fill="currentColor" aria-hidden="true"><path d={iconPaths[name]} /></svg>
}

export default function AdminSupportComposer({ text, sending, fromRequest, error, onTextChange, onSend }: Props) {
  const [picker, setPicker] = useState<'emoji' | 'sticker' | null>(null)
  const [attachment, setAttachment] = useState<{ file: File; preview: string; durationSeconds?: number } | null>(null)
  const [voice, setVoice] = useState<'idle' | 'starting' | 'recording'>('idle')
  const [voiceError, setVoiceError] = useState('')
  const imageInput = useRef<HTMLInputElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const requestVersion = useRef(0)

  const preview = attachment?.preview
  useEffect(() => {
    if (preview) return () => URL.revokeObjectURL(preview)
  }, [preview])

  useEffect(() => () => {
    requestVersion.current += 1
    const recorder = recorderRef.current
    recorderRef.current = null
    if (!recorder) return
    if (recorder.state !== 'inactive') recorder.stop()
    recorder.stream.getTracks().forEach(track => track.stop())
  }, [])

  const selectFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setAttachment({ file, preview: URL.createObjectURL(file) })
    setPicker(null)
    setVoiceError('')
  }

  const startVoice = async () => {
    if (sending || voice !== 'idle' || attachment) return
    setPicker(null)
    setVoiceError('')
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setVoiceError('Voice recording is unavailable in this browser.')
      return
    }

    const version = ++requestVersion.current
    let stream: MediaStream | undefined
    setVoice('starting')
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (requestVersion.current !== version) {
        stream.getTracks().forEach(track => track.stop())
        return
      }

      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus']
        .find(type => MediaRecorder.isTypeSupported(type))
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      const chunks: Blob[] = []
      const startedAt = Date.now()
      recorderRef.current = recorder
      recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data) }
      recorder.onstop = () => {
        recorder.stream.getTracks().forEach(track => track.stop())
        if (recorderRef.current !== recorder) return
        recorderRef.current = null
        setVoice('idle')
        const type = recorder.mimeType.split(';')[0] || 'audio/webm'
        const extension = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm'
        const file = new File(chunks, `voice-${Date.now()}.${extension}`, { type })
        if (!file.size) {
          setVoiceError('No audio was recorded.')
          return
        }
        setAttachment({
          file,
          preview: URL.createObjectURL(file),
          durationSeconds: Math.max(1, Math.round((Date.now() - startedAt) / 1000)),
        })
      }
      recorder.onerror = () => {
        if (recorderRef.current !== recorder) return
        recorderRef.current = null
        recorder.stream.getTracks().forEach(track => track.stop())
        setVoice('idle')
        setVoiceError('Voice recording couldn’t be completed. Please try again.')
      }
      recorder.start(200)
      setVoice('recording')
    } catch (cause) {
      stream?.getTracks().forEach(track => track.stop())
      if (version !== requestVersion.current) return
      recorderRef.current = null
      setVoice('idle')
      setVoiceError(cause instanceof Error && cause.name === 'NotAllowedError'
        ? 'Allow microphone access in your browser to record a voice message.'
        : 'Unable to start the microphone.')
    }
  }

  const stopVoice = (keep: boolean) => {
    const recorder = recorderRef.current
    if (!recorder || recorder.state === 'inactive') return
    if (!keep) {
      recorderRef.current = null
      setVoice('idle')
    }
    recorder.stop()
  }

  const send = async () => {
    if (sending || voice !== 'idle' || (!text.trim() && !attachment)) return
    setPicker(null)
    setVoiceError('')
    const sent = await onSend({ text, attachment: attachment ?? undefined, clearDraft: true })
    if (sent) setAttachment(null)
  }

  const sendSticker = (sticker: string) => {
    setPicker(null)
    setVoiceError('')
    void onSend({ text: sticker })
  }

  const attachmentType = attachment ? detectChatMediaType(attachment.file.type, attachment.file.name) : null
  const hasDraft = Boolean(text.trim() || attachment)

  return (
    <form className="admin-support-composer" onSubmit={event => { event.preventDefault(); void send() }} onKeyDown={event => {
      if (event.key === 'Escape' && picker) {
        event.preventDefault()
        setPicker(null)
        input.current?.focus()
      }
    }}>
      {(error || voiceError) && <p className="admin-support-status" role="alert">{voiceError || error}</p>}
      {fromRequest && <p className="admin-support-delivery-label">Replies appear in the sender’s Messages.</p>}

      <input ref={imageInput} type="file" accept="image/*,video/*" aria-label="Select photo or video" hidden onChange={selectFile} />
      <input ref={fileInput} type="file" aria-label="Select file or document" hidden onChange={selectFile} />
      {attachment && (
        <div className="cw-media-preview-bar">
          {attachmentType === 'image' && <img src={attachment.preview} alt="Selected attachment" className="admin-support-preview-photo" />}
          <div className="cw-media-preview-meta">
            <strong>Attachment</strong>
            <span>{attachment.file.name}</span>
            {attachmentType === 'audio' && <audio src={attachment.preview} controls preload="metadata" aria-label="Preview voice message" />}
          </div>
          <button type="button" className="cw-media-preview-remove" disabled={sending} aria-label="Remove attachment" onClick={() => setAttachment(null)}>×</button>
        </div>
      )}

      {picker === 'emoji' && (
        <div className="cw-picker-tray" role="group" aria-label="Emoji picker">
          <div className="cw-emoji-grid">
            {QUICK_EMOJIS.map(emoji => (
              <button type="button" className="cw-emoji-item" key={emoji} onClick={() => {
                if (text.length + emoji.length <= 1500) onTextChange(text + emoji)
                input.current?.focus()
              }}>{emoji}</button>
            ))}
          </div>
        </div>
      )}

      {picker === 'sticker' && (
        <div className="cw-picker-tray" role="group" aria-label="Stickers and attachments">
          <div className="cw-sticker-grid">
            {QUICK_STICKERS.map(sticker => (
              <button type="button" className="cw-sticker-item" key={sticker.label} onClick={() => sendSticker(sticker.emoji)}>
                <span className="cw-sticker-emoji" aria-hidden="true">{sticker.emoji}</span>
                <span className="cw-sticker-label">{sticker.label}</span>
              </button>
            ))}
          </div>
          <div className="cw-sticker-footer">
            <button type="button" className="cw-attach-file-btn" onClick={() => { setPicker(null); fileInput.current?.click() }}>
              Attach file or document
            </button>
          </div>
        </div>
      )}

      {voice !== 'idle' ? (
        <div className="cw-composer-row admin-support-voice">
          <span role="status">{voice === 'starting' ? 'Requesting microphone access…' : 'Recording voice message…'}</span>
          {voice === 'recording' && <>
            <button type="button" className="admin-support-link-button" onClick={() => stopVoice(false)}>Cancel recording</button>
            <button type="button" className="admin-support-link-button" onClick={() => stopVoice(true)}>Use recording</button>
          </>}
        </div>
      ) : (
        <div className="cw-composer-row">
          <button type="button" className="cw-composer-icon-btn" title="Voice message" aria-label="Record voice message" disabled={sending || Boolean(attachment)} onClick={() => void startVoice()}>
            <ComposerIcon name="mic" />
          </button>
          <button type="button" className="cw-composer-icon-btn" title="Photo or video" aria-label="Attach photo or video" disabled={sending} onClick={() => imageInput.current?.click()}>
            <ComposerIcon name="photo" />
          </button>
          <button type="button" className={`cw-composer-icon-btn${picker === 'sticker' ? ' active' : ''}`} title="Stickers and files" aria-label="Stickers and files"
            aria-expanded={picker === 'sticker'} disabled={sending} onClick={() => setPicker(picker === 'sticker' ? null : 'sticker')}>
            <ComposerIcon name="sticker" />
          </button>
          <div className="cw-input-pill">
            <textarea ref={input} className="cw-input" aria-label="Reply" placeholder="Write a reply…" rows={1} maxLength={1500} disabled={sending} value={text}
              onChange={event => onTextChange(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  event.currentTarget.form?.requestSubmit()
                }
              }} />
            <button type="button" className={`cw-pill-emoji-btn${picker === 'emoji' ? ' active' : ''}`} title="Emoji" aria-label="Choose emoji"
              aria-expanded={picker === 'emoji'} disabled={sending} onClick={() => setPicker(picker === 'emoji' ? null : 'emoji')}>
              <ComposerIcon name="emoji" />
            </button>
          </div>
          {hasDraft ? (
            <button type="submit" className="cw-composer-icon-btn" title="Send reply" aria-label={sending ? 'Sending reply' : 'Send reply'} disabled={sending}>
              <ComposerIcon name="send" />
            </button>
          ) : (
            <button type="button" className="cw-composer-icon-btn" title="Thumbs up" aria-label="Send thumbs up" disabled={sending} onClick={() => sendSticker('👍')}>
              <ComposerIcon name="like" />
            </button>
          )}
        </div>
      )}
    </form>
  )
}
