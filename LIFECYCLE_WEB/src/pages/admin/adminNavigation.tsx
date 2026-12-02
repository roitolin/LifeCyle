import type { ReactNode } from 'react'

type AdminNavItem = {
  to: string
  label: string
  icon: ReactNode
  keywords?: string
  restricted?: boolean
  superAdminOnly?: boolean
  mobileOnly?: boolean
}

type AdminNavGroup = {
  label: string
  items: AdminNavItem[]
}

export const adminHomePath = '/admin/dashboard'

export const adminNavGroups: AdminNavGroup[] = [
  {
    label: 'Workspace',
    items: [
      { to: adminHomePath, label: 'Dashboard', keywords: 'overview home', icon: <path d="M3 11 12 3l9 8v10h-7v-6h-4v6H3Z" /> },
      { to: '/admin/analytics', label: 'Analytics', keywords: 'reports metrics', restricted: true, icon: <path d="M5 19v-7m7 7V5m7 14V9M3 21h18" /> },
      { to: '/user/notifications', label: 'Notifications', mobileOnly: true, icon: <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /> },
    ],
  },
  {
    label: 'Operations',
    items: [
      { to: '/admin/funeral-shops', label: 'Funeral Shops', keywords: 'sellers applications', restricted: true, icon: <path d="M4 10 12 4l8 6v10H4Zm5 10v-6h6v6" /> },
      { to: '/admin/funeral-items', label: 'Products', keywords: 'catalog caskets items', restricted: true, icon: <path d="m4 7 8-4 8 4v10l-8 4-8-4Zm0 0 8 4 8-4m-8 4v10" /> },
      { to: '/admin/orders', label: 'Service Requests', keywords: 'orders bookings', restricted: true, icon: <path d="M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm3 6h6m-6 4h6m-6 4h4" /> },
      { to: '/admin/payments', label: 'Payments', keywords: 'transactions billing commissions', restricted: true, icon: <path d="M4 5h16v16l-4-2-4 2-4-2-4 2Zm4 5h8m-8 4h5" /> },
      { to: '/admin/payout-accounts', label: 'Withdrawal Accounts', keywords: 'payout bank settlement', restricted: true, icon: <path d="M3 6h18v12H3Zm0 4h18M6 15h4" /> },
      { to: '/admin/withdrawals', label: 'Withdrawals', keywords: 'transfer confirmations payout status', restricted: true, icon: <path d="M3 6h18v12H3Zm9 2v7m-3-3 3 3 3-3" /> },
    ],
  },
  {
    label: 'Content',
    items: [
      {
        to: '/admin/home-content', label: 'Mobile Home', restricted: true,
        icon: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="m4 17 5-4 4 3 3-3 4 4" /></>,
      },
      { to: '/admin/app-link', label: 'Install App Link', keywords: 'download', restricted: true, icon: <path d="M12 4v10m-4-4 4 4 4-4m-11 8h14" /> },
      { to: '/admin/announcements', label: 'Announcements', restricted: true, icon: <path d="M4 10h4l7-4v12l-7-4H4Zm11-1a3 3 0 0 1 0 6m-8 0 1 5h3" /> },
    ],
  },
  {
    label: 'Administration',
    items: [
      { to: '/admin/users', label: 'Users', keywords: 'accounts members', icon: <path d="M13 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm-9 12a6 6 0 0 1 12 0m1-15a3 3 0 0 1 0 6m1 3a5 5 0 0 1 3 5" /> },
      { to: '/admin/moderation', label: 'Moderation', icon: <path d="m12 3 8 3v5c0 5-3 8-8 11-5-3-8-6-8-11V6Zm-3 9 2 2 4-4" /> },
      { to: '/admin/feedback', label: 'Feedback', keywords: 'reviews', icon: <path d="M4 5h16v11H9l-5 4Zm4 4h8m-8 3h6" /> },
      { to: '/admin/support', label: 'Messages', keywords: 'support help chat contact', icon: <path d="M4 6h16v11H9l-5 3V6Zm4 4h8m-8 3h6" /> },
      { to: '/admin/activity-logs', label: 'Activity Logs', keywords: 'audit history', icon: <path d="M3 12h4l2-5 4 10 2-5h6" /> },
      { to: '/admin/login-security', label: 'Login & Security', keywords: 'password sessions', icon: <path d="M6 11h12v10H6Zm3 0V8a3 3 0 0 1 6 0v3m-3 4v2" /> },
      { to: '/admin/security-activity', label: 'Security Activity', keywords: 'firewall attacks ddos sql injection', superAdminOnly: true, icon: <path d="m12 3 8 3v5c0 5-3 8-8 11-5-3-8-6-8-11V6l8-3Zm-5 9h3l2-4 2 7 2-3h1" /> },
      { to: '/admin/profile', label: 'Profile', keywords: 'my account', icon: <path d="M15.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM5 20a7 7 0 0 1 14 0" /> },
    ],
  },
]
