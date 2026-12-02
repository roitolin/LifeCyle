import type { Session } from '@supabase/supabase-js'
import { isolatedAuthClient } from '@/lib/supabase'

export type WebRememberedAccount = {
  id: string
  email: string
  fullName: string
  photoURL: string | null
  lastUsedAt: string
  canResume: boolean
}

type AccountProfile = Record<string, unknown> | null | undefined
type StoredAccount = Omit<WebRememberedAccount, 'canResume'> & { refreshToken?: string }

const REMEMBERED_ACCOUNTS_KEY = 'lifecycle_remembered_accounts'
const MAX_REMEMBERED_ACCOUNTS = 6
const OAUTH_REMEMBER_KEY = 'lifecycle_oauth_remember'

export function setWebOAuthRememberPreference(remember: boolean) {
  try {
    window.sessionStorage.setItem(OAUTH_REMEMBER_KEY, remember ? '1' : '0')
  } catch {
    // Sign-in can continue without this preference.
  }
}

export function takeWebOAuthRememberPreference() {
  try {
    const stored = window.sessionStorage.getItem(OAUTH_REMEMBER_KEY)
    window.sessionStorage.removeItem(OAUTH_REMEMBER_KEY)
    return stored === null ? undefined : stored === '1'
  } catch {
    return undefined
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function normalizeAccount(value: unknown): StoredAccount | null {
  if (!value || typeof value !== 'object') return null
  const candidate = value as Partial<StoredAccount>
  if (!isNonEmptyString(candidate.id) || !isNonEmptyString(candidate.email)) return null

  return {
    id: candidate.id.trim(),
    email: candidate.email.trim(),
    fullName: isNonEmptyString(candidate.fullName)
      ? candidate.fullName.trim()
      : candidate.email.trim().split('@')[0],
    photoURL: isNonEmptyString(candidate.photoURL) ? candidate.photoURL.trim() : null,
    lastUsedAt: isNonEmptyString(candidate.lastUsedAt)
      ? candidate.lastUsedAt
      : new Date(0).toISOString(),
    refreshToken: isNonEmptyString(candidate.refreshToken) ? candidate.refreshToken : undefined,
  }
}

function writeAccounts(accounts: StoredAccount[]) {
  try {
    window.localStorage.setItem(
      REMEMBERED_ACCOUNTS_KEY,
      JSON.stringify(accounts.slice(0, MAX_REMEMBERED_ACCOUNTS)),
    )
  } catch {
    // The browser may block storage. Sign-in is still available.
  }
}

function readAccounts(): StoredAccount[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(REMEMBERED_ACCOUNTS_KEY) || '[]')
    if (!Array.isArray(parsed)) return []
    return parsed
      .map(normalizeAccount)
      .filter((account): account is StoredAccount => account !== null)
      .sort((left, right) => right.lastUsedAt.localeCompare(left.lastUsedAt))
  } catch {
    return []
  }
}

export function getWebRememberedAccounts(): WebRememberedAccount[] {
  return readAccounts().map(({ refreshToken, ...account }) => ({ ...account, canResume: Boolean(refreshToken) }))
}

export function rememberWebAccount(session: Session, profile?: AccountProfile, rememberSession?: boolean) {
  const id = session.user.id.trim()
  const email = String(session.user.email || '').trim()
  if (!id || !email) return

  const existing = readAccounts()
  const previous = existing.find((account) => account.id === id)
  const metadata = session.user.user_metadata || {}
  const fullName = String(
    profile?.fullName ||
      metadata.fullName ||
      metadata.name ||
      previous?.fullName ||
      email.split('@')[0],
  ).trim()
  const photoURL = String(
    profile?.photoURL ||
      metadata.photoURL ||
      metadata.avatar_url ||
      previous?.photoURL ||
      '',
  ).trim()

  const account: StoredAccount = {
    id,
    email,
    fullName: fullName || email.split('@')[0],
    photoURL: photoURL || null,
    lastUsedAt: new Date().toISOString(),
    refreshToken: (rememberSession ?? Boolean(previous?.refreshToken)) ? session.refresh_token : undefined,
  }

  writeAccounts([account, ...existing.filter((item) => item.id !== id)])
}

export function updateWebRememberedSession(session: Session) {
  const accounts = readAccounts()
  const account = accounts.find(item => item.id === session.user.id)
  if (!account?.refreshToken || account.refreshToken === session.refresh_token) return
  account.refreshToken = session.refresh_token
  writeAccounts(accounts)
}

export async function resumeWebRememberedSession(accountId: string): Promise<Session | null> {
  const resume = async () => {
    const refreshToken = readAccounts().find(account => account.id === accountId)?.refreshToken
    if (!refreshToken) return null

    const { data, error } = await isolatedAuthClient.auth.refreshSession({ refresh_token: refreshToken })
    const accounts = readAccounts()
    const account = accounts.find(item => item.id === accountId)
    if (account?.refreshToken !== refreshToken) return null

    if (error && (!error.status || error.status === 429 || error.status >= 500)) throw error
    const session = data.session?.user.id === accountId ? data.session : null
    account.refreshToken = session?.refresh_token
    writeAccounts(accounts)
    return session
  }

  // Only one tab should rotate a saved refresh token at a time.
  return navigator.locks ? navigator.locks.request('lifecycle-remembered-session', resume) : resume()
}

export function forgetWebRememberedAccount(accountId: string) {
  const normalizedId = accountId.trim()
  if (!normalizedId) return
  writeAccounts(readAccounts().filter((account) => account.id !== normalizedId))
}
