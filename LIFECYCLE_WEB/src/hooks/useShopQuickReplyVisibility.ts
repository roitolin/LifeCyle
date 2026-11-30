import { useCallback, useSyncExternalStore } from 'react'

const changeEvent = 'lifecycle-quick-reply-visibility'
const sessionOverrides = new Map<string, boolean>()
const getServerSnapshot = () => false

export function useShopQuickReplyVisibility(accountId?: string | null, shopId?: string | null) {
  const key = accountId && shopId ? `lifecycle:quick-replies:hidden:v1:${accountId}:${shopId}` : null

  const getSnapshot = useCallback(() => {
    if (!key) return false
    const override = sessionOverrides.get(key)
    if (override !== undefined) return override
    try {
      return window.localStorage.getItem(key) === '1'
    } catch {
      return false
    }
  }, [key])

  const subscribe = useCallback((notify: () => void) => {
    if (!key) return () => {}
    const handleStorage = (event: StorageEvent) => {
      if (event.key === key || event.key === null) notify()
    }
    window.addEventListener('storage', handleStorage)
    window.addEventListener(changeEvent, notify)
    return () => {
      window.removeEventListener('storage', handleStorage)
      window.removeEventListener(changeEvent, notify)
    }
  }, [key])

  const hidden = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  const setHidden = useCallback((next: boolean) => {
    if (!key) return
    try {
      if (next) window.localStorage.setItem(key, '1')
      else window.localStorage.removeItem(key)
      sessionOverrides.delete(key)
    } catch {
      sessionOverrides.set(key, next)
    }
    window.dispatchEvent(new Event(changeEvent))
  }, [key])

  return { hidden, setHidden }
}
