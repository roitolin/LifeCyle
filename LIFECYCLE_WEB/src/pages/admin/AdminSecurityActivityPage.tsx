import { FunctionsHttpError } from '@supabase/supabase-js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import './AdminActivityPages.css'

const categories = {
  ddos: 'DDoS mitigation',
  sql_injection: 'SQL injection rule match',
  firewall: 'Other firewall activity',
} as const

type Category = keyof typeof categories

type FirewallEvent = {
  category: Category
  rule: string
  action: string
  count: number
  host: string | null
  ip: string | null
  startTime: string
  endTime: string
}

type ActivityFeed =
  | { status: 'not_configured' }
  | { status: 'ready'; events: FirewallEvent[]; cursor: string | null; through: number }

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function formatTime(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Unavailable' : dateTime.format(date)
}

export default function AdminSecurityActivityPage() {
  const [feed, setFeed] = useState<ActivityFeed | null>(null)
  const [category, setCategory] = useState<Category | 'all'>('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const requestRef = useRef<AbortController | null>(null)

  const load = useCallback(async (page?: { cursor: string; through: number }) => {
    requestRef.current?.abort()
    const controller = new AbortController()
    requestRef.current = controller
    setLoading(true)
    setError('')
    if (!page) setFeed(null)

    try {
      const query = page ? new URLSearchParams({ cursor: page.cursor, through: String(page.through) }) : null
      const path = query ? `admin-security-activity?${query}` : 'admin-security-activity'
      const { data, error: loadError } = await supabase.functions.invoke<ActivityFeed>(path, {
        method: 'GET',
        signal: controller.signal,
      })
      if (loadError instanceof FunctionsHttpError) {
        const detail = await loadError.context.json().catch(() => null)
        const message = typeof detail?.error === 'string' ? detail.error : 'Security activity could not be loaded.'
        if (!controller.signal.aborted && [401, 403].includes(loadError.context.status)) setFeed(null)
        throw new Error(message)
      }
      if (loadError || !data) throw new Error('Security activity could not be loaded.')
      if (controller.signal.aborted) return

      setFeed(previous => page && previous?.status === 'ready' && data.status === 'ready'
        ? { ...data, events: [...previous.events, ...data.events] }
        : data)
    } catch (caught) {
      if (!controller.signal.aborted) {
        setError(caught instanceof Error ? caught.message : 'Security activity could not be loaded.')
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
    return () => requestRef.current?.abort()
  }, [load])

  const visible = feed?.status === 'ready'
    ? feed.events.filter(event => category === 'all' || event.category === category)
    : []
  const cursor = feed?.status === 'ready' ? feed.cursor : null

  return (
    <section className="panel admin-security-panel">
      <div className="admin-page-heading">
        <div className="admin-page-title-wrap">
          <div>
            <h2>Security Activity</h2>
            <p className="panel-sub">Vercel firewall activity from the last 24 hours, including DDoS mitigation and enabled rule matches.</p>
          </div>
        </div>
        <button type="button" className="admin-page-action lc-refresh-button" onClick={() => void load()} disabled={loading}>
          Refresh activity
        </button>
      </div>

      {error && <p className="admin-inline-alert error" role="alert">{error}</p>}
      {loading && <p className="panel-sub" role="status">{feed ? 'Loading older activity…' : 'Checking firewall activity…'}</p>}
      {feed?.status === 'not_configured' && (
        <div className="admin-empty-state">
          Firewall activity is awaiting a Vercel project connection.
        </div>
      )}

      {feed?.status === 'ready' && (
        <>
          <div className="activity-filters" role="group" aria-label="Filter security activity">
            <button type="button" className={category === 'all' ? 'active' : ''} aria-pressed={category === 'all'} onClick={() => setCategory('all')}>All activity</button>
            {(Object.keys(categories) as Category[]).map(value => (
              <button key={value} type="button" className={category === value ? 'active' : ''} aria-pressed={category === value} onClick={() => setCategory(value)}>
                {categories[value]}
              </button>
            ))}
          </div>

          {!visible.length ? (
            <div className="admin-empty-state">No matching firewall activity in the loaded results.</div>
          ) : (
            <div className="table-wrap security-table-wrap">
              <table className="request-table security-table" aria-label="Firewall activity">
                <thead><tr><th scope="col">Activity</th><th scope="col">Action</th><th scope="col">Source IP</th><th scope="col">Host</th><th scope="col">Requests</th><th scope="col">First seen</th></tr></thead>
                <tbody>
                  {visible.map((event, index) => (
                    <tr key={index}>
                      <td data-label="Activity">
                        <div>
                          <strong>{categories[event.category]}</strong>
                          {event.rule !== categories[event.category] && <small>{event.rule}</small>}
                        </div>
                      </td>
                      <td data-label="Action">{event.action.replaceAll('_', ' ')}</td>
                      <td data-label="Source IP">{event.ip || 'Unavailable'}</td>
                      <td data-label="Host">{event.host || 'Unavailable'}</td>
                      <td data-label="Requests">{event.count.toLocaleString()}</td>
                      <td data-label="First seen"><div>{formatTime(event.startTime)}{event.endTime !== event.startTime && <small>Last seen {formatTime(event.endTime)}</small>}</div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {cursor && (
            <button type="button" className="admin-page-action justify-self-start" onClick={() => void load({ cursor, through: feed.through })} disabled={loading}>
              Load older activity
            </button>
          )}
        </>
      )}
    </section>
  )
}
