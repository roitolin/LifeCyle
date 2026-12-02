const localOrigin = 'https://lifecycle.invalid'

export function getLocalReturnPath(path: string): string {
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return ''

  try {
    const { origin, pathname, search, hash } = new URL(path, localOrigin)
    return origin === localOrigin && !pathname.startsWith('//') ? pathname + search + hash : ''
  } catch {
    return ''
  }
}

export function getPostSignInPath(role: string | null | undefined, nextPath: string, userFallback = '/app') {
  const next = getLocalReturnPath(nextPath)
  const isAdminRoute = /^\/admin(?:[/?#]|$)/i.test(next)
  const normalizedRole = role?.trim().toLowerCase()
  if (normalizedRole === 'admin' || normalizedRole === 'super_admin') {
    return isAdminRoute ? next : '/admin/dashboard'
  }
  return next && !isAdminRoute ? next : userFallback
}
