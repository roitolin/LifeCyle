import type { User } from '@supabase/supabase-js'
import { useEffect } from 'react'
import { Link, useOutletContext, useParams } from 'react-router-dom'
import { useAnnouncements } from '@/hooks/useAnnouncements'
import { announcementPath, announcementsPath } from '@/utils/announcementPaths'
import ProfileLayout from './ProfileLayout'
import './AnnouncementsPage.css'

const publishedDate = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium' })

export default function AnnouncementsPage() {
  const viewer = useOutletContext<User>()
  const { announcementId } = useParams()
  const { announcements, loading, loadFailed, refresh } = useAnnouncements(viewer.id, { announcementId })
  const selected = announcementId ? announcements[0] : undefined

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [announcementId])

  return (
    <ProfileLayout title={selected?.title ?? 'Announcements'} mainClassName="announcements-page"
      headerAction={announcementId && <Link to={announcementsPath} className="announcements-back">← All announcements</Link>}>
      {loading ? <p className="announcements-state" role="status">Loading announcements…</p> : loadFailed ? (
        <div className="announcements-state" role="status">
          <p>Announcements couldn’t be loaded.</p>
          <button type="button" onClick={refresh}>Try again</button>
        </div>
      ) : announcements.length === 0 ? (
        <p className="announcements-state">{announcementId ? 'This announcement is no longer available.' : 'There are no active announcements.'}</p>
      ) : (
        <div className="announcements-feed">
          {announcements.map(announcement => (
            <article className="announcements-post" key={announcement.id}>
              <div className="announcements-meta">
                {announcement.isPinned && <span>Pinned</span>}
                <time dateTime={announcement.createdAt}>{publishedDate.format(new Date(announcement.createdAt))}</time>
              </div>
              {!announcementId && <h2><Link to={announcementPath(announcement.id)}>{announcement.title}</Link></h2>}
              <p className="announcements-body">{announcement.body}</p>
            </article>
          ))}
        </div>
      )}
    </ProfileLayout>
  )
}
