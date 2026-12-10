import { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import LogoutLink from '@/components/LogoutLink'
import AttentionBadge from '@/components/AttentionBadge'
import { useNotificationAttention } from '@/hooks/useNotificationAttention'
import { attentionLabel, countAttentionByPage } from '@/utils/notificationAttention'
import { useAccountProfile } from '@/hooks/useAccountProfile'
import './HeaderAccountMenu.css'

export default function HeaderAccountMenu({ task = false, showShopCenter = false, showNotifications = true, showUnreadBadge = true }: {
  task?: boolean
  showShopCenter?: boolean
  showNotifications?: boolean
  showUnreadBadge?: boolean
}) {
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const id = useId()
  const { pathname } = useLocation()
  const { items } = useNotificationAttention()
  const { user, profile, avatarSrc } = useAccountProfile()
  const counts = countAttentionByPage(items, false)
  const requestsCount = counts.get('/user/requests') ?? 0
  const paymentsCount = counts.get('/user/purchase') ?? 0
  const unreadCount = showNotifications ? items.length : requestsCount + paymentsCount
  const menuCount = showUnreadBadge && pathname !== '/user/notifications' ? unreadCount : 0
  const name = profile?.fullName || user?.email || 'Account'
  const close = () => setOpen(false)

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])

  return (
    <div
      ref={menuRef}
      className={task ? 'header-account-menu account-task-menu' : 'header-account-menu sp-user-menu'}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) close()
      }}
      onKeyDown={event => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation()
          close()
          triggerRef.current?.focus()
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className={task ? 'account-task-menu-trigger' : 'sp-user-menu-trigger'}
        aria-label={attentionLabel('Open account menu', menuCount)}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(previous => !previous)}
      >
        {avatarSrc
          ? <img src={avatarSrc} alt="" className="sp-user-avatar" width={26} height={26} />
          : <span className="sp-user-avatar" aria-hidden="true" />}
        <span className="sp-user-name">{name}</span>
        <AttentionBadge count={menuCount} />
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
          <path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="2" fill="none" />
        </svg>
      </button>
      <div
        id={id}
        hidden={!open}
        className={task ? 'account-task-menu-links' : 'sp-user-dropdown'}
      >
        <Link to="/user/profile" onClick={close}>My account</Link>
        <Link to="/user/requests" onClick={close} aria-label={attentionLabel('My Service Requests', requestsCount)}>My Service Requests <AttentionBadge count={requestsCount} /></Link>
        {paymentsCount > 0 && <Link to="/user/purchase" onClick={close} aria-label={attentionLabel('My Payments', paymentsCount)}>My Payments <AttentionBadge count={paymentsCount} /></Link>}
        {showNotifications && pathname !== '/user/notifications' && (
          <Link to="/user/notifications" onClick={close} aria-label={attentionLabel('Notifications', items.length)}>Notifications <AttentionBadge count={items.length} /></Link>
        )}
        {showShopCenter && <Link to="/seller" onClick={close}>Shop Center</Link>}
        <Link to="/auth/switch-account" className="sp-dropdown-switch" onClick={close}>Switch account</Link>
        <LogoutLink onClick={close}>Log out</LogoutLink>
      </div>
    </div>
  )
}
