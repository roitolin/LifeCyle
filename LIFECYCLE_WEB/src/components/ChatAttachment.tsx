import { useEffect, useRef, useState } from 'react'
import { formatDuration, VOICE_WAVE_BARS, type ChatAttachmentData } from '@/utils/chatContent'

function VoiceMessagePlayer({
  src,
  durationSeconds,
  mine,
}: {
  src: string
  durationSeconds?: number | null
  mine: boolean
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState<number>(durationSeconds && durationSeconds > 0 ? durationSeconds : 0)

  useEffect(() => {
    const audio = new Audio(src)
    audio.preload = 'metadata'
    audioRef.current = audio

    const onLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration)
      }
    }
    const onTimeUpdate = () => {
      setCurrentTime(audio.currentTime || 0)
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration)
      }
    }
    const onEnded = () => {
      setPlaying(false)
      setCurrentTime(0)
    }
    const onPause = () => setPlaying(false)
    const onPlay = () => setPlaying(true)

    audio.addEventListener('loadedmetadata', onLoadedMetadata)
    audio.addEventListener('timeupdate', onTimeUpdate)
    audio.addEventListener('ended', onEnded)
    audio.addEventListener('pause', onPause)
    audio.addEventListener('play', onPlay)

    return () => {
      audio.pause()
      audio.removeEventListener('loadedmetadata', onLoadedMetadata)
      audio.removeEventListener('timeupdate', onTimeUpdate)
      audio.removeEventListener('ended', onEnded)
      audio.removeEventListener('pause', onPause)
      audio.removeEventListener('play', onPlay)
      audioRef.current = null
    }
  }, [src])

  const togglePlay = () => {
    const audio = audioRef.current
    if (!audio) return
    if (playing) {
      audio.pause()
    } else {
      void audio.play().catch(() => setPlaying(false))
    }
  }

  const totalDuration = duration > 0 ? duration : (durationSeconds || 0)
  const progress = totalDuration > 0 ? Math.min(1, currentTime / totalDuration) : 0
  const displayedTime = playing || currentTime > 0 ? currentTime : totalDuration

  return (
    <div className={`cw-voice-player ${mine ? 'cw-voice-mine' : 'cw-voice-other'}`}>
      <button
        type="button"
        className="cw-voice-play-btn"
        onClick={togglePlay}
        aria-label={playing ? 'Pause voice message' : 'Play voice message'}
      >
        {playing ? (
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="6" y="5" width="4" height="14" rx="1.2" fill="currentColor" />
            <rect x="14" y="5" width="4" height="14" rx="1.2" fill="currentColor" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M8 5.5v13l10.5-6.5L8 5.5z" fill="currentColor" />
          </svg>
        )}
      </button>
      <div
        className="cw-voice-waveform"
        onClick={(event) => {
          const audio = audioRef.current
          if (!audio || !totalDuration) return
          const rect = event.currentTarget.getBoundingClientRect()
          const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width))
          audio.currentTime = ratio * totalDuration
          setCurrentTime(audio.currentTime)
        }}
      >
        {VOICE_WAVE_BARS.map((height, index) => {
          const filled = index / VOICE_WAVE_BARS.length <= progress
          return (
            <span
              key={index}
              className={`cw-voice-bar ${filled ? 'filled' : ''}`}
              style={{ height: `${Math.round(height * 22)}px` }}
            />
          )
        })}
      </div>
      <span className="cw-voice-duration">{formatDuration(displayedTime)}</span>
    </div>
  )
}

export default function ChatAttachment({ message, mine, onOpenPhoto, onMediaReady }: {
  message: ChatAttachmentData
  mine: boolean
  onOpenPhoto: (url: string) => void
  onMediaReady?: () => void
}) {
  const url = message.mediaUrl || message.imageUrl
  const type = message.mediaType || (message.imageUrl ? 'image' : null)
  if (!url) return null

  switch (type) {
    case 'image':
      return (
        <button type="button" className="cw-msg-image-btn" onClick={() => onOpenPhoto(url)} aria-label="View full photo">
          <img src={url} alt={message.mediaName || 'Shared photo'} className="cw-msg-image" onLoad={onMediaReady} />
        </button>
      )
    case 'video':
      return <video src={url} controls playsInline preload="metadata" className="cw-msg-video" onLoadedMetadata={onMediaReady} />
    case 'audio':
      return <VoiceMessagePlayer src={url} durationSeconds={message.mediaDuration} mine={mine} />
    case 'file':
      return (
        <a href={url} target="_blank" rel="noopener noreferrer" className="cw-msg-file">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
          </svg>
          <span>{message.mediaName || 'Attachment'}</span>
        </a>
      )
    default:
      return null
  }
}
