import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import './WorkspacePageSearch.css'

export type WorkspaceSearchPage = {
  label: string
  section: string
  keywords?: string
} & ({ to: string; action?: never } | { to?: never; id: string; action: () => void })

export default function WorkspacePageSearch({ label, pages, onSelect }: { label: string; pages: readonly WorkspaceSearchPage[]; onSelect: () => void }) {
  const navigate = useNavigate()
  const resultsId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const resultsRef = useRef<HTMLUListElement>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const results = terms.length ? pages.filter(page => {
    const searchable = `${page.label} ${page.section} ${page.keywords ?? ''}`.toLowerCase()
    return terms.every(term => searchable.includes(term))
  }) : pages.slice(0, 6)

  useEffect(() => {
    const handleShortcut = (event: globalThis.KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'k') return
      event.preventDefault()
      inputRef.current?.focus()
      setOpen(true)
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [])

  const closeSearch = () => {
    onSelect()
    setQuery('')
    setOpen(false)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!open) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      inputRef.current?.focus()
      setOpen(false)
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const results = Array.from(resultsRef.current?.querySelectorAll<HTMLElement>('a, button') ?? [])
    if (!results.length) return
    event.preventDefault()
    const current = results.findIndex(result => result === event.target)
    const next = event.key === 'ArrowDown'
      ? (current + 1) % results.length
      : current <= 0 ? results.length - 1 : current - 1
    results[next]?.focus()
  }

  return (
    <div
      className="workspace-page-search"
      onKeyDown={handleKeyDown}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <form className="workspace-page-search-form" role="search" onSubmit={event => {
        event.preventDefault()
        if (!results[0]) return
        const page = results[0]
        if (page.to !== undefined) navigate(page.to)
        else page.action()
        closeSearch()
      }}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m15.5 15.5 4 4" />
        </svg>
        <input
          ref={inputRef}
          type="search"
          aria-label={label}
          aria-controls={open ? resultsId : undefined}
          aria-keyshortcuts="Control+K Meta+K"
          autoComplete="off"
          placeholder={label}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={event => {
            setQuery(event.target.value)
            setOpen(true)
          }}
        />
        <kbd aria-hidden="true">Ctrl K</kbd>
      </form>
      {open && (
        <ul id={resultsId} ref={resultsRef} className="workspace-page-search-results" aria-label="Page results">
          {results.length ? results.map(page => {
            const content = <><span>{page.label}</span><small>{page.section}</small></>
            return (
              <li key={page.to ?? page.id}>
                {page.to !== undefined ? (
                  <Link to={page.to} onClick={closeSearch}>{content}</Link>
                ) : (
                  <button type="button" onClick={() => {
                    page.action()
                    closeSearch()
                  }}>{content}</button>
                )}
              </li>
            )
          }) : <li className="workspace-page-search-empty" role="status">No pages found</li>}
        </ul>
      )}
    </div>
  )
}
