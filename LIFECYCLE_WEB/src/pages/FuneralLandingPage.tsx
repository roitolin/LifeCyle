import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useNavigate, useOutletContext } from 'react-router-dom'
import type { User } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import BrandLogo from '@/components/BrandLogo'
import AnnouncementDropdown from '@/components/AnnouncementDropdown'
import NotificationDropdown from '@/components/NotificationDropdown'
import HeaderAccountMenu from '@/components/HeaderAccountMenu'
import MarketplaceFooter from '@/components/MarketplaceFooter'
import MarketplaceMobileDrawer from '@/components/MarketplaceMobileDrawer'
import ProductRating from '@/components/ProductRating'
import { ProductGridSkeleton } from '@/components/ContentSkeleton'
import ImageWithSkeleton from '@/components/ImageWithSkeleton'
import { createMarketplaceResource, earliestShopExpiry, useMarketplaceResource } from '@/hooks/useMarketplaceResource'
import { useProductScrollReveal } from '@/hooks/useProductScrollReveal'
import { loadFuneralCart } from '@/utils/funeralCart'
import { summarizeProductRatings } from '@/utils/productRatings'
import './FuneralLandingPage.css'

/* â”€â”€ Types â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
type Product = {
  id: string
  shopId: string
  shopName: string
  name: string
  description: string
  price: number
  stock: number
  imageUrl: string | null
  downpaymentEnabled: boolean
  downpaymentAmount: number | null
  downpaymentPercentage: number | null
  rating: number
  ratingCount: number
}

type Shop = { id: string; shopName: string; generalLocation: string }
const EMPTY_PRODUCTS: Product[] = []
const EMPTY_SHOPS: Shop[] = []
const MOBILE_HEADER = '(max-width: 768px)'
const SORT_REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

function readProductPositions(grid: HTMLDivElement) {
  const origin = grid.getBoundingClientRect()
  return Array.from(grid.querySelectorAll<HTMLElement>('[data-product-id]'), card => {
    const rect = card.getBoundingClientRect()
    return { card, id: card.dataset.productId ?? '', x: rect.left - origin.left, y: rect.top - origin.top }
  })
}

function subscribeToHeaderWidth(onChange: () => void) {
  const query = window.matchMedia(MOBILE_HEADER)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

function isMobileHeader() {
  return window.matchMedia(MOBILE_HEADER).matches
}

/* â”€â”€ Constants â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
const SORT_OPTIONS = ['Relevance', 'Latest', 'Top Sales', 'Price']

/* â”€â”€ Helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
function normalize(v: string | null | undefined) {
  return String(v ?? '').trim().toLowerCase()
}

function formatPeso(v: number | string | null | undefined): string {
  const num = Number(String(v ?? '').replace(/[^\d.]/g, ''))
  if (!Number.isFinite(num) || num <= 0) return v ? String(v) : '-'
  return `\u20b1${new Intl.NumberFormat('en-PH', { maximumFractionDigits: 0 }).format(num)}`
}

function getPrimaryImage(row: any): string | null {
  if (row.imageUrl) return row.imageUrl
  const gallery: any[] = row.funeral_product_images ?? []
  return [...gallery]
    .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
    .find((image) => image.imageUrl)?.imageUrl ?? null
}

const catalogResource = createMarketplaceResource(async () => {
  const { data, error } = await supabase
    .from('funeral_products')
    .select(`
      id, name, description, price, stock, "imageUrl", "shopId", "downpaymentEnabled", "downpaymentAmount", "downpaymentPercentage",
      funeral_product_images ( "imageUrl", "displayOrder" ),
      funeral_product_ratings ( rating ),
      funeral_shops!inner ( "shopName", "shopAddress", "generalLocation", "paidUntil" )
    `)
    .eq('active', true)
    .gt('stock', 0)
    .eq('funeral_shops.status', 'live')
    .gt('funeral_shops.paidUntil', new Date().toISOString())

  if (error) throw error

  const rows = (data ?? []) as any[]
  const shopMap = new Map<string, Shop>()
  const products: Product[] = rows.map(row => {
    const shopId = String(row.shopId ?? '')
    const shop = row.funeral_shops
    if (!shopMap.has(shopId)) {
      shopMap.set(shopId, {
        id: shopId,
        shopName: String(shop?.shopName ?? 'Shop'),
        generalLocation: String(shop?.generalLocation ?? shop?.shopAddress ?? ''),
      })
    }
    const rating = summarizeProductRatings(row.funeral_product_ratings)
    return {
      id: String(row.id),
      shopId,
      shopName: String(shop?.shopName ?? 'Verified Shop'),
      name: String(row.name ?? 'Untitled Product'),
      description: String(row.description ?? ''),
      price: Number(row.price) || 0,
      stock: Number(row.stock) || 0,
      imageUrl: getPrimaryImage(row),
      downpaymentEnabled: Boolean(row.downpaymentEnabled),
      downpaymentAmount: row.downpaymentAmount == null ? null : Number(row.downpaymentAmount),
      downpaymentPercentage: row.downpaymentPercentage == null ? null : Number(row.downpaymentPercentage),
      rating: rating.average,
      ratingCount: rating.count,
    }
  })

  products.sort((a, b) => a.name.localeCompare(b.name))
  const shops = Array.from(shopMap.values()).sort((a, b) => a.shopName.localeCompare(b.shopName))
  return { data: { products, shops }, expiresAt: earliestShopExpiry(rows.map(row => row.funeral_shops?.paidUntil)) }
})

function preloadProductDetail() {
  void import('./ProductDetailPage').catch(() => undefined)
}

/* â”€â”€ Star Rating â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

/* â”€â”€ Casket placeholder icon â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
function CasketSVG() {
  return (
    <svg width="48" height="48" viewBox="0 0 64 64" fill="none" stroke="#ccc" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="12" y="8" width="40" height="48" rx="3" />
      <path d="M12 22h40M22 8v14M42 8v14" />
      <rect x="27" y="30" width="10" height="6" rx="1" />
    </svg>
  )
}

/* â”€â”€ Cart Icon â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
function CartIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z" />
      <line x1="3" y1="6" x2="21" y2="6" />
      <path d="M16 10a4 4 0 01-8 0" />
    </svg>
  )
}

/* â”€â”€ Search Icon â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  )
}

/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
   MAIN COMPONENT
â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */
export default function FuneralLandingPage() {
  const viewer = useOutletContext<User | null>()
  const viewerId = viewer?.id ?? null
  const [userProfile,     setUserProfile]     = useState<any>(null)
  const { data: catalog, loading, error } = useMarketplaceResource(catalogResource, viewerId, 'Unable to load products.')
  const products = catalog?.products ?? EMPTY_PRODUCTS
  const shops = catalog?.shops ?? EMPTY_SHOPS
  const [cartCount, setCartCount] = useState(0)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const mobileMenuCloseRef = useRef<HTMLButtonElement>(null)
  const navigate = useNavigate()

  /* Filters */
  const [queryText,        setQueryText]        = useState('')
  const [selectedShopId,   setSelectedShopId]   = useState('all')
  const [minPrice,         setMinPrice]          = useState('')
  const [maxPrice,         setMaxPrice]          = useState('')
  const [minimumRating, setMinimumRating] = useState(0)
  const [sortBy,           setSortBy]            = useState('Relevance')
  const [page,             setPage]              = useState(1)
  const [filtersOpen,      setFiltersOpen]       = useState(false)
  const PAGE_SIZE = 20

  useEffect(() => {
    if (!viewerId) return
    const controller = new AbortController()
    void supabase.from('users').select('fullName, photoURL, gender').eq('id', viewerId)
      .abortSignal(controller.signal).maybeSingle().then(({ data }) => {
        if (!controller.signal.aborted) setUserProfile(data)
      })
    return () => controller.abort()
  }, [viewerId])

  /* Derived filtered + sorted list */
  const filtered = useMemo(() => {
    const q   = normalize(queryText)
    const min = Number(minPrice) || 0
    const max = Number(maxPrice) || Infinity

    let list = products.filter(p => {
      const shopOk = selectedShopId === 'all' || p.shopId === selectedShopId
      const priceOk = p.price >= min && p.price <= max
      const qOk    = !q || normalize(`${p.name} ${p.description} ${p.shopName}`).includes(q)
      return shopOk && priceOk && qOk && p.rating >= minimumRating
    })

    if (sortBy === 'Price')      list = [...list].sort((a, b) => a.price - b.price)
    else if (sortBy === 'Latest') list = [...list].reverse()
    else if (sortBy === 'Top Sales') list = [...list].sort((a, b) => b.stock - a.stock)

    return list
  }, [products, queryText, selectedShopId, minPrice, maxPrice, sortBy, minimumRating])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const paginated  = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const visibleProductKey = paginated.map(product => product.id).join('|')
  const productGridRef = useProductScrollReveal<HTMLDivElement>(visibleProductKey)
  const sortPositions = useRef<Map<string, { x: number; y: number }> | null>(null)
  const activeFilterCount = Number(selectedShopId !== 'all') + Number(Boolean(minPrice)) + Number(Boolean(maxPrice)) + Number(minimumRating > 0)

  function changeSort(option: string) {
    const grid = productGridRef.current
    if ((option !== sortBy || page !== 1) && grid && typeof grid.animate === 'function'
      && !window.matchMedia(SORT_REDUCED_MOTION).matches && (!filtersOpen || !sortPositions.current)) {
      sortPositions.current = new Map(readProductPositions(grid).map(({ id, x, y }) => [id, { x, y }]))
    }
    setSortBy(option)
    setPage(1)
  }

  useLayoutEffect(() => {
    if (filtersOpen) return
    const previous = sortPositions.current
    sortPositions.current = null
    const grid = productGridRef.current
    const motion = window.matchMedia(SORT_REDUCED_MOTION)
    if (!previous || !grid || motion.matches) return

    const positions = readProductPositions(grid)
    const animations = positions.flatMap(({ card, id, x, y }) => {
      const start = previous.get(id)
      if (!start) return []
      const dx = start.x - x
      const dy = start.y - y
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return []
      // Animate translate separately so hover and scroll reveal keep their transforms.
      return [card.animate(
        [{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }],
        { duration: 300, easing: 'cubic-bezier(.22, 1, .36, 1)' },
      )]
    })
    if (animations.length === 0) return

    const cancel = () => animations.forEach(animation => animation.cancel())
    const onMotionChange = (event: MediaQueryListEvent) => { if (event.matches) cancel() }
    motion.addEventListener('change', onMotionChange)
    return () => {
      cancel()
      motion.removeEventListener('change', onMotionChange)
    }
  }, [filtersOpen, page, productGridRef, sortBy, visibleProductKey])

  function clearFilters() {
    sortPositions.current = null
    setSelectedShopId('all')
    setMinPrice('')
    setMaxPrice('')
    setMinimumRating(0)
    setQueryText('')
    setSortBy('Relevance')
    setPage(1)
  }

  const isLoggedIn = Boolean(viewer)
  const mobileHeader = useSyncExternalStore(subscribeToHeaderWidth, isMobileHeader, () => false)

  const refreshCartCount = () => {
    setCartCount(isLoggedIn ? loadFuneralCart().reduce((sum, item) => sum + item.quantity, 0) : 0)
  }

  useEffect(() => {
    refreshCartCount()
    window.addEventListener('funeral-cart-updated', refreshCartCount)
    return () => window.removeEventListener('funeral-cart-updated', refreshCartCount)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoggedIn])

  useEffect(() => {
    if (!mobileMenuOpen) return

    const previousOverflow = document.body.style.overflow
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false)
    }
    const closeAboveMobile = () => {
      if (window.innerWidth > 768) setMobileMenuOpen(false)
    }

    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', closeOnEscape)
    window.addEventListener('resize', closeAboveMobile)
    window.requestAnimationFrame(() => mobileMenuCloseRef.current?.focus())

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', closeOnEscape)
      window.removeEventListener('resize', closeAboveMobile)
    }
  }, [mobileMenuOpen])

  useEffect(() => {
    if (!filtersOpen) return

    const previousOverflow = document.body.style.overflow
    const root = document.documentElement
    const viewport = window.visualViewport
    let viewportFrame = 0
    const closeCatalogPopup = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setFiltersOpen(false)
    }
    const syncVisualViewport = () => {
      window.cancelAnimationFrame(viewportFrame)
      viewportFrame = window.requestAnimationFrame(() => {
        const layoutHeight = document.documentElement.clientHeight
        const bottomInset = viewport
          ? Math.max(0, layoutHeight - viewport.height - viewport.offsetTop)
          : 0
        root.style.setProperty('--sp-visual-bottom-inset', `${Math.ceil(bottomInset)}px`)
      })
    }

    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', closeCatalogPopup)
    window.addEventListener('resize', syncVisualViewport)
    viewport?.addEventListener('resize', syncVisualViewport)
    viewport?.addEventListener('scroll', syncVisualViewport)
    syncVisualViewport()

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', closeCatalogPopup)
      window.removeEventListener('resize', syncVisualViewport)
      viewport?.removeEventListener('resize', syncVisualViewport)
      viewport?.removeEventListener('scroll', syncVisualViewport)
      window.cancelAnimationFrame(viewportFrame)
      root.style.removeProperty('--sp-visual-bottom-inset')
    }
  }, [filtersOpen])

  const accountPath = isLoggedIn ? '/user/profile' : '/login?next=/user/profile'
  const serviceRequestsPath = isLoggedIn ? '/user/requests' : '/login?next=/user/requests'
  const helpPath = isLoggedIn ? '/user/help' : '/login?next=/user/help'

  const openMessages = () => {
    setMobileMenuOpen(false)
    if (!isLoggedIn) {
      navigate('/login?next=/funeral')
      return
    }
    window.dispatchEvent(new CustomEvent('open-chat'))
  }
  /* â”€â”€ Render â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
  return (
    <div className='sp-page'>

      <MarketplaceMobileDrawer
        isOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        closeButtonRef={mobileMenuCloseRef}
        isLoggedIn={isLoggedIn}
        userName={userProfile?.fullName}
        userEmail={viewer?.email}
        photoUrl={userProfile?.photoURL}
        gender={userProfile?.gender}
        accountPath={accountPath}
        serviceRequestsPath={serviceRequestsPath}
        helpPath={helpPath}
        onOpenMessages={openMessages}
      />

      {/* â”€â”€ Topbar â”€â”€ */}
      <div className="sp-topbar">
        <div className="sp-topbar-inner">
          <div className="sp-topbar-left">
            <Link to="/seller">Shop Center</Link>
          </div>
          <div className="sp-topbar-right">
            <AnnouncementDropdown />
            {isLoggedIn && !mobileHeader && <NotificationDropdown variant="seller-centre" />}
            <Link to={helpPath}>Help Centre</Link>
            {isLoggedIn && <span className="sp-divider" aria-hidden="true">|</span>}
            {isLoggedIn
              ? (
                <HeaderAccountMenu profile={userProfile} fallbackName={viewer?.email} showNotifications={false} />
              )
              : <><Link to="/register" className="sp-signup">Sign Up</Link><Link to="/login">Login</Link></>}
          </div>
        </div>
      </div>

      {/* â”€â”€ Header â”€â”€ */}
      <header className="sp-header">
        <div className="sp-header-inner">
          <div className='sp-mobile-brand-row'>
            <button
              type='button'
              className='sp-mobile-menu-trigger'
              onClick={() => setMobileMenuOpen(true)}
              aria-label='Open navigation menu'
              aria-haspopup='dialog'
              aria-expanded={mobileMenuOpen}
            >
              <svg viewBox='0 0 24 24' aria-hidden='true'><path d='M4 7h16M4 12h16M4 17h16'/></svg>
            </button>
            <BrandLogo to="/funeral" compact className="sp-brand-logo" />
          </div>

          <div className="sp-search-wrap">
            <form className="sp-search-box" role="search" onSubmit={event => {
              event.preventDefault()
              const results = document.getElementById('marketplace-results')
              results?.focus({ preventScroll: true })
              results?.scrollIntoView({ block: 'start' })
            }}>
              <input
                id="sp-search-input"
                type="search"
                value={queryText}
                onChange={e => { setQueryText(e.target.value); setPage(1) }}
                placeholder="Search products"
                aria-label="Search"
              />
              <button type="submit" className="sp-search-btn" aria-label="Search">
                <SearchIcon />
              </button>
            </form>
          </div>

          <div className='sp-header-actions'>
            <div className="sp-cart-area">
              <Link to={isLoggedIn ? '/user/cart' : '/login?next=/user/cart'} className="sp-cart-btn" aria-label="Shopping cart" title="Shopping cart">
                <CartIcon />
                {isLoggedIn && cartCount > 0 && <span className="sp-cart-count">{cartCount}</span>}
              </Link>
            </div>
          </div>
        </div>
      </header>

      {/* â”€â”€ Body â”€â”€ */}
      <div className="sp-body">
        <div className="sp-body-inner">

          {filtersOpen ? <button type='button' className='sp-catalog-popup-backdrop' aria-label='Close filters' onClick={() => setFiltersOpen(false)} /> : null}

          {/* â”€â”€ Left Sidebar â”€â”€ */}
          <aside id="sp-search-filters" className={`sp-sidebar${filtersOpen ? ' is-open' : ''}`}>
            <div className="sp-sidebar-heading">
              <span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="4" y1="6" x2="20" y2="6"/><line x1="8" y1="12" x2="20" y2="12"/><line x1="11" y1="18" x2="20" y2="18"/></svg>
                Search filters
              </span>
              <button type="button" className="sp-sidebar-close" aria-label="Close filters" onClick={() => setFiltersOpen(false)}>&times;</button>
            </div>

            <div className="sp-filter-scroll">
            <div className='sp-mobile-filter-sort'>
              <div className='sp-filter-title'>Sort by</div>
              <div className='sp-mobile-filter-sort-options'>
                {SORT_OPTIONS.map(option => (
                  <button
                    type='button'
                    key={option}
                    className={sortBy === option ? 'is-active' : ''}
                    aria-pressed={sortBy === option}
                    onClick={() => changeSort(option)}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>

            {/* Shop Filter */}
            {shops.length > 0 && (
              <div className="sp-filter-block">
                <button type="button" className="sp-filter-shops-link" onClick={() => navigate('/funeral/shops')}>
                  Funeral Shops
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
                </button>
                <label className="sp-checkbox-row">
                  <input type="radio" name="shop" checked={selectedShopId === 'all'} onChange={() => { setSelectedShopId('all'); setPage(1) }} />
                  <span>All Verified Shops</span>
                </label>
                {shops.map(s => (
                  <label key={s.id} className="sp-checkbox-row">
                    <input type="radio" name="shop" checked={selectedShopId === s.id} onChange={() => { setSelectedShopId(s.id); setPage(1) }} />
                    <span>{s.shopName}</span>
                  </label>
                ))}
              </div>
            )}

            {/* Price Range */}
            <div className="sp-filter-block">
              <div className="sp-filter-title">Price Range</div>
              <div className="sp-price-row">
                <input
                  type="number"
                  placeholder="PHP MIN"
                  value={minPrice}
                  onChange={e => { setMinPrice(e.target.value); setPage(1) }}
                  className="sp-price-input"
                />
                <span className="sp-price-dash">-</span>
                <input
                  type="number"
                  placeholder="PHP MAX"
                  value={maxPrice}
                  onChange={e => { setMaxPrice(e.target.value); setPage(1) }}
                  className="sp-price-input"
                />
              </div>
              <button
                type="button"
                className="sp-apply-btn"
                onClick={() => setPage(1)}
              >
                APPLY
              </button>
            </div>

            {/* Rating */}
            <div className="sp-filter-block">
              <div className="sp-filter-title">Rating</div>
              {[5, 4, 3, 2, 1].map(r => (
                <button
                  key={r}
                  type="button"
                  className={`sp-rating-row${minimumRating === r ? ' is-selected' : ''}`}
                  aria-label={`${r} stars and up`}
                  aria-pressed={minimumRating === r}
                  onClick={() => { setMinimumRating(current => current === r ? 0 : r); setPage(1) }}
                >
                  {Array.from({ length: 5 }, (_, i) => (
                    <span key={i} className={i < r ? 'sp-star full' : 'sp-star'}>{'\u2605'}</span>
                  ))}
                  <span className="sp-rating-up">&amp; Up</span>
                </button>
              ))}
            </div>
            </div>

            <div className="sp-filter-actions">
              <button type="button" className="sp-clear-btn" onClick={clearFilters}>
                CLEAR ALL
              </button>
              <button type="button" className="sp-filter-done-btn" onClick={() => setFiltersOpen(false)}>
                SHOW RESULTS
              </button>
            </div>
          </aside>

          {/* â”€â”€ Main Content â”€â”€ */}
          <main className="sp-main" id="marketplace-results" tabIndex={-1}>

            {/* Search result header */}
            <div className='sp-result-heading'>
              <div className="sp-result-label">
                {queryText
                  ? <>Search results for <strong>'{queryText}'</strong></>
                  : <>Available <strong>Caskets</strong></>}
              </div>
              <button
                type='button'
                className='sp-mobile-filter-btn'
                aria-label='Open filters and sorting'
                aria-expanded={filtersOpen}
                aria-controls='sp-search-filters'
                onClick={() => setFiltersOpen(true)}
              >
                <svg width='22' height='22' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round'>
                  <line x1='4' y1='6' x2='20' y2='6' />
                  <line x1='8' y1='12' x2='20' y2='12' />
                  <line x1='11' y1='18' x2='20' y2='18' />
                </svg>
                {activeFilterCount > 0 ? <span>{activeFilterCount}</span> : null}
              </button>
            </div>

            {/* Sort bar */}
            <div className="sp-sort-bar">
              <span className="sp-sort-label">Sort by</span>
              {SORT_OPTIONS.map(opt => (
                <button
                  type="button"
                  key={opt}
                  className={`sp-sort-btn${sortBy === opt ? ' active' : ''}`}
                  aria-pressed={sortBy === opt}
                  onClick={() => changeSort(opt)}
                >
                  {opt}
                </button>
              ))}
              <div className="sp-pagination-label">
                {!loading && <><span className="sp-page-cur">{page}</span>/<span>{totalPages}</span></>}
              </div>
              <div className="sp-page-btns">
                <button disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>{'\u2039'}</button>
                <button disabled={page >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>{'\u203A'}</button>
              </div>
            </div>

            {/* States */}
            {loading && <ProductGridSkeleton />}
            {!loading && error && (
              <div className="sp-state sp-state-error">{error}</div>
            )}
            {!loading && !error && filtered.length === 0 && (
              <div className="sp-state">
                <CasketSVG />
                <p>No products found. Try adjusting your filters.</p>
                <button className="sp-apply-btn" style={{ marginTop: 12 }} onClick={clearFilters}>Clear Filters</button>
              </div>
            )}

            {/* Product Grid */}
            {!loading && !error && (
              <div className="sp-grid lc-content-reveal" ref={productGridRef}>
                {paginated.map((product, index) => {
                  const downpaymentAmount = Number(product.downpaymentAmount) || 0
                  const downpaymentPercentage = Number(product.downpaymentPercentage) || 0
                  const hasDownpayment = product.downpaymentEnabled
                    && downpaymentAmount > 0
                    && downpaymentAmount <= product.price
                    && downpaymentPercentage > 0
                    && downpaymentPercentage <= 100

                  return <Link
                    key={`${product.shopId}_${product.id}`}
                    className="sp-card product-scroll-reveal"
                    data-product-id={product.id}
                    data-product-scroll-reveal
                    to={`/funeral/product/${product.id}`}
                    onPointerEnter={preloadProductDetail}
                    onFocus={preloadProductDetail}
                  >
                    <div className="sp-card-img-wrap">
                      {product.imageUrl
                        ? <ImageWithSkeleton
                            src={product.imageUrl}
                            alt={product.name}
                            loading={index < 5 ? 'eager' : 'lazy'}
                            fetchPriority={index < 2 ? 'high' : 'auto'}
                            deliveryWidth={480}
                            deliveryHeight={480}
                            sizes="(max-width: 480px) calc(50vw - 20px), (max-width: 768px) calc(33vw - 20px), 220px"
                          />
                        : <div className="sp-card-img-ph"><CasketSVG /></div>}
                      {hasDownpayment ? (
                        <span className="sp-card-downpayment-badge" aria-label={`${downpaymentPercentage}% down payment available`}>
                          <strong>{downpaymentPercentage}%</strong>
                          <span>down payment</span>
                        </span>
                      ) : null}
                    </div>

                    <div className="sp-card-body">
                      <h3 className="sp-card-name" title={product.name}>{product.name}</h3>
                      <div className="sp-card-price-row">
                        <span className="sp-card-price">{formatPeso(product.price)}</span>
                      </div>
                      <div className="sp-card-meta">
                        <ProductRating rating={product.rating} count={product.ratingCount} compact />
                        <span className="sp-card-stock">{product.stock} left</span>
                      </div>
                      <p className="sp-card-shop" title={product.shopName}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 10v10h16V10M3 10l2-6h14l2 6M3 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0M9 20v-6h6v6" /></svg>
                        <span>{product.shopName}</span>
                      </p>
                    </div>
                  </Link>
                })}
              </div>
            )}

            {/* Bottom pagination */}
            {!loading && totalPages > 1 && (
              <div className="sp-bottom-pagination">
                <button disabled={page <= 1} onClick={() => { setPage(p => Math.max(1, p - 1)); window.scrollTo(0, 300) }}>{'\u2039'}</button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map(n => (
                  <button
                    key={n}
                    className={n === page ? 'active' : ''}
                    onClick={() => { setPage(n); window.scrollTo(0, 300) }}
                  >
                    {n}
                  </button>
                ))}
                <button disabled={page >= totalPages} onClick={() => { setPage(p => Math.min(totalPages, p + 1)); window.scrollTo(0, 300) }}>{'\u203A'}</button>
              </div>
            )}


          </main>
        </div>
      </div>

      {/* â”€â”€ Footer â”€â”€ */}
      <MarketplaceFooter />
     </div>
   )
 }








