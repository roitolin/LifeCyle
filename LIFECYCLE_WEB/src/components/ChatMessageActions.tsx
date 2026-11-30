import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export type ChatMessageAction = 'reaction' | 'more' | 'edit' | 'unsend'

type ToolbarProps = {
  openAction?: ChatMessageAction
  onOpen: (action: 'reaction' | 'more', anchor: HTMLButtonElement) => void
  onReply: () => void
}

export function ChatMessageToolbar({ openAction, onOpen, onReply }: ToolbarProps) {
  return (
    <div className="cw-message-actions" role="group" aria-label="Message actions">
      <button type="button" aria-label="React to message" title="React" aria-haspopup="dialog" aria-expanded={openAction === 'reaction'} onClick={event => onOpen('reaction', event.currentTarget)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M8 13.5a4.5 4.5 0 0 0 8 0M9 9h.01M15 9h.01" /></svg>
      </button>
      <button type="button" className="cw-msg-reply-btn" aria-label="Reply to message" title="Reply" onClick={onReply}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 14-5-5 5-5M4 9h9a7 7 0 0 1 7 7v4" /></svg>
      </button>
      <button type="button" aria-label="More message actions" title="More actions" aria-haspopup="dialog" aria-expanded={Boolean(openAction && openAction !== 'reaction')} onClick={event => onOpen('more', event.currentTarget)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5h.01M12 12h.01M12 19h.01" strokeWidth="3" /></svg>
      </button>
    </div>
  )
}

type PopupProps = {
  anchor: HTMLButtonElement
  action: ChatMessageAction
  label: string
  onClose: (restoreFocus: boolean) => void
  children: ReactNode
}

export function ChatMessageActionPopup({ anchor, action, label, onClose, children }: PopupProps) {
  const popupRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const popup = popupRef.current
    if (!popup) return

    const place = () => {
      const bounds = anchor.getBoundingClientRect()
      const chatBounds = anchor.closest('.cw-messages')?.getBoundingClientRect()
      if (!anchor.isConnected || (chatBounds && (bounds.bottom < chatBounds.top || bounds.top > chatBounds.bottom))) {
        onClose(false)
        return
      }
      const gutter = 8
      const width = popup.offsetWidth
      const height = popup.offsetHeight
      const above = bounds.top - height - gutter
      const left = Math.max(gutter, Math.min(bounds.left, window.innerWidth - width - gutter))
      const top = Math.max(gutter, Math.min(above >= gutter ? above : bounds.bottom + gutter, window.innerHeight - height - gutter))
      popup.style.left = `${left}px`
      popup.style.top = `${top}px`
    }
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !popup.contains(event.target) && !anchor.contains(event.target)) onClose(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      onClose(true)
    }

    place()
    popup.querySelector<HTMLElement>('textarea, button')?.focus({ preventScroll: true })
    const observer = new ResizeObserver(place)
    observer.observe(popup)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [action, anchor, onClose])

  return createPortal(
    <div ref={popupRef} className={`cw-message-popup cw-message-popup-${action}`} role="dialog" aria-label={label}>
      {children}
    </div>,
    document.body,
  )
}
