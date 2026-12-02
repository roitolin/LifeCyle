import { useEffect, useState, useSyncExternalStore } from 'react'

const CACHE_TTL_MS = 30_000
let marketplaceVersion = 0
const marketplaceListeners = new Set<() => void>()

export function invalidateMarketplaceResources() {
  marketplaceVersion += 1
  marketplaceListeners.forEach(listener => listener())
}

function subscribeToMarketplace(listener: () => void) {
  marketplaceListeners.add(listener)
  return () => { marketplaceListeners.delete(listener) }
}

function readMarketplaceVersion() {
  return marketplaceVersion
}

export function createMarketplaceResource<T>(fetchData: () => Promise<{ data: T; expiresAt: number }>) {
  let cached: { viewerId: string | null; version: number; data: T; expiresAt: number } | undefined
  let pending: { viewerId: string | null; version: number; promise: Promise<T> } | undefined

  const read = (viewerId: string | null) =>
    cached?.viewerId === viewerId && cached.version === marketplaceVersion && cached.expiresAt > Date.now() ? cached.data : undefined

  const load = (viewerId: string | null): Promise<T> => {
    const version = marketplaceVersion
    const data = read(viewerId)
    if (data !== undefined) return Promise.resolve(data)
    if (pending?.viewerId === viewerId && pending.version === version) return pending.promise

    const promise = fetchData().then(result => {
      if (pending?.promise === promise && version === marketplaceVersion) {
        cached = {
          viewerId,
          version,
          data: result.data,
          expiresAt: Math.min(result.expiresAt, Date.now() + CACHE_TTL_MS),
        }
      }
      return result.data
    }).finally(() => {
      if (pending?.promise === promise) pending = undefined
    })

    pending = { viewerId, version, promise }
    return promise
  }

  return { read, load }
}

export function earliestShopExpiry(dates: (string | null | undefined)[]) {
  return dates.reduce((earliest, date) => {
    const expiresAt = date ? Date.parse(date) : Number.POSITIVE_INFINITY
    return Number.isNaN(expiresAt) ? earliest : Math.min(earliest, expiresAt)
  }, Number.POSITIVE_INFINITY)
}

type ResourceResult<T> = { viewerId: string | null; version: number; data?: T; error?: string }

export function useMarketplaceResource<T>(
  resource: ReturnType<typeof createMarketplaceResource<T>>,
  viewerId: string | null,
  fallbackError: string,
) {
  const version = useSyncExternalStore(subscribeToMarketplace, readMarketplaceVersion)
  const [result, setResult] = useState<ResourceResult<T>>()

  useEffect(() => {
    let active = true
    void resource.load(viewerId).then(data => {
      if (active) setResult({ viewerId, version, data })
    }, (error: unknown) => {
      if (!active) return
      const message = error && typeof error === 'object' && 'message' in error ? error.message : null
      setResult({ viewerId, version, error: typeof message === 'string' ? message : fallbackError })
    })
    return () => { active = false }
  }, [resource, viewerId, fallbackError, version])

  const current = result?.viewerId === viewerId && result.version === version ? result : undefined
  const data = current?.data ?? resource.read(viewerId)
  return { data, error: current?.error, loading: !current && data === undefined }
}
