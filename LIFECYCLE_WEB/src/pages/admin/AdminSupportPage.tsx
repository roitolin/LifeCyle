import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useOutletContext, useSearchParams } from 'react-router-dom'
import type { User } from '@supabase/supabase-js'
import AttentionRecord from '@/components/AttentionRecord'
import ChatAttachment from '@/components/ChatAttachment'
import { APP_ICON_TRANSPARENT_URL } from '@/assets/appIconAssets'
import { getDefaultProfileAvatar } from '@/utils/profileAvatar'
import {
  collection,
  db,
  doc,
  getDoc,
  onSnapshot,
  query,
  where,
} from '@/lib/supabaseDbCompat'
import { supabase } from '@/lib/supabase'
import { uploadChatMediaWeb, type ChatMediaType, type UploadedChatMedia } from '@/lib/supabaseStorage'
import { getMessagePreviewLabel, type ChatAttachmentData } from '@/utils/chatContent'
import { useConfirmDialog } from '@/hooks/useConfirmDialog'
import { toDate, toDateText, toMillis } from './adminHelpers'
import AdminContactMessages, { AdminInboxSearch, type ContactMessage } from './AdminContactMessages'
import AdminSupportComposer, { type SupportReply } from './AdminSupportComposer'
import './AdminContactMessages.css'

type Conversation = {
  id: string
  participants: string[]
  shopId?: string | null
  hiddenFor?: string[]
  unreadFor?: string[]
  updatedAt?: unknown
  lastMessage?: {
    text?: string
    mediaType?: ChatMediaType | null
    senderId?: string
    timestamp?: unknown
    readBy?: string[]
  }
}

type ChatMessage = ChatAttachmentData & {
  id: string
  text?: string
  senderId?: string
  timestamp?: unknown
  readBy?: string[]
}
const EMPTY_MESSAGES: ChatMessage[] = []

type UserInfo = {
  fullName?: string
  email?: string
  photoURL?: string
  gender?: string
}

function getDefaultAvatar(gender?: string) {
  return getDefaultProfileAvatar(gender)
}

function formatTime(value: unknown) {
  const parsed = toDate(value)
  if (!parsed) return ''
  return parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })
}

function AdminSupportPage() {
  const admin = useOutletContext<User | null>()
  const [searchParams, setSearchParams] = useSearchParams()
  const [loading, setLoading] = useState(true)
  const [loadingMessages, setLoadingMessages] = useState(false)
  const [sending, setSending] = useState(false)
  const sendingRef = useRef(false)
  const uploadedAttachments = useRef(new WeakMap<File, UploadedChatMedia>())
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [threadMessages, setThreadMessages] = useState<{ conversationId: string; rows: ChatMessage[] } | null>(null)
  const [userInfoMap, setUserInfoMap] = useState<Record<string, UserInfo>>({})
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({})
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [conversationSearch, setConversationSearch] = useState('')
  const [selectedRequest, setSelectedRequest] = useState<ContactMessage | null>(null)
  const [compactThreadOpen, setCompactThreadOpen] = useState(() => searchParams.has('conversation'))
  const threadBodyRef = useRef<HTMLDivElement>(null)
  const [openPhoto, setOpenPhoto] = useState<string | null>(null)
  const photoDialogRef = useRef<HTMLDialogElement>(null)
  const scrollAfterSend = useRef<string | null>(null)
  const [conversationError, setConversationError] = useState('')
  const [threadError, setThreadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [threadRefresh, setThreadRefresh] = useState(0)
  const { openConfirm, confirmDialog } = useConfirmDialog()

  const adminId = admin?.id || ''
  const requestedConversationId = searchParams.get('conversation') || ''
  const showingConversations = searchParams.get('view') === 'conversations' || Boolean(requestedConversationId)
  const activeRequest = showingConversations ? null : selectedRequest
  const activeConversation = showingConversations
    ? conversations.find(item => item.id === requestedConversationId) ?? (requestedConversationId ? null : conversations[0] ?? null)
    : activeRequest
      ? conversations.find(item => !item.shopId && item.participants.length === 2 && item.participants.includes(activeRequest.userId)) ?? null
      : null
  const activeConversationId = activeConversation?.id ?? ''
  const messages = threadMessages?.conversationId === activeConversationId ? threadMessages.rows : EMPTY_MESSAGES
  const recipientId = activeRequest?.userId ?? activeConversation?.participants.find(id => id !== adminId) ?? ''
  const draftKey = activeRequest ? `request:${activeRequest.id}` : activeConversationId
  const chatInput = drafts[draftKey] ?? ''

  useEffect(() => {
    const dialog = photoDialogRef.current
    if (openPhoto && dialog && !dialog.open) dialog.showModal()
  }, [openPhoto])

  const hydrateConversationMeta = useCallback(async (list: Conversation[]) => {
    if (!adminId) return

    const otherIds = Array.from(
      new Set(
        list
          .map((item) => item.participants?.find((participantId) => participantId !== adminId))
          .filter(Boolean) as string[],
      ),
    )

    const nextUserInfo: Record<string, UserInfo> = {}
    await Promise.all(
      otherIds.map(async (otherId) => {
        try {
          const userSnap = await getDoc(doc(db, 'users', otherId))
          nextUserInfo[otherId] = (userSnap.data() as UserInfo) || {}
        } catch {
          nextUserInfo[otherId] = {}
        }
      }),
    )
    setUserInfoMap(nextUserInfo)

    const nextUnread: Record<string, number> = {}
    await Promise.all(
      list.map(async (conversationItem) => {
        const otherId = conversationItem.participants.find((participantId) => participantId !== adminId)
        if (!otherId) {
          nextUnread[conversationItem.id] = 0
          return
        }

        const { data, error } = await supabase.from('messages')
          .select('readBy')
          .eq('conversationId', conversationItem.id)
          .eq('senderId', otherId)
        if (error) throw error
        const unread = (data ?? []).filter(message => !message.readBy?.includes(adminId)).length
        nextUnread[conversationItem.id] = unread || Number(conversationItem.unreadFor?.includes(adminId) ?? false)
      }),
    )
    setUnreadCounts(nextUnread)
  }, [adminId])

  useEffect(() => {
    if (!adminId) {
      setConversations([])
      setThreadMessages(null)
      setUnreadCounts({})
      setUserInfoMap({})
      setLoading(false)
      return
    }

    setLoading(true)
    const conversationsQuery = query(collection(db, 'conversations'), where('participants', 'array-contains', adminId))
    const unsubscribe = onSnapshot(
      conversationsQuery,
      (snapshot) => {
        setConversationError('')
        const list = snapshot.docs
          .map((itemDoc: any) => ({ id: itemDoc.id, ...(itemDoc.data() as Omit<Conversation, 'id'>) }))
          .filter((item: any) => !item.hiddenFor?.includes(adminId))
          .sort((a: any, b: any) => toMillis(b.updatedAt) - toMillis(a.updatedAt))

        setConversations(list)
        void hydrateConversationMeta(list).catch(() => {
          setConversationError('Unable to load some conversation details.')
        })

        setLoading(false)
      },
      () => {
        setConversations([])
        setUnreadCounts({})
        setConversationError('Unable to load support conversations.')
        setLoading(false)
      },
    )

    return () => unsubscribe()
  }, [adminId, hydrateConversationMeta])

  useEffect(() => {
    setThreadError('')
    if (!activeConversationId) {
      setLoadingMessages(false)
      return
    }

    setLoadingMessages(true)
    const controller = new AbortController()
    let version = 0
    const loadMessages = async () => {
      const request = ++version
      try {
        const { data, error } = await supabase.from('chat_messages')
          .select('id, text, senderId, timestamp, readBy, mediaUrl, mediaType, mediaName, mediaDuration')
          .eq('conversationId', activeConversationId)
          .order('timestamp', { ascending: true })
          .abortSignal(controller.signal)
        if (error) throw error
        if (controller.signal.aborted || request !== version) return
        setThreadMessages({ conversationId: activeConversationId, rows: data ?? [] })
        setThreadError('')
      } catch {
        if (!controller.signal.aborted && request === version) setThreadError('Unable to load this conversation.')
      } finally {
        if (!controller.signal.aborted && request === version) setLoadingMessages(false)
      }
    }
    void loadMessages()
    const channel = supabase.channel(`admin-support-${activeConversationId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `conversationId=eq.${activeConversationId}` }, () => void loadMessages())
      .subscribe(status => { if (status === 'SUBSCRIBED') void loadMessages() })
    window.addEventListener('focus', loadMessages)
    return () => {
      controller.abort()
      window.removeEventListener('focus', loadMessages)
      void supabase.removeChannel(channel)
    }
  }, [activeConversationId, threadRefresh])

  useEffect(() => {
    const body = threadBodyRef.current
    if (!body || loadingMessages) return
    if (showingConversations || scrollAfterSend.current === activeConversationId) {
      body.scrollTop = body.scrollHeight
      scrollAfterSend.current = null
    }
  }, [activeConversationId, compactThreadOpen, loadingMessages, messages, showingConversations])

  useEffect(() => {
    const senderId = activeRequest?.userId
    if (!senderId) return
    let active = true
    void getDoc(doc(db, 'users', senderId)).then(snapshot => {
      const profile = snapshot.data() as UserInfo | undefined
      if (active && profile) setUserInfoMap(previous => ({ ...previous, [senderId]: profile }))
    }).catch(() => undefined)
    return () => { active = false }
  }, [activeRequest?.userId])

  const conversationItems = useMemo(() => {
    return conversations.map((item) => {
      const otherId = item.participants.find((participantId) => participantId !== adminId) || ''
      const profile = userInfoMap[otherId]
      const title = profile?.fullName || profile?.email || `User ${otherId.slice(0, 6)}`
      return {
        ...item,
        otherId,
        title,
        avatarSrc: profile?.photoURL?.trim() || getDefaultAvatar(profile?.gender),
        preview: getMessagePreviewLabel(item.lastMessage) || 'No messages yet',
        time: formatTime(item.lastMessage?.timestamp),
        unread: unreadCounts[item.id] || 0,
      }
    })
  }, [conversations, adminId, userInfoMap, unreadCounts])
  const conversationFilter = conversationSearch.trim().toLocaleLowerCase()
  const visibleConversations = conversationItems.filter(item => item.title.toLocaleLowerCase().includes(conversationFilter))

  const setConversationReadState = async (conversationId: string, shouldRead: boolean) => {
    if (!adminId) return
    setActionError('')
    try {
      if (shouldRead) {
        const { error } = await supabase.rpc('mark_chat_messages_seen', {
          target_conversation_id: conversationId,
          target_message_ids: null,
        })
        if (error) throw error
      }
      const { data, error } = await supabase.rpc('set_conversation_preference', {
        target_conversation_id: conversationId,
        preference_name: 'unread',
        preference_enabled: !shouldRead,
      })
      if (error || data !== true) throw error || new Error('Conversation could not be updated.')
      setUnreadCounts(current => ({ ...current, [conversationId]: shouldRead ? 0 : Math.max(1, current[conversationId] || 0) }))
    } catch {
      setActionError('Unable to change the conversation’s read status.')
    }

  }

  const deleteConversation = async (conversationId: string) => {
    if (!adminId) return
    const { data, error } = await supabase
      .from('conversations')
      .delete()
      .eq('id', conversationId)
      .select('id')
      .maybeSingle()
    if (error) throw error
    if (!data) throw new Error('This conversation was not deleted. Refresh and try again.')
    setConversations(current => current.filter(item => item.id !== conversationId))
    if (conversationId === requestedConversationId) {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        next.delete('conversation')
        return next
      })
    }
  }

  const confirmDeleteConversation = (conversationId: string, title: string) => {
    openConfirm({
      title: 'Delete Conversation',
      message: `Delete the conversation with ${title}? This will permanently remove the conversation and all of its messages.`,
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      tone: 'danger',
      getErrorMessage: error => error && typeof error === 'object' && 'message' in error
        ? String((error as { message: unknown }).message)
        : 'Unable to delete this conversation. Try again.',
      onConfirm: () => deleteConversation(conversationId),
    })
  }

  const getSenderChat = async (senderId: string): Promise<Conversation> => {
    if (!adminId || senderId === adminId) throw new Error('The sender must be another user.')
    const participants = [adminId, senderId].sort()
    const { data: existing, error: lookupError } = await supabase.from('conversations')
      .select('id, participants, shopId, hiddenFor, unreadFor, updatedAt, lastMessage')
      .contains('participants', participants)
      .containedBy('participants', participants)
      .is('shopId', null)
      .order('updatedAt', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (lookupError) throw lookupError
    if (existing) return existing

    const { data, error } = await supabase.from('conversations')
      .insert({ participants, shopId: null })
      .select('id, participants, shopId, hiddenFor, unreadFor, updatedAt, lastMessage')
      .single()
    if (error) throw error
    return data
  }

  const sendMessage = async ({ text: draftText, attachment, clearDraft }: SupportReply): Promise<boolean> => {
    const text = draftText.trim()
    if (!adminId || !recipientId || recipientId === adminId || (!text && !attachment) || sendingRef.current) return false

    sendingRef.current = true
    setSending(true)
    setActionError('')
    let saved = false
    try {
      const previousUpload = attachment && uploadedAttachments.current.get(attachment.file)
      let uploaded = previousUpload
      if (attachment && !uploaded) {
        uploaded = await uploadChatMediaWeb(attachment.file, { durationSeconds: attachment.durationSeconds })
        uploadedAttachments.current.set(attachment.file, uploaded)
      }

      const conversation = activeRequest ? await getSenderChat(recipientId) : activeConversation
      if (!conversation) return false
      const conversationId = conversation.id
      const findSentAttachment = (url: string) => supabase.from('messages')
        .select('id, timestamp, readBy')
        .eq('conversationId', conversationId).eq('senderId', adminId).eq('mediaUrl', url)
        .limit(1).maybeSingle()

      // Each upload has its own URL. Check for a saved message before retrying it.
      const existing = previousUpload ? await findSentAttachment(previousUpload.mediaUrl) : null
      if (existing?.error) throw new Error('Unable to check whether the attachment was sent. Please try again.')
      let savedReply = existing?.data
      if (!savedReply) {
        const { data, error } = await supabase.from('messages')
          .insert({ conversationId, text, senderId: adminId, sentAsShop: false, readBy: [adminId], ...uploaded })
          .select('id, timestamp, readBy')
          .single()
        savedReply = data ?? (uploaded ? (await findSentAttachment(uploaded.mediaUrl)).data : null)
        if (!savedReply) throw error || new Error('Unable to confirm that the reply was sent.')
      }
      saved = true

      if (clearDraft) setDrafts(previous => ({ ...previous, [draftKey]: '' }))
      scrollAfterSend.current = conversationId
      setThreadRefresh(value => value + 1)
      const previousHiddenFor = conversation.hiddenFor ?? []
      const hiddenFor = previousHiddenFor.filter(id => id !== adminId && id !== recipientId)
      const lastMessage = {
        id: savedReply.id,
        text: getMessagePreviewLabel({ text, ...uploaded }) || 'Encrypted message',
        mediaType: uploaded?.mediaType ?? null,
        senderId: adminId,
        timestamp: savedReply.timestamp,
        readBy: savedReply.readBy ?? [adminId],
      }
      const { error: previewError } = await supabase.from('conversations').update({
        updatedAt: savedReply.timestamp,
        lastMessage,
        ...(hiddenFor.length !== previousHiddenFor.length ? { hiddenFor } : {}),
      }).eq('id', conversationId).lte('updatedAt', savedReply.timestamp)
      setConversations(previous => {
        const current = previous.find(item => item.id === conversationId)
        if (toMillis(current?.updatedAt) > toMillis(savedReply.timestamp)) return previous
        return [{ ...conversation, ...current, hiddenFor, lastMessage, updatedAt: savedReply.timestamp }, ...previous.filter(item => item.id !== conversationId)]
      })
      if (previewError) setActionError('Reply sent. The conversation preview could not be updated.')
      return true
    } catch (cause) {
      setActionError(saved
        ? 'Reply sent. The conversation preview could not be updated.'
        : cause instanceof Error ? cause.message : 'Unable to send the reply. Please try again.')
      return saved
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }

  const selectView = (conversationsView: boolean) => {
    setActionError('')
    setCompactThreadOpen(false)
    setSearchParams(previous => {
      const next = new URLSearchParams(previous)
      next.delete('conversation')
      if (conversationsView) next.set('view', 'conversations')
      else next.delete('view')
      return next
    })
  }

  const selectConversation = (id: string) => {
    setActionError('')
    setCompactThreadOpen(true)
    setSearchParams(previous => {
      const next = new URLSearchParams(previous)
      next.set('conversation', id)
      return next
    })
  }

  const partner = userInfoMap[recipientId]
  const recipientName = partner?.fullName?.trim() || activeRequest?.email || partner?.email || `User ${recipientId.slice(0, 6)}`
  const partnerAvatar = partner?.photoURL?.trim() || getDefaultAvatar(partner?.gender)
  const hasThread = Boolean(activeRequest || activeConversation)
  const today = new Date().toDateString()

  return (
    <section className="admin-support-page" aria-label="Support inbox">
      <div className={`admin-support-workspace${compactThreadOpen && hasThread ? ' has-compact-thread' : ''}`}>
        <aside className="admin-support-sidebar" aria-label="Support inbox">
          <div className="admin-support-sidebar-header">
            <h2>Support Inbox {showingConversations && <span>({conversationItems.length})</span>}</h2>
          </div>
          <div className="admin-support-views" role="group" aria-label="Support inbox views">
            <button type="button" aria-pressed={!showingConversations} onClick={() => selectView(false)}>Requests</button>
            <button type="button" aria-pressed={showingConversations} onClick={() => selectView(true)}>Conversations</button>
          </div>
          {showingConversations ? (
            <>
              <div className="admin-support-list-tools">
                <AdminInboxSearch label="Search conversations" value={conversationSearch} onChange={setConversationSearch} />
              </div>
              <div className="admin-support-list-scroll" aria-label="Conversations">
                {loading && <p className="admin-support-status" role="status">Loading conversations…</p>}
                {conversationError && <p className="admin-support-status" role="alert">{conversationError}</p>}
                {!loading && !conversationError && visibleConversations.length === 0 && (
                  <p className="admin-support-status">{conversationFilter ? 'No matching conversations.' : 'No support conversations yet.'}</p>
                )}
                {visibleConversations.map(item => (
                  <button type="button" key={item.id} className="admin-support-inbox-item" aria-pressed={item.id === activeConversationId} onClick={() => selectConversation(item.id)}>
                    <img src={item.avatarSrc} alt="" className="admin-support-avatar" />
                    <span className="admin-support-item-copy">
                      <span className="admin-support-item-heading"><strong>{item.title}</strong><span>{item.time}</span></span>
                      <span className="admin-support-item-preview">{item.preview}</span>
                    </span>
                    {item.unread > 0 && <span className="admin-support-unread" aria-label={`${item.unread} unread`}>{item.unread}</span>}
                  </button>
                ))}
              </div>
            </>
          ) : adminId && (
            <AdminContactMessages key={adminId} selectedId={activeRequest?.id} onSelect={item => {
              setSelectedRequest(item)
              setActionError('')
              setCompactThreadOpen(true)
            }} />
          )}
        </aside>

        <section className="admin-support-detail" aria-label="Support thread">
          {!hasThread ? (
            <p className="admin-support-empty">{showingConversations ? 'Select a conversation.' : 'Select a contact request to read and reply.'}</p>
          ) : (
            <>
              <header className="admin-support-thread-header">
                <button type="button" className="admin-support-back admin-support-link-button" aria-label="Back to inbox" onClick={() => setCompactThreadOpen(false)}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m14 5-7 7 7 7" /></svg>
                </button>
                <img src={partnerAvatar} alt="" className="admin-support-avatar" />
                <div className="admin-support-thread-identity">
                  <details className="admin-support-thread-actions" key={draftKey}>
                    <summary aria-label={`Thread actions for ${activeRequest?.subject || recipientName}`}>
                      <strong>{activeRequest?.subject || recipientName}</strong>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                    </summary>
                    <div>
                      {recipientId && <Link to={`/admin/users/${encodeURIComponent(recipientId)}`}>View profile</Link>}
                      {showingConversations && activeConversation && (
                        <>
                          <button type="button" onClick={() => void setConversationReadState(activeConversation.id, true)}>Mark read</button>
                          <button type="button" onClick={() => void setConversationReadState(activeConversation.id, false)}>Mark unread</button>
                          <button type="button" onClick={() => confirmDeleteConversation(activeConversation.id, recipientName)}>Delete conversation</button>
                        </>
                      )}
                    </div>
                  </details>
                  <p>{activeRequest ? recipientName : 'Support conversation'}</p>
                </div>
                {activeConversation && messages.length > 0 && <AttentionRecord admin pages={['/admin/support']} target={activeConversation.id} keys={['conversationId']} />}
              </header>

              <div className="admin-support-thread-body" ref={threadBodyRef}>
                <div className="admin-support-thread-content">
                  {activeRequest && (
                    <article className="admin-support-original-request">
                      <header><strong>Original request</strong><time dateTime={activeRequest.createdAt}>{toDateText(activeRequest.createdAt)}</time></header>
                      <p>{activeRequest.message}</p>
                    </article>
                  )}
                  {loadingMessages && <p className="admin-support-status" role="status">Loading messages…</p>}
                  {threadError && <p className="admin-support-status" role="alert">{threadError}</p>}
                  {showingConversations && !loadingMessages && !threadError && messages.length === 0 && <p className="admin-support-status">No messages yet.</p>}
                  <div role="log" aria-label="Messages">
                    {messages.map((item, index) => {
                      const mine = item.senderId === adminId
                      const avatarSrc = mine ? admin?.user_metadata?.avatar_url || APP_ICON_TRANSPARENT_URL : partnerAvatar
                      const date = toDate(item.timestamp)
                      const day = date?.toDateString()
                      const previousDay = toDate(messages[index - 1]?.timestamp)?.toDateString()
                      return (
                        <Fragment key={item.id}>
                          {date && day !== previousDay && (
                            <div className="admin-support-message-day">
                              <time dateTime={date.toISOString()}>{day === today ? 'Today' : date.toLocaleDateString()}</time>
                            </div>
                          )}
                          <div className={`admin-support-message-row${mine ? ' is-mine' : ''}`}>
                            <img src={avatarSrc} alt="" className="admin-support-message-avatar" />
                            <article className="admin-support-bubble">
                              <ChatAttachment message={item} mine={mine} onOpenPhoto={setOpenPhoto} />
                              {item.text && <p>{item.text}</p>}
                              {date && <time dateTime={date.toISOString()}>{formatTime(date)}</time>}
                            </article>
                          </div>
                        </Fragment>
                      )
                    })}
                  </div>
                </div>
              </div>

              {recipientId === adminId ? (
                <p className="admin-support-status">Another admin can reply to this request.</p>
              ) : recipientId && (
                <AdminSupportComposer key={`${draftKey}:${compactThreadOpen}`} text={chatInput} sending={sending} fromRequest={Boolean(activeRequest)} error={actionError}
                  onTextChange={text => setDrafts(previous => ({ ...previous, [draftKey]: text }))} onSend={sendMessage} />
              )}
            </>
          )}
        </section>
      </div>
      {openPhoto && (
        <dialog className="admin-support-photo" ref={photoDialogRef} aria-label="Shared photo" onClose={() => setOpenPhoto(null)}>
          <button type="button" className="cw-lightbox-close" aria-label="Close photo" onClick={() => photoDialogRef.current?.close()}>×</button>
          <img src={openPhoto} alt="Shared photo" />
        </dialog>
      )}
      {confirmDialog}
    </section>
  )
}

export default AdminSupportPage

