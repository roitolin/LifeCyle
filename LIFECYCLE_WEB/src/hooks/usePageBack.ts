import { useLayoutEffect } from 'react'
import { createPath, useLocation, useNavigate, useNavigationType } from 'react-router-dom'

type PageEntry = { key: string; url: string; pathname: string }

// Browser history exposes the current index, but only gives us the URL of the current entry.
const visitedPages = new Map<number, PageEntry>()
const pageLimit = 100
const screenPath = (pathname: string) => pathname.replace(/\/+$/, '') || '/'

export function useTrackPageHistory() {
  const { key, pathname, search, hash } = useLocation()
  const navigationType = useNavigationType()

  useLayoutEffect(() => {
    const state = window.history.state
    const index = state?.idx
    if (typeof index !== 'number' || (state.key ?? 'default') !== key) return

    for (const i of visitedPages.keys()) {
      if (i < index - pageLimit || (navigationType === 'PUSH' && i > index)) visitedPages.delete(i)
    }
    visitedPages.set(index, { key, url: createPath({ pathname, search, hash }), pathname: screenPath(pathname) })
  }, [hash, key, navigationType, pathname, search])
}

export function usePageBack(fallbackTo = '/funeral', to?: string) {
  const navigate = useNavigate()
  const { key, pathname, search, hash } = useLocation()

  return () => {
    const index = window.history.state?.idx
    if (typeof index === 'number' && index > 0) {
      if (visitedPages.get(index)?.key === key) {
        // Leave the screen in one click even if it has multiple entries for anchors or filters.
        const currentScreen = screenPath(pathname)
        for (let i = index - 1; i >= 0; i--) {
          const previous = visitedPages.get(i)
          if (!previous) {
            // On a reload the router's index still supports a normal single Back step.
            if (!to && i === index - 1) return navigate(-1)
            break
          }
          if (to ? previous.url === to || previous.pathname === to : previous.pathname !== currentScreen) {
            navigate(i - index)
            return
          }
          if (previous.pathname !== currentScreen) break
        }
      } else if (!to) {
        navigate(-1)
        return
      }
    }

    const destination = to ?? fallbackTo
    if (destination !== createPath({ pathname, search, hash })) navigate(destination, { replace: true })
  }
}
