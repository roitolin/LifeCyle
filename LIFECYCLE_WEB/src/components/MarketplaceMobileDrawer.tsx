import type { ReactNode, RefObject } from 'react'
import { Link } from 'react-router-dom'
import LogoutLink from '@/components/LogoutLink'
import { useAccountProfile } from '@/hooks/useAccountProfile'
import { announcementsPath } from '@/utils/announcementPaths'
import './MarketplaceMobileDrawer.css'

type DrawerIconName = 'home' | 'account' | 'shop' | 'messages' | 'requests' | 'notifications' | 'help' | 'announcements'

const DRAWER_ICON_PATHS: Record<DrawerIconName, ReactNode> = {
  home: <><path d='m3 11 9-8 9 8' /><path d='M5 10v10h14V10' /><path d='M9 20v-6h6v6' /></>,
  account: <><circle cx='12' cy='8' r='4' /><path d='M4.5 21a7.5 7.5 0 0 1 15 0' /></>,
  shop: <><path d='M4 10v10h16V10' /><path d='M3 10 5 4h14l2 6' /><path d='M3 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0' /><path d='M9 20v-6h6v6' /></>,
  messages: <><path d='M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4Z' /><path d='M8 9h8M8 13h5' /></>,
  requests: <><rect x='5' y='4' width='14' height='17' rx='2' /><rect x='9' y='2' width='6' height='4' rx='1' /><path d='M9 11h6M9 15h6' /></>,
  notifications: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21a2 2 0 0 0 4 0" /></>,
  help: <><circle cx='12' cy='12' r='9' /><path d='M9.7 9a2.5 2.5 0 1 1 3.7 2.2c-.9.5-1.4 1.1-1.4 2.3' /><path d='M12 17h.01' /></>,
  announcements: <><path d='m3 11 18-5v12L3 14v-3Z' /><path d='m6 14 1 6h4l-1-5' /></>,
}

function DrawerIcon({ name }: { name: DrawerIconName }) {
  return (
    <svg className='marketplace-mobile-nav-icon' viewBox='0 0 24 24' aria-hidden='true'>
      {DRAWER_ICON_PATHS[name]}
    </svg>
  )
}

type MarketplaceMobileDrawerProps = {
  isOpen: boolean
  onClose: () => void
  closeButtonRef: RefObject<HTMLButtonElement | null>
  isLoggedIn: boolean
  accountPath: string
  serviceRequestsPath: string
  helpPath: string
  onOpenMessages: () => void
}

export default function MarketplaceMobileDrawer({
  isOpen,
  onClose,
  closeButtonRef,
  isLoggedIn,
  accountPath,
  serviceRequestsPath,
  helpPath,
  onOpenMessages,
}: MarketplaceMobileDrawerProps) {
  const { user, profile, avatarSrc } = useAccountProfile()
  return (
    <div className='sp-mobile-menu-layer marketplace-mobile-drawer-layer' data-open={isOpen} inert={!isOpen}>
      <button type='button' className='sp-mobile-menu-backdrop' onClick={onClose} aria-label='Close navigation menu' />
      <aside className='sp-mobile-menu marketplace-mobile-drawer' role='dialog' aria-modal='true' aria-label='Navigation menu'>
        <div className='sp-mobile-menu-head'>
          <span>Menu</span>
          <button ref={closeButtonRef} type='button' className='sp-mobile-menu-close' onClick={onClose} aria-label='Close navigation menu'>
            <svg viewBox='0 0 24 24' aria-hidden='true'><path d='m6 6 12 12M18 6 6 18' /></svg>
          </button>
        </div>

        {isLoggedIn ? (
          <div className='sp-mobile-menu-profile'>
            {avatarSrc
              ? <img src={avatarSrc} alt='' className='sp-mobile-menu-avatar' />
              : <span className='sp-mobile-menu-avatar' aria-hidden='true' />}
            <div className='sp-mobile-menu-profile-copy'>
              <strong>{profile?.fullName || 'My account'}</strong>
              <span>{user?.email}</span>
            </div>
            <div className='sp-mobile-menu-profile-actions'>
              <LogoutLink className='sp-mobile-menu-profile-action sp-mobile-menu-logout' onClick={onClose}>Log out</LogoutLink>
            </div>
          </div>
        ) : (
          <div className='sp-mobile-menu-guest-actions'>
            <Link className='sp-mobile-menu-profile-action' to='/login' onClick={onClose}>Sign in</Link>
            <Link className='sp-mobile-menu-profile-action sp-mobile-menu-primary' to='/register' onClick={onClose}>Sign up</Link>
          </div>
        )}

        <nav className='sp-mobile-menu-nav' aria-label='Mobile navigation'>
          <Link to='/funeral' onClick={onClose}><DrawerIcon name='home' />Home</Link>
          <Link to={accountPath} onClick={onClose}><DrawerIcon name='account' />My Account</Link>
          <Link to='/seller' onClick={onClose}><DrawerIcon name='shop' />Shop Center</Link>
          <button type='button' onClick={onOpenMessages}><DrawerIcon name='messages' />Messages</button>
          <Link to={announcementsPath} onClick={onClose}><DrawerIcon name='announcements' />Announcements</Link>
          {isLoggedIn && <Link to="/user/notifications" onClick={onClose}><DrawerIcon name="notifications" />Notifications</Link>}
          <Link to={serviceRequestsPath} onClick={onClose}><DrawerIcon name='requests' />My Service Requests</Link>
          <Link to={helpPath} onClick={onClose}><DrawerIcon name='help' />Help Centre</Link>
        </nav>
      </aside>
    </div>
  )
}
