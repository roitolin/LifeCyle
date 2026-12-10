import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { NavLink } from 'react-router-dom'
import { accountLinks, accountPolicyLinks, accountSupportLinks } from '@/utils/accountNavigation'
import { useAccountProfile } from '@/hooks/useAccountProfile'
import AttentionBadge from '@/components/AttentionBadge'
import { useNotificationAttention } from '@/hooks/useNotificationAttention'
import { attentionLabel, countAttentionByPage } from '@/utils/notificationAttention'
import '@/pages/UserProfilePage.css'

const navigationGroups = [accountLinks, accountSupportLinks, accountPolicyLinks]

export default function AccountMobileNavigation({ showUnreadBadge = true }: { showUnreadBadge?: boolean }) {
  const [open, setOpen] = useState(false)
  const { user, profile, avatarSrc } = useAccountProfile()
  const email = user?.email
  const { items } = useNotificationAttention()
  const unreadCount = showUnreadBadge ? items.length : 0
  const attentionCounts = countAttentionByPage(items, false)
  const drawerId = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)

  const close = useCallback(() => {
    setOpen(false)
    triggerRef.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    if (!open) return
    const previousOverflow = document.body.style.overflow
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    const closeOnDesktop = () => {
      if (window.innerWidth > 768) setOpen(false)
    }

    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', closeOnEscape)
    window.addEventListener('resize', closeOnDesktop)
    window.addEventListener('popstate', close)
    const frame = window.requestAnimationFrame(() => closeRef.current?.focus())

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', closeOnEscape)
      window.removeEventListener('resize', closeOnDesktop)
      window.removeEventListener('popstate', close)
      window.cancelAnimationFrame(frame)
    }
  }, [close, open])

  const keepFocusInDrawer = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Tab') return
    const items = event.currentTarget.querySelectorAll<HTMLElement>('button, a[href]')
    const first = items[0]
    const last = items[items.length - 1]
    const boundary = event.shiftKey ? first : last
    const destination = event.shiftKey ? last : first
    if (document.activeElement !== boundary) return
    event.preventDefault()
    destination?.focus()
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="profile-mobile-menu-trigger"
        onClick={() => setOpen(true)}
        aria-label={attentionLabel('Open account navigation', unreadCount)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={drawerId}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        <AttentionBadge count={unreadCount} />
      </button>
      {createPortal(
        <div className="profile-mobile-menu-layer" data-open={open} inert={!open}>
          <button type="button" className="profile-mobile-menu-backdrop" onClick={close} tabIndex={-1} aria-label="Close account navigation" />
          <aside id={drawerId} className="profile-mobile-menu" role="dialog" aria-modal="true" aria-label="Account navigation" onKeyDown={keepFocusInDrawer}>
            <div className="profile-mobile-menu-head">
              <span>Menu</span>
              <button ref={closeRef} type="button" className="profile-mobile-menu-close" onClick={close} aria-label="Close account navigation">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
              </button>
            </div>
            <div className="profile-mobile-menu-profile">
              {avatarSrc
                ? <img src={avatarSrc} alt="" className="profile-mobile-menu-avatar" />
                : <span className="profile-mobile-menu-avatar" aria-hidden="true" />}
              <div>
                <strong>{profile?.fullName || 'My account'}</strong>
                {email && <span>{email}</span>}
              </div>
            </div>
            <nav className="profile-mobile-nav" aria-label="Mobile account navigation">
              {navigationGroups.map(links => (
                <div key={links[0].to} className="profile-mobile-nav-group">
                  {links.map(link => {
                    const count = attentionCounts.get(link.to) ?? 0
                    return <NavLink key={link.to} to={link.to} onClick={close} aria-label={attentionLabel(link.label, count)}>{link.label}<AttentionBadge count={count} /></NavLink>
                  })}
                </div>
              ))}
            </nav>
          </aside>
        </div>,
        document.body,
      )}
    </>
  )
}
