import { useCallback, useEffect, useRef, useState } from 'react'
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh'
import { loadShopReplyButtons, sendShopQuickReply, type ShopReplyButton } from '@/utils/shopQuickReplies'

type Props = {
  shopId: string
  conversationId: string
  avatarUrl: string
  onAvailabilityChange: (available: boolean) => void
  onDontShowAgain: () => void
  onReply: () => void
}

export default function ShopQuickReplyButtons({ shopId, conversationId, avatarUrl, onAvailabilityChange, onDontShowAgain, onReply }: Props) {
  const [buttons, setButtons] = useState<ShopReplyButton[]>([])
  const [expanded, setExpanded] = useState(true)
  const [pending, setPending] = useState<string | null>(null)
  const [error, setError] = useState('')
  const pendingRef = useRef(false)
  const activeRef = useRef(false)
  const reopenButtonRef = useRef<HTMLButtonElement>(null)
  const firstOptionRef = useRef<HTMLButtonElement>(null)
  const expandRequestedRef = useRef(false)
  const retry = useRef<{ replyId: string; clickId: string } | null>(null)
  const hasOptions = buttons.length > 0

  const load = useCallback(async () => {
    try {
      const next = await loadShopReplyButtons(shopId)
      if (activeRef.current) {
        setButtons(next)
        onAvailabilityChange(next.length > 0)
      }
    } catch {
      // Chat can still be used while quick replies are unavailable.
    }
  }, [onAvailabilityChange, shopId])

  useEffect(() => {
    activeRef.current = true
    void load()
    return () => {
      activeRef.current = false
      onAvailabilityChange(false)
    }
  }, [load, onAvailabilityChange])

  useEffect(() => {
    if (!expanded && document.activeElement === document.body) reopenButtonRef.current?.focus({ preventScroll: true })
  }, [expanded])

  useEffect(() => {
    if (!expanded || !hasOptions || !expandRequestedRef.current) return
    expandRequestedRef.current = false
    firstOptionRef.current?.focus({ preventScroll: true })
  }, [expanded, hasOptions])

  useRealtimeRefresh([{ table: 'shop_chat_quick_replies', filter: `shop_id=eq.${shopId}`, includeDeletes: true }], load)

  const select = async (replyId: string) => {
    if (pendingRef.current) return
    const clickId = retry.current?.replyId === replyId ? retry.current.clickId : globalThis.crypto.randomUUID()
    retry.current = { replyId, clickId }
    pendingRef.current = true
    setPending(replyId)
    setError('')
    try {
      await sendShopQuickReply(conversationId, replyId, clickId)
      retry.current = null
      if (activeRef.current) onReply()
    } catch (cause) {
      if (activeRef.current) {
        setError(cause instanceof Error ? cause.message : 'Could not get the quick reply. Try again.')
        void load()
      }
    } finally {
      pendingRef.current = false
      if (activeRef.current) setPending(null)
    }
  }

  if (!buttons.length && !error) return null

  return (
    <div className="cw-msg cw-msg-other cw-quick-reply-row">
      <img src={avatarUrl} alt="" className="cw-msg-avatar" />
      {expanded ? (
        <section className="cw-quick-replies" aria-label="Shop quick replies" aria-busy={pending !== null}>
          {hasOptions ? (
            <>
              <p className="cw-quick-reply-prompt">How can I help you today? Type a message or choose an option below.</p>
              <div className="cw-quick-reply-options">
                {buttons.map((button, index) => (
                  <button key={button.id} ref={index === 0 ? firstOptionRef : undefined} type="button" disabled={pending !== null} onClick={() => void select(button.id)}>
                    {pending === button.id ? 'Getting reply…' : button.question}
                  </button>
                ))}
              </div>
              <div className="cw-quick-reply-actions">
                <button type="button" onClick={() => setExpanded(false)}>Hide</button>
                <button type="button" onClick={onDontShowAgain}>Don’t show again</button>
              </div>
            </>
          ) : null}
          {error ? <p className="cw-quick-reply-error" role="alert">{error}</p> : null}
        </section>
      ) : (
        <button ref={reopenButtonRef} type="button" className="cw-quick-reply-toggle" aria-expanded={false} onClick={() => {
          expandRequestedRef.current = true
          setExpanded(true)
        }}>
          Show quick replies
        </button>
      )}
    </div>
  )
}
