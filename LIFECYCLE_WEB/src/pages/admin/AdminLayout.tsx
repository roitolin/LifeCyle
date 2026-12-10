import { Suspense, useCallback, useEffect, useRef, useState, type UIEvent } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import type { User } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { APP_ICON_TRANSPARENT_URL } from '@/assets/appIconAssets'
import { useAccountProfile } from '@/hooks/useAccountProfile'
import { forgetWebRememberedAccount } from '@/utils/webDeviceAccounts'
import { logWebAdminActivity, recordWebAdminLoginActivity } from '@/utils/adminActivity'
import { useConfirmDialog } from '@/hooks/useConfirmDialog'
import NotificationDropdown from '@/components/NotificationDropdown'
import AttentionBadge from '@/components/AttentionBadge'
import { useNotificationAttention } from '@/hooks/useNotificationAttention'
import { adminAttentionDestination, attentionLabel, countAttentionByPage } from '@/utils/notificationAttention'
import RouteLoading from '@/components/RouteLoading'
import WorkspacePageSearch from '@/components/WorkspacePageSearch'
import '@/components/ContentSkeleton.css'
import { adminHomePath, adminNavGroups } from './adminNavigation'
import './AdminLayout.css'
import './AdminShellNavigation.css'

type AdminRole = 'super_admin' | 'admin' | 'user'
const MOBILE_NAVIGATION = '(max-width: 700px)'
const NARROW_HEADER = '(max-width: 420px)'

function AdminLayout() {
  const navigate = useNavigate()
  const location = useLocation()
  const [user, setUser] = useState<User | null>(null)
  const [userRole, setUserRole] = useState<AdminRole>('user')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [isMobile, setIsMobile] = useState(() => window.matchMedia(MOBILE_NAVIGATION).matches)
  const [isNarrowHeader, setIsNarrowHeader] = useState(() => window.matchMedia(NARROW_HEADER).matches)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [sidebarScrolled, setSidebarScrolled] = useState(false)
  const [workspaceScrollDirection, setWorkspaceScrollDirection] = useState<'up' | 'down' | null>(null)
  const [menuLocation, setMenuLocation] = useState<string | null>(null)
  const menuOpen = menuLocation === location.key
  const { profile, avatarSrc } = useAccountProfile()
  const menuWrapRef = useRef<HTMLDivElement>(null)
  const menuTriggerRef = useRef<HTMLButtonElement>(null)
  const sidebarRef = useRef<HTMLElement>(null)
  const sidebarToggleRef = useRef<HTMLButtonElement>(null)
  const lastWorkspaceScrollTop = useRef(0)
  const lastTrackedClickRef = useRef({ signature: '', time: 0 })
  const { openConfirm, confirmDialog } = useConfirmDialog()
  const { items: unseenItems } = useNotificationAttention()
  const attentionCounts = countAttentionByPage(unseenItems, true)
  const hasNotificationBell = !isNarrowHeader && location.pathname === adminHomePath
  const navigationUnreadCount = hasNotificationBell ? 0 : unseenItems.length

  useEffect(() => {
    if (!menuOpen) return undefined
    const handlePointerDown = (event: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(event.target as Node)) {
        setMenuLocation(null)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuLocation(null)
        menuTriggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuOpen])

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    const loadProfile = async () => {
      if (!user) return
      try {
        const { data } = await supabase
          .from('users')
          .select('role')
          .eq('id', user.id)
          .maybeSingle()
        setUserRole((String(data?.role || 'user').toLowerCase() as AdminRole) || 'user')
      } catch {
        setUserRole('user')
      }
    }
    void loadProfile()

    if (!user) return undefined
    const channel = supabase
      .channel(`admin-header-profile-${user.id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'users', filter: `id=eq.${user.id}` },
        () => void loadProfile(),
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [user])

  const isRootAdmin = userRole === 'super_admin' || userRole === 'admin'
  const adminRoleLabel = userRole === 'super_admin' ? 'System Admin' : 'Admin'
  const adminTitle = `${adminRoleLabel} Console`
  const navigationGroups = adminNavGroups
    .map(group => ({
      ...group,
      items: group.items.filter(item => item.superAdminOnly ? userRole === 'super_admin' : !item.restricted || isRootAdmin),
    }))
    .filter(group => group.items.length > 0)
  const searchPages = navigationGroups.flatMap(group => group.items.map(item => ({ ...item, section: group.label })))
  const activePage = searchPages.find(({ to }) => location.pathname === to || location.pathname.startsWith(to + '/'))
  const handleLogout = async () => {
    await Promise.allSettled([
      recordWebAdminLoginActivity('logout', userRole),
      logWebAdminActivity({
        adminId: user?.id,
        action: 'logout_clicked',
        targetType: 'security',
        targetId: user?.id,
        summary: 'Signed out of the admin web console.',
      }),
    ])
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    if (error) throw error
    if (user?.id) forgetWebRememberedAccount(user.id)
    navigate('/')
  }

  const confirmLogout = () => {
    setMenuLocation(null)
    openConfirm({
      title: 'Log Out',
      message: 'Are you sure you want to log out?',
      confirmLabel: 'Log Out',
      cancelLabel: 'Cancel',
      pendingLabel: 'Logging out...',
      tone: 'session',
      onConfirm: handleLogout,
    })
  }

  useEffect(() => {
    if (!user || !['admin', 'super_admin'].includes(userRole)) return
    void logWebAdminActivity({
      adminId: user.id,
      action: 'screen_viewed',
      targetType: 'screen',
      targetId: location.pathname,
      summary: `Opened ${location.pathname.replace('/admin/', '').replace(/-/g, ' ') || 'admin console'}.`,
      metadata: { role: userRole, path: location.pathname },
    })
  }, [location.pathname, user, userRole])

  const handleAdminClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!user || !['admin', 'super_admin'].includes(userRole)) return
    const element = (event.target as Element).closest<HTMLElement>('button, a, [role=button]')
    if (!element || element.dataset.noActivity === 'true') return
    const label = String(element.getAttribute('aria-label') || element.getAttribute('title') || element.textContent || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120)
    if (!label) return
    const signature = `${location.pathname}:${label}`
    const now = Date.now()
    if (lastTrackedClickRef.current.signature === signature && now - lastTrackedClickRef.current.time < 700) return
    lastTrackedClickRef.current = { signature, time: now }
    void logWebAdminActivity({
      adminId: user.id,
      action: 'control_clicked',
      targetType: 'control',
      targetId: location.pathname,
      summary: `Clicked ${label}.`,
      metadata: { role: userRole, path: location.pathname, control: element.tagName.toLowerCase() },
    })
  }

  useEffect(() => {
    const viewport = window.matchMedia(MOBILE_NAVIGATION)
    const narrowHeader = window.matchMedia(NARROW_HEADER)
    const handleViewportChange = (event: MediaQueryListEvent) => {
      setIsMobile(event.matches)
      if (!event.matches) setMobileSidebarOpen(false)
    }
    const handleHeaderChange = (event: MediaQueryListEvent) => setIsNarrowHeader(event.matches)
    viewport.addEventListener('change', handleViewportChange)
    narrowHeader.addEventListener('change', handleHeaderChange)
    return () => {
      viewport.removeEventListener('change', handleViewportChange)
      narrowHeader.removeEventListener('change', handleHeaderChange)
    }
  }, [])

  const closeMobileSidebar = useCallback(() => {
    setMobileSidebarOpen(false)
    sidebarToggleRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!mobileSidebarOpen) return
    sidebarRef.current?.querySelector('a')?.focus({ preventScroll: true })
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) closeMobileSidebar()
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [mobileSidebarOpen, closeMobileSidebar])

  const handleSidebarToggle = () => {
    if (isMobile) {
      setMobileSidebarOpen(previous => !previous)
      return
    }
    setSidebarOpen((previous) => !previous)
  }

  const handleWorkspaceScroll = (event: UIEvent<HTMLElement>) => {
    const { scrollTop, scrollHeight, clientHeight } = event.currentTarget
    const nextScrollTop = Math.max(0, Math.min(scrollTop, scrollHeight - clientHeight))
    const previousScrollTop = lastWorkspaceScrollTop.current
    if (nextScrollTop === previousScrollTop) return

    lastWorkspaceScrollTop.current = nextScrollTop
    setWorkspaceScrollDirection(nextScrollTop < previousScrollTop ? 'up' : 'down')
  }

  return (
    <div
      className={[
        'admin-console-shell admin-shell-layout',
        !sidebarOpen && 'admin-sidebar-collapsed',
        mobileSidebarOpen && 'admin-drawer-open',
      ].filter(Boolean).join(' ')}
      onClickCapture={handleAdminClick}
    >
      <header className="admin-topbar" data-scroll-direction={workspaceScrollDirection} data-sidebar-scrolled={sidebarScrolled}>
        <div className="admin-topbar-brand">
          <Link to={adminHomePath} className="admin-topbar-brand-link" aria-label={`LifeCycle ${adminTitle}`} onClick={() => setMobileSidebarOpen(false)}>
            <img src={APP_ICON_TRANSPARENT_URL} alt="" />
            <span className="admin-topbar-wordmark">
              <strong>LifeCycle</strong>
              <small>{adminRoleLabel}</small>
            </span>
          </Link>
          <button
            type="button"
            ref={sidebarToggleRef}
            className="admin-sidebar-toggle"
            onClick={handleSidebarToggle}
            aria-label={attentionLabel('Toggle admin navigation', navigationUnreadCount)}
            aria-controls="admin-sidebar"
            aria-expanded={isMobile ? mobileSidebarOpen : sidebarOpen}
            title="Toggle admin navigation"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
              <rect x="3" y="5" width="18" height="14" rx="2.5" />
              <path d="M9 5v14" />
            </svg>
            <AttentionBadge count={navigationUnreadCount} />
          </button>
        </div>

        <span className="admin-topbar-page">{activePage?.label ?? adminTitle}</span>
        <WorkspacePageSearch label="Search admin pages" pages={searchPages} onSelect={() => setMobileSidebarOpen(false)} />

        <div className="user-header-right">
          {hasNotificationBell && (
            <NotificationDropdown
              variant="seller-centre"
              className="admin-home-notifications"
              routeResolver={adminAttentionDestination}
              viewAllPath="/user/notifications"
            />
          )}

          <div className="user-menu-wrap" ref={menuWrapRef}>
            <button
              type="button"
              ref={menuTriggerRef}
              className="user-profile-trigger"
              onClick={() => setMenuLocation(menuOpen ? null : location.key)}
              aria-label="Admin profile menu"
              aria-expanded={menuOpen}
              aria-controls="admin-profile-menu"
            >
              {avatarSrc
                ? <img src={avatarSrc} alt="" className="user-avatar" />
                : <span className="user-avatar" aria-hidden="true" />}
              <span className="user-profile-name">{profile?.fullName?.trim() || 'Admin'}</span>
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={`user-arrow${menuOpen ? ' open' : ''}`}
                aria-hidden="true"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>

            <div
              id="admin-profile-menu"
              className={`user-dropdown${menuOpen ? ' is-open' : ''}`}
              hidden={!menuOpen}
            >
              {location.pathname !== adminHomePath && (
                <Link to="/user/notifications" className="user-dropdown-item" onClick={() => setMenuLocation(null)}>
                  Notifications
                </Link>
              )}
              <Link to="/auth/switch-account" className="user-dropdown-item" onClick={() => setMenuLocation(null)}>
                Switch account
              </Link>
              <button
                type="button"
                className="user-dropdown-item"
                data-no-activity="true"
                onClick={confirmLogout}
              >
                Log out
              </button>
            </div>
          </div>
        </div>
      </header>

      <button
        type="button"
        className="admin-sidebar-backdrop"
        onClick={closeMobileSidebar}
        aria-label="Close admin navigation"
        aria-hidden={!mobileSidebarOpen}
        disabled={!mobileSidebarOpen}
        tabIndex={-1}
        data-no-activity="true"
      />

      <aside
        id="admin-sidebar"
        className="admin-sidebar"
        ref={sidebarRef}
        aria-hidden={isMobile ? !mobileSidebarOpen : undefined}
        inert={isMobile && !mobileSidebarOpen}
        onScroll={event => setSidebarScrolled(event.currentTarget.scrollTop > 0)}
      >
        <nav className="admin-sidebar-nav" aria-label="Admin navigation">
          {navigationGroups.map(group => (
            <div className="admin-sidebar-group" key={group.label}>
              <h2>{group.label}</h2>
              {group.items.map(item => {
                const count = attentionCounts.get(item.to) ?? 0
                const label = attentionLabel(item.label, count)
                return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === adminHomePath}
                  aria-label={label}
                  title={label}
                  onClick={isMobile ? closeMobileSidebar : undefined}
                  className={({ isActive }) => [
                    'admin-sidebar-link',
                    item.mobileOnly && 'admin-sidebar-mobile-only',
                    isActive && 'active',
                  ].filter(Boolean).join(' ')}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    {item.icon}
                  </svg>
                  <span className="admin-sidebar-label">{item.label}</span>
                  <AttentionBadge count={count} />
                </NavLink>
                )
              })}
            </div>
          ))}
        </nav>
      </aside>

      <main className="admin-workspace" onScroll={handleWorkspaceScroll}>
        <Suspense fallback={<div className="user-content admin-content-full-bleed"><RouteLoading /></div>}>
          <div key={location.pathname} className="user-content admin-content-full-bleed lc-page-enter">
            <Outlet context={user} />
          </div>
        </Suspense>
      </main>
      {confirmDialog}
    </div>
  )
}

export default AdminLayout
