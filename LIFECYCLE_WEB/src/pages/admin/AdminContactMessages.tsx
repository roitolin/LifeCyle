import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { toDate, toDateText } from './adminHelpers'

export type ContactMessage = {
  id: string
  userId: string
  email: string | null
  subject: string
  message: string
  createdAt: string
}

const PAGE_SIZE = 20
const INBOX_REFRESH_MS = 15_000

export function AdminInboxSearch({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return (
    <label className="admin-support-search">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        <circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" />
      </svg>
      <input type="search" aria-label={label} placeholder={label} value={value} maxLength={120} onChange={event => onChange(event.target.value)} />
    </label>
  )
}

export default function AdminContactMessages({ selectedId, onSelect }: { selectedId?: string; onSelect: (message: ContactMessage) => void }) {
  const [page, setPage] = useState(0)
  const [refresh, setRefresh] = useState(0)
  const [search, setSearch] = useState('')
  const subject = search.trim()
  const [result, setResult] = useState<{ page: number; subject: string; messages: ContactMessage[]; error: string }>()
  const current = result?.page === page && result.subject === subject ? result : undefined

  useEffect(() => {
    const controller = new AbortController()
    let running = false
    const load = async () => {
      if (running || controller.signal.aborted) return
      running = true
      try {
        const start = page * PAGE_SIZE
        let request = supabase
          .from('support_messages')
          .select('id, userId, email, subject, message, createdAt')
        if (subject) request = request.ilike('subject', `%${subject.replace(/[\\%_]/g, '\\$&')}%`)
        const { data, error } = await request
          .order('createdAt', { ascending: false })
          .order('id', { ascending: false })
          .range(start, start + PAGE_SIZE)
          .abortSignal(controller.signal)
        if (error) throw error
        if (!controller.signal.aborted) setResult({ page, subject, messages: data ?? [], error: '' })
      } catch {
        if (!controller.signal.aborted) {
          setResult(previous => ({
            page,
            subject,
            messages: previous?.page === page && previous.subject === subject ? previous.messages : [],
            error: 'Unable to load contact messages. Try refreshing the inbox.',
          }))
        }
      } finally {
        running = false
      }
    }

    const start = window.setTimeout(load, subject ? 180 : 0)
    const refreshVisible = () => { if (!document.hidden) void load() }
    const timer = page === 0 ? window.setInterval(refreshVisible, INBOX_REFRESH_MS) : undefined
    window.addEventListener('focus', refreshVisible)
    document.addEventListener('visibilitychange', refreshVisible)
    return () => {
      controller.abort()
      window.clearTimeout(start)
      window.clearInterval(timer)
      window.removeEventListener('focus', refreshVisible)
      document.removeEventListener('visibilitychange', refreshVisible)
    }
  }, [page, refresh, subject])

  const messages = current?.messages ?? []
  const hasOlderMessages = messages.length > PAGE_SIZE
  return (
    <section className="admin-support-request-list" aria-label="Contact requests">
      <div className="admin-support-list-tools">
        <AdminInboxSearch label="Search request subjects" value={search} onChange={value => { setSearch(value); setPage(0) }} />
        <button type="button" className="admin-support-link-button" onClick={() => setRefresh(value => value + 1)}>Refresh</button>
      </div>
      <div className="admin-support-list-scroll">
        {!current && <p className="admin-support-status" role="status">Loading contact requests…</p>}
        {current?.error && <p className="admin-support-status" role="alert">{current.error}</p>}
        {current && !current.error && messages.length === 0 && <p className="admin-support-status">{subject ? 'No matching contact requests.' : 'No contact requests yet.'}</p>}
        {messages.slice(0, PAGE_SIZE).map(item => (
          <button type="button" key={item.id} className="admin-support-inbox-item" aria-pressed={selectedId === item.id} onClick={() => onSelect(item)}>
            <span className="admin-support-item-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M4 6h16v10H9l-5 3V6Z" strokeLinejoin="round" /><path d="M8 10h8m-8 3h5" strokeLinecap="round" /></svg>
            </span>
            <span className="admin-support-item-copy">
              <span className="admin-support-item-heading">
                <strong>{item.subject}</strong>
                <time dateTime={item.createdAt} title={toDateText(item.createdAt)}>{toDate(item.createdAt)?.toLocaleDateString([], { month: 'short', day: 'numeric' })}</time>
              </span>
              <span className="admin-support-item-preview">{item.email || `User ${item.userId.slice(0, 6)}`}</span>
            </span>
          </button>
        ))}
      </div>
      {(page > 0 || hasOlderMessages) && (
        <nav className="admin-support-list-meta" aria-label="Contact request pages">
          <button type="button" className="admin-support-link-button" disabled={page === 0} onClick={() => setPage(value => value - 1)}>Newer</button>
          <button type="button" className="admin-support-link-button" disabled={!hasOlderMessages} onClick={() => setPage(value => value + 1)}>Older</button>
        </nav>
      )}
    </section>
  )
}
