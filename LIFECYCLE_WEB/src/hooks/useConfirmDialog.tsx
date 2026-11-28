import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

type ConfirmTone = 'primary' | 'success' | 'warning' | 'danger' | 'session'

type ConfirmConfig = {
  title: string
  message: string
  details?: string[]
  confirmLabel?: string
  cancelLabel?: string
  pendingLabel?: string
  tone?: ConfirmTone
  getErrorMessage?: (error: unknown) => string
  onConfirm?: () => void | Promise<void>
}

export function useConfirmDialog() {
  const [config, setConfig] = useState<ConfirmConfig | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [actionError, setActionError] = useState('')
  const id = useId()
  const card = useRef<HTMLDivElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const confirmButton = useRef<HTMLButtonElement>(null)
  const isOpen = config !== null

  useEffect(() => {
    if (!isOpen) return
    const previousFocus = document.activeElement
    cancelButton.current?.focus()
    return () => {
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus()
    }
  }, [isOpen])

  useEffect(() => {
    if (submitting) card.current?.focus()
    else if (actionError) confirmButton.current?.focus()
  }, [actionError, submitting])

  const closeConfirm = useCallback(() => {
    if (submitting) return
    setConfig(null)
    setActionError('')
  }, [submitting])

  const openConfirm = useCallback((nextConfig: ConfirmConfig) => {
    setActionError('')
    setConfig({
      confirmLabel: 'Confirm',
      cancelLabel: 'Cancel',
      pendingLabel: 'Working...',
      tone: 'primary',
      ...nextConfig,
    })
  }, [])

  const confirmDialog = useMemo(() => {
    if (!config) return null

    const tone = config.tone || 'primary'

    return createPortal(
      <div
        className="info-modal-overlay confirm-modal-overlay"
        role="presentation"
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation()
          if (event.target === event.currentTarget) closeConfirm()
        }}
      >
        <div
          ref={card}
          className={`info-modal-card confirm-modal-card ${tone}`}
          role="dialog"
          tabIndex={-1}
          aria-modal="true"
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-message`}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation()
              closeConfirm()
            }
            if (event.key === 'Tab') {
              const nextButton = event.shiftKey ? confirmButton.current : cancelButton.current
              const currentButton = event.shiftKey ? cancelButton.current : confirmButton.current
              if (submitting || event.target === currentButton) {
                event.preventDefault()
                nextButton?.focus()
              }
            }
          }}
        >
          <h3 id={`${id}-title`} className="confirm-modal-title">{config.title}</h3>
          <p id={`${id}-message`} className="confirm-modal-message">{config.message}</p>
          {config.details?.length ? (
            <ul className="confirm-modal-list">
              {config.details.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : null}
          {actionError ? <p className="confirm-modal-error" role="alert">{actionError}</p> : null}
          <div className="confirm-modal-actions">
            <button ref={cancelButton} type="button" className="confirm-modal-cancel" onClick={closeConfirm} disabled={submitting}>
              {config.cancelLabel}
            </button>
            <button
              ref={confirmButton}
              type="button"
              className="confirm-modal-confirm"
              aria-busy={submitting}
              disabled={submitting}
              onClick={async () => {
                setSubmitting(true)
                setActionError('')
                try {
                  await config.onConfirm?.()
                  setConfig(null)
                } catch (error) {
                  setActionError(
                    config.getErrorMessage?.(error) ?? (tone === 'session'
                      ? 'Could not log out. Please check your connection and try again.'
                      : 'Could not complete this action. Please try again.'),
                  )
                } finally {
                  setSubmitting(false)
                }
              }}
            >
              {submitting ? (
                <>
                  <span className="confirm-modal-spinner" aria-hidden="true" />
                  {config.pendingLabel}
                </>
              ) : (
                config.confirmLabel
              )}
            </button>
          </div>
        </div>
      </div>,
      document.body,
    )
  }, [actionError, closeConfirm, config, id, submitting])

  return { openConfirm, closeConfirm, confirmDialog }
}
