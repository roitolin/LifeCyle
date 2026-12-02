import type { ChatMediaType } from '@/lib/supabaseStorage'

export type ChatAttachmentData = {
  imageUrl?: string | null
  mediaUrl?: string | null
  mediaType?: ChatMediaType | null
  mediaName?: string | null
  mediaDuration?: number | null
}

export const QUICK_EMOJIS = [
  '😊', '🙏', '❤️', '🕊️', '🌹', '👍', '😢', '🤍',
  '😔', '✨', '🌸', '💐', '🕯️', '🤝', '🙌', '😌',
]

export const QUICK_STICKERS = [
  { emoji: '🙏', label: 'Thank you' },
  { emoji: '🕊️', label: 'Peace' },
  { emoji: '🤍', label: 'Condolences' },
  { emoji: '💐', label: 'Sympathy' },
  { emoji: '🕯️', label: 'In memory' },
  { emoji: '👍', label: 'Okay' },
  { emoji: '🤝', label: 'Confirmed' },
  { emoji: '🌸', label: 'Blessings' },
]

export const VOICE_WAVE_BARS = [0.35, 0.62, 0.45, 0.88, 0.55, 0.95, 0.4, 0.75, 0.9, 0.5, 0.82, 0.6, 0.92, 0.48, 0.7, 0.52, 0.65, 0.4]

export function formatDuration(seconds: number | null | undefined) {
  const total = Math.max(0, Math.round(Number(seconds) || 0))
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`
}

export function getMessagePreviewLabel(msg?: ChatAttachmentData & { text?: string | null } | null) {
  if (!msg) return ''
  if (msg.text && msg.text.trim()) return msg.text.trim()
  const type = msg.mediaType || (msg.imageUrl ? 'image' : null)
  if (type === 'image') return 'Photo'
  if (type === 'video') return 'Video'
  if (type === 'audio') return 'Voice message'
  if (type === 'file') return msg.mediaName || 'File'
  return ''
}
