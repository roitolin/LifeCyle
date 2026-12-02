import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'
import { APP_ICON_TRANSPARENT_URL } from '@/assets/appIconAssets'
import WorkspaceSidebarToggle from '@/components/WorkspaceSidebarToggle'
import './SellerCentreShell.css'
import './SellerHelpCentre.css'

export type Guide = {
  id: string
  label: string
  title: string
  description: string
  sections: { id: string; title: string; content: ReactNode }[]
  action: { label: string; to: string }
}

export function GuideScreenshot({ src, alt, width = 1917, height = 917 }: { src: string; alt: string; width?: number; height?: number }) {
  return (
    <a className={`shop-guide-screenshot${height > width ? ' is-portrait' : ''}`} href={src} target="_blank" rel="noopener" aria-label={`View full size in a new tab. ${alt}`}>
      <img src={src} alt={alt} width={width} height={height} loading="lazy" decoding="async" />
    </a>
  )
}

export type GuideGroup = { title: string; guides: Guide[]; hidden?: boolean }

type GuideWorkspaceProps = {
  groups: GuideGroup[]
  defaultGuide: Guide
  helpPath: string
  returnTo: { to: string; label: string }
}

const MOBILE_NAVIGATION = '(max-width: 700px)'

export default function GuideWorkspace({ groups, defaultGuide, helpPath, returnTo }: GuideWorkspaceProps) {
  const { topic } = useParams()
  const { hash } = useLocation()
  const [isMobile, setIsMobile] = useState(() => window.matchMedia(MOBILE_NAVIGATION).matches)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [mobileTopicsOpen, setMobileTopicsOpen] = useState(false)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const sidebarRef = useRef<HTMLElement>(null)
  const [query, setQuery] = useState('')
  const group = groups.find(item => item.guides.some(guide => guide.id === (topic ?? defaultGuide.id)))
  const article = group?.guides.find(guide => guide.id === (topic ?? defaultGuide.id))
  const search = isMobile || sidebarOpen ? query.trim().toLowerCase() : ''
  const visibleGroups = groups.filter(item => !item.hidden).map(item => ({
    ...item,
    guides: item.guides.filter(guide =>
      [item.title, guide.label, guide.title, guide.description, ...guide.sections.map(section => section.title)]
        .some(text => text.toLowerCase().includes(search)),
    ),
  })).filter(item => item.guides.length > 0)

  useEffect(() => {
    const viewport = window.matchMedia(MOBILE_NAVIGATION)
    const updateViewport = (event: MediaQueryListEvent) => {
      setIsMobile(event.matches)
      if (!event.matches) setMobileTopicsOpen(false)
    }
    viewport.addEventListener('change', updateViewport)
    return () => viewport.removeEventListener('change', updateViewport)
  }, [])

  const closeMobileTopics = useCallback(() => {
    setMobileTopicsOpen(false)
    toggleRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!mobileTopicsOpen) return
    sidebarRef.current?.focus({ preventScroll: true })
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) closeMobileTopics()
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [mobileTopicsOpen, closeMobileTopics])

  useEffect(() => {
    if (!article) return
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [article, hash])

  if (!article || !group) return <Navigate to={helpPath} replace />

  return (
    <div className={`shop-guide${sidebarOpen ? '' : ' is-sidebar-collapsed'}${mobileTopicsOpen ? ' is-drawer-open' : ''}`}>
      <a className="shop-guide-skip" href="#guide-article">Skip to the article</a>
      <header className="shop-guide-header">
        <div className="sc-shell-brand">
          <Link className="sc-shell-brand-link" to={helpPath} aria-label="LifeCycle Guides & FAQs home">
            <img src={APP_ICON_TRANSPARENT_URL} alt="" />
            <span><strong>LifeCycle</strong><small>{returnTo.label}</small></span>
          </Link>
          <WorkspaceSidebarToggle
            ref={toggleRef}
            aria-label="Toggle guide sidebar"
            aria-controls="guide-topics"
            aria-expanded={isMobile ? mobileTopicsOpen : sidebarOpen}
            title="Toggle guide sidebar"
            onClick={() => {
              if (isMobile) setMobileTopicsOpen(open => !open)
              else setSidebarOpen(open => !open)
            }}
          />
        </div>
        <span className="shop-guide-page-title">Guides &amp; FAQs</span>
        <Link className="shop-guide-back" to={returnTo.to}><span aria-hidden="true">←</span> {returnTo.label}</Link>
      </header>

      <div className="shop-guide-layout">
        <button className="sc-shell-backdrop" type="button" tabIndex={-1}
          aria-label="Close guide sidebar" onClick={closeMobileTopics} />
        <aside id="guide-topics" className="sc-shell-sidebar shop-guide-sidebar" ref={sidebarRef} tabIndex={-1}>
          <label className="shop-guide-search">
            <span>Find a topic</span>
            <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search help topics" />
          </label>
          <nav aria-label="Help topics">
            {visibleGroups.map(item => (
              <section className="sc-shell-group shop-guide-topic-group" key={item.title}>
                <h2>{item.title}</h2>
                <ul>
                  {item.guides.map(guide => (
                    <li key={guide.id}>
                      <Link className="sc-shell-nav-item" to={`${helpPath}/${guide.id}`} aria-current={article.id === guide.id ? 'page' : undefined}
                        aria-label={guide.label} title={guide.label} onClick={mobileTopicsOpen ? closeMobileTopics : undefined}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7m-7 4h7" />
                        </svg>
                        <span className="shop-guide-nav-label">{guide.label}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {visibleGroups.length === 0 && <p className="shop-guide-no-results" role="status">No topics match your search.</p>}
          </nav>
        </aside>

        <main id="guide-article" className="shop-guide-main" tabIndex={-1} inert={mobileTopicsOpen}>
          <article className="shop-guide-article">
            <header className="shop-guide-article-intro">
              <p className="shop-guide-category">{group.title}</p>
              <h1>{article.title}</h1>
              <p>{article.description}</p>
            </header>
            {article.sections.map(section => (
              <section className="shop-guide-section" id={section.id} key={section.id} aria-labelledby={`${section.id}-heading`}>
                <h2 id={`${section.id}-heading`}>{section.title}</h2>
                {section.content}
              </section>
            ))}
            <footer className="shop-guide-action">
              <Link to={article.action.to}>{article.action.label} <span aria-hidden="true">→</span></Link>
            </footer>
          </article>
        </main>
      </div>
    </div>
  )
}
