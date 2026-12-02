export const sellerNavigation = [
  {
    label: 'Workspace',
    pages: [
      { id: 'dashboard', tab: 'dashboard', label: 'Dashboard', keywords: 'overview home', icon: 'M3 11 12 3l9 8v10h-7v-6h-4v6H3Z' },
      { id: 'messages', tab: 'messages', label: 'Messages', keywords: 'chat inbox', icon: 'M4 5h16v11H9l-5 4Zm4 4h8m-8 3h6' },
      { id: 'analytics', tab: 'analytics', label: 'Analytics', keywords: 'reports performance', icon: 'M5 19v-7m7 7V5m7 14V9M3 21h18' },
    ],
  },
  {
    label: 'Operations',
    pages: [
      { id: 'orders', tab: 'orders', label: 'Service Requests', keywords: 'orders arrangement cases bookings', icon: 'M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm3 6h6m-6 4h6m-6 4h4' },
      { id: 'custom_casket', tab: 'orders', label: 'Custom Casket Requests', keywords: 'quotes custom orders', icon: 'M5 4h14v16H5Zm4 5h6m-6 4h6m-6 4h4' },
      { id: 'customers', tab: 'customers', label: 'Customers', icon: 'M13 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm-9 12a6 6 0 0 1 12 0m1-15a3 3 0 0 1 0 6m1 3a5 5 0 0 1 3 5' },
      { id: 'calendar', tab: 'calendar', label: 'Service Schedule', keywords: 'calendar appointments', icon: 'M4 6h16v15H4Zm0 4h16M8 3v5m8-5v5m-8 7h2m4 0h2' },
    ],
  },
  {
    label: 'Catalog',
    pages: [
      { id: 'products', tab: 'products', label: 'Product Catalog', keywords: 'inventory caskets', icon: 'm4 7 8-4 8 4v10l-8 4-8-4Zm0 0 8 4 8-4m-8 4v10' },
      { id: 'packages', tab: 'packages', label: 'Packages', keywords: 'bundles listings', icon: 'M4 7h16v13H4Zm-1-4h18v4H3Zm6 8h6' },
    ],
  },
  {
    label: 'Finance',
    pages: [
      { id: 'payments', tab: 'payments', label: 'Family Payments', keywords: 'customer transactions', icon: 'M4 5h16v16l-4-2-4 2-4-2-4 2Zm4 5h8m-8 4h5' },
      { id: 'withdrawals', tab: 'withdrawals', label: 'Withdrawals', keywords: 'payout bank balance accounts', icon: 'M3 6h18v12H3Zm0 4h18M6 15h4' },
      { id: 'admin_payments', tab: 'admin_payments', label: 'LifeCycle Payments', keywords: 'subscription billing commission', icon: 'M4 5h16v14H4Zm4 5h8m-8 4h5' },
    ],
  },
  {
    label: 'Shop',
    pages: [
      { id: 'settings', tab: 'settings', label: 'Profile & Settings', keywords: 'profile business information', icon: 'M5 5h14v14H5ZM8 9h8m-8 3h8m-8 3h5' },
      { id: 'help', label: 'Guides & FAQs', keywords: 'help center support tutorials payment commission deductions cash prepaid earnings withdrawals payouts subscription receipts', icon: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4m.1 3h.01' },
      { id: 'storefront', label: 'View Storefront', keywords: 'public shop', icon: 'M4 10 12 4l8 6v10H4Zm5 10v-6h6v6' },
      { id: 'marketplace', label: 'Return to Marketplace', keywords: 'leave shop center shop centre', icon: 'M10 7 5 12l5 5m-5-5h14' },
    ],
  },
] as const

export type SellerNavigationPage = (typeof sellerNavigation)[number]['pages'][number]
