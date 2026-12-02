import { useEffect, useState } from 'react'
import { useOutletContext, useSearchParams } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import type { User } from '@supabase/supabase-js'
import ProfileLayout from './ProfileLayout'
import { useAlertDialog } from '@/hooks/useAlertDialog'

export default function ContactPage() {
  const viewer = useOutletContext<User | null>()
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)
  const [searchParams] = useSearchParams()
  const { openAlert, alertDialog } = useAlertDialog()

  useEffect(() => {
    const requestedSubject = searchParams.get('subject')
    if (requestedSubject) setSubject(requestedSubject)
  }, [searchParams])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    if (!subject.trim() || !message.trim()) {
      openAlert({
        title: 'Incomplete details',
        message: 'Please fill in both subject and message.',
        tone: 'warning',
        okLabel: 'OK',
      })
      return
    }
    if (!viewer) {
      openAlert({
        title: 'Sign in required',
        message: 'Please log in first.',
        tone: 'warning',
        okLabel: 'OK',
      })
      return
    }

    setLoading(true)
    try {
      const { error } = await supabase.from('support_messages').insert({
        userId: viewer.id,
        email: viewer.email || null,
        subject: subject.trim(),
        message: message.trim(),
        read: false,
        status: 'open',
        channel: 'web_contact',
      })
      if (error) throw error

      setSubject('')
      setMessage('')
      setSent(true)
    } catch (err: any) {
      openAlert({
        title: 'Message not sent',
        message: 'Failed to send message: ' + (err?.message || 'Unknown error'),
        tone: 'danger',
        okLabel: 'Dismiss',
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <ProfileLayout title="Contact support" subtitle="Send a question or report an issue with your account or service request.">
      <div className="contact-content">
        {sent ? (
          <div className="success-banner">
            <h2>Message sent</h2>
            <p>The support team can review your request. Replies will appear in Messages.</p>
            <button className="btn-save contact-success-action" onClick={() => window.dispatchEvent(new CustomEvent('open-chat'))}>Open Messages</button>
            <button className="btn-save contact-success-action" onClick={() => setSent(false)}>Send another message</button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="contact-form">
            <div className="form-group contact-field">
              <label htmlFor="support-subject">Subject</label>
              <input
                id="support-subject"
                type="text"
                disabled={loading}
                value={subject}
                onChange={e => setSubject(e.target.value)}
                placeholder="e.g. Payment question"
              />
            </div>
            <div className="form-group contact-field">
              <label htmlFor="support-message">Message</label>
              <textarea
                id="support-message"
                disabled={loading}
                value={message}
                onChange={e => setMessage(e.target.value)}
                placeholder="Include the relevant details and any service-request reference"
                rows={6}
                className="contact-textarea"
              />
            </div>
            <button type="submit" disabled={loading} className="btn-save">
              {loading ? 'Sending…' : 'Send message'}
            </button>
          </form>
        )}
      </div>
      {alertDialog}
    </ProfileLayout>
  )
}
