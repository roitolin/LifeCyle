import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { ensureOwnUserProfile } from '@/lib/userProfile'
import { getTermsAgreementPath, needsTermsAgreement } from '@/lib/termsAgreement'
import { clearLoginAttempts, getLoginBlockState, recordFailedLoginAttempt } from '@/utils/authAttemptGuard'
import { getLocalReturnPath, getPostSignInPath } from '@/utils/authRedirect'
import { normalizeEmail } from '@/utils/inputSecurity'
import { APP_ICON_TRANSPARENT_URL } from '@/assets/appIconAssets'
import PageBackButton from '@/components/PageBackButton'
import SocialAuthButtons from '@/components/SocialAuthButtons'
import { recordWebAdminLoginActivity } from '@/utils/adminActivity'
import {
  recordWebAccountLoginActivity,
  registerWebAccountSession,
} from '@/utils/accountActivity'
import {
  forgetWebRememberedAccount,
  getWebRememberedAccounts,
  rememberWebAccount,
  resumeWebRememberedSession,
  takeWebOAuthRememberPreference,
  updateWebRememberedSession,
} from '@/utils/webDeviceAccounts'

type BanDialog = {
  reason: string
  banEndsLabel: string
}

function getRememberedEmail(): string {
  try {
    return window.localStorage.getItem('lifecycle-remembered-email') || ''
  } catch {
    return ''
  }
}

function toDate(value: unknown): Date | null {
  if (!value) return null

  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value

  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    const maybeTimestamp = value as { toDate?: () => Date }
    const converted = maybeTimestamp.toDate?.()
    return converted && !Number.isNaN(converted.getTime()) ? converted : null
  }

  const parsed = new Date(String(value))
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function getLoginErrorMessage(errorCode: string): string {
  if (errorCode === 'auth/invalid-credential' || errorCode === 'auth/user-not-found') {
    return "We couldn't find an account with that email. Please check for typos or sign up first."
  }
  if (errorCode === 'auth/wrong-password') {
    return 'Incorrect password. Please try again.'
  }
  if (errorCode === 'auth/invalid-email') {
    return 'Please enter a valid email address.'
  }
  if (errorCode === 'auth/user-disabled') {
    return 'This account has been disabled.'
  }
  if (errorCode === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a moment and try again.'
  }
  if (errorCode === 'auth/network-request-failed') {
    return 'Network error. Please check your internet connection.'
  }
  if (errorCode === 'invalid_credentials') {
    return 'Incorrect email or password. Please try again.'
  }
  if (errorCode === '42501') {
    return 'Your account profile could not be prepared. Please try again or contact support.'
  }
  return 'Unable to log in right now. Please try again.'
}

function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const supportEmail = 'support@lifecycle.app'
  const switchParams = new URLSearchParams(location.search)
  const isSwitching = switchParams.get('switch') === '1'
  const savedAccountId = (location.state as { savedAccountId?: string } | null)?.savedAccountId
  const [email, setEmail] = useState(() => switchParams.get('email') || (isSwitching ? '' : getRememberedEmail()))
  const [rememberMe, setRememberMe] = useState(() => Boolean(email && (
    email === getRememberedEmail() ||
    getWebRememberedAccounts().some(account => account.email === email && account.canResume)
  )))
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(Boolean(savedAccountId))
  const [error, setError] = useState('')
  const [banDialog, setBanDialog] = useState<BanDialog | null>(null)
  const oauthHandledRef = useRef(false)
  const savedSignInHandledRef = useRef('')

  useEffect(() => {
    const state = location.state as { banDialog?: BanDialog } | null
    if (state?.banDialog) {
      setBanDialog(state.banDialog)
    }
  }, [location.state])

  const infoMessage = useMemo(() => {
    const search = new URLSearchParams(location.search)
    if (search.get('registered') === '1') return 'Registration successful. Check your email to verify your account.'
    if (search.get('verifyExpired') === '1') return 'Verification session expired after 30 minutes. Please log in again.'
    if (search.get('passwordReset') === '1') return 'Your password has been reset. You can now log in with your new password.'
    if (search.get('accountDeleted') === '1') return 'Your account has been permanently deleted.'
    return ''
  }, [location.search])
  const redirectAfterLogin = useMemo(() => {
    const search = new URLSearchParams(location.search)
    return getLocalReturnPath(search.get('next') || '')
  }, [location.search])
  const registerTarget = redirectAfterLogin ? `/register?next=${encodeURIComponent(redirectAfterLogin)}` : '/register'

  const openSupportChannel = (channel: 'contact' | 'report') => {
    const subject = channel === 'contact' ? 'LifeCycle Login Help' : 'LifeCycle Report Login Issue'
    const body =
      channel === 'contact'
        ? `I need help logging in.\nEmail: ${email || '(not provided)'}\nIssue: `
        : `I want to report a login issue.\nEmail: ${email || '(not provided)'}\nDetails: `
    const url = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(supportEmail)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  const finishSignedInUser = useCallback(async (user: User, session: Session | null, rememberSession?: boolean) => {
    const normalizedUserEmail = normalizeEmail(user.email || '')
    const userData = await ensureOwnUserProfile(user)

    const userRole = String(userData.role || 'user').toLowerCase()
    const targetAfterLogin = getPostSignInPath(userRole, redirectAfterLogin)
    const disabled = Boolean(userData.disabled)
    const banReason = userData.banReason?.trim() || 'No reason provided by admin.'
    const bannedUntil = toDate(userData.bannedUntil)
    const hasValidBanEnd = bannedUntil !== null

    if (disabled && hasValidBanEnd && bannedUntil.getTime() <= Date.now()) {
      await supabase.from('users').update({
        disabled: false,
        banReason: null,
        bannedBy: null,
        bannedAt: null,
        bannedUntil: null,
      }).eq('id', user.id)
      navigate(targetAfterLogin, { replace: true })
      return
    }

    if (disabled) {
      forgetWebRememberedAccount(user.id)
      await supabase.auth.signOut()
      if (normalizedUserEmail) recordFailedLoginAttempt(normalizedUserEmail)
      setBanDialog({
        reason: banReason,
        banEndsLabel: hasValidBanEnd ? bannedUntil.toLocaleString(undefined, { hour12: true }) : 'No end date (permanent)',
      })
      return
    }

    if (!user.email_confirmed_at) {
      navigate(`/verify-email?next=${encodeURIComponent(targetAfterLogin)}`)
      return
    }

    if (normalizedUserEmail) clearLoginAttempts(normalizedUserEmail)
    const status = await registerWebAccountSession(session)
    if (status === 'revoked') {
      forgetWebRememberedAccount(user.id)
      await supabase.auth.signOut({ scope: 'local' })
      throw new Error('This session has ended. Sign in with your password to continue.')
    }
    if (session) rememberWebAccount(session, userData, rememberSession)
    await recordWebAccountLoginActivity('login_success')
    await recordWebAdminLoginActivity('login_success', userRole)
    if (needsTermsAgreement(userData)) {
      navigate(getTermsAgreementPath(targetAfterLogin), { replace: true })
      return
    }
    navigate(targetAfterLogin, { replace: true })
  }, [navigate, redirectAfterLogin])

  useEffect(() => {
    const search = new URLSearchParams(location.search)
    if (search.get('oauth') !== '1' || oauthHandledRef.current) return

    oauthHandledRef.current = true
    const rememberSession = takeWebOAuthRememberPreference()
    const oauthError = search.get('error_description') || search.get('error')
    if (oauthError) {
      setError(oauthError)
      return
    }

    setError('')
    setLoading(true)
    void supabase.auth.getSession()
      .then(async ({ data, error: sessionError }) => {
        if (sessionError) throw sessionError
        if (!data.session) throw new Error('Social sign-in did not return a valid session. Please try again.')
        await finishSignedInUser(data.session.user, data.session, rememberSession)
      })
      .catch((caughtError: unknown) => {
        const message = caughtError instanceof Error ? caughtError.message : String(caughtError || '')
        setError(message || 'Unable to complete social sign-in. Please try again.')
      })
      .finally(() => setLoading(false))
  }, [finishSignedInUser, location.search])

  useEffect(() => {
    if (!isSwitching || !savedAccountId || savedSignInHandledRef.current === location.key) return
    savedSignInHandledRef.current = location.key
    setLoading(true)
    setError('')

    const signInWithSavedSession = async () => {
      const { data: { session: current }, error: sessionError } = await supabase.auth.getSession()
      if (sessionError) throw sessionError
      if (current?.user.id === savedAccountId) {
        await finishSignedInUser(current.user, current)
        return
      }
      if (current) updateWebRememberedSession(current)

      const savedSession = await resumeWebRememberedSession(savedAccountId)
      if (!savedSession) {
        setError('This saved session has ended. Sign in once to remember this account again.')
        setRememberMe(true)
        return
      }
      const { data, error } = await supabase.auth.setSession({
        access_token: savedSession.access_token,
        refresh_token: savedSession.refresh_token,
      })
      if (error) throw error
      if (!data.session || data.session.user.id !== savedAccountId) throw new Error('Unable to restore the selected account.')
      await finishSignedInUser(data.session.user, data.session)
    }

    void signInWithSavedSession()
      .catch(() => setError('Could not open the saved account. Check your connection or sign in with your password.'))
      .finally(() => setLoading(false))
  }, [finishSignedInUser, isSwitching, location.key, savedAccountId])

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (loading) return

    const normalizedEmail = normalizeEmail(email)

    if (!normalizedEmail || !password.trim()) {
      setError('Please fill in all fields.')
      return
    }

    const blockState = getLoginBlockState(normalizedEmail)
    if (blockState.blocked) {
      setError(`Too many attempts. Please wait ${blockState.retryAfterSeconds}s before trying again.`)
      return
    }

    setError('')
    setLoading(true)

    try {
      const { data: { session: current } } = await supabase.auth.getSession()
      if (current) updateWebRememberedSession(current)
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      })
      if (authError) throw authError

      const user = authData.user
      if (!user) throw new Error('No user returned from Supabase.')
      try {
        if (rememberMe) window.localStorage.setItem('lifecycle-remembered-email', normalizedEmail)
        else window.localStorage.removeItem('lifecycle-remembered-email')
      } catch {
        // Remembering an email is optional; continue sign-in if browser storage is unavailable.
      }
      await finishSignedInUser(user, authData.session, rememberMe)
    } catch (caughtError) {
      const errorCode =
        typeof caughtError === 'object' && caughtError !== null && 'code' in caughtError
          ? String(caughtError.code)
          : ''
      const errorMessage =
        typeof caughtError === 'object' && caughtError !== null && 'message' in caughtError
          ? String(caughtError.message).toLowerCase()
          : ''
      if (errorCode === 'email_not_confirmed' || errorMessage.includes('email not confirmed')) {
        const verificationParams = new URLSearchParams({ email: normalizedEmail })
        if (redirectAfterLogin) verificationParams.set('next', redirectAfterLogin)
        navigate(`/verify-email?${verificationParams.toString()}`)
        return
      }
      recordFailedLoginAttempt(normalizedEmail)
      setError(getLoginErrorMessage(errorCode))
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-layout">
        <section className="auth-brand" aria-hidden="true">
          <div className="auth-brand-inner">
            <img className="auth-logo" src={APP_ICON_TRANSPARENT_URL} alt="LifeCycle" />
            <h2>LifeCycle</h2>
            <p className="auth-brand-tagline">Browse funeral shops and coordinate service requests.</p>
            <ul className="auth-brand-list">
              <li>
                <svg className="auth-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                <span>Active funeral shop listings</span>
              </li>
              <li>
                <svg className="auth-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                <span>Service and custom tribute requests</span>
              </li>
              <li>
                <svg className="auth-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                <span>Shop payment instructions and receipt review</span>
              </li>
            </ul>
          </div>
        </section>

        <section className="auth-card" aria-label="Login form">
          <div className="page-back-row auth-page-back"><PageBackButton fallbackTo="/" /></div>

          <div className="auth-card-head">
            <h1>Welcome Back</h1>
            <p className="auth-subtitle">Sign in to manage funeral service coordination.</p>

          {infoMessage ? <p className="auth-message auth-message-info">{infoMessage}</p> : null}
          {error ? <p className="auth-message auth-message-error">{error}</p> : null}
          </div>

          <form onSubmit={handleLogin} className="auth-form">
            <label htmlFor="login-email">Email</label>
            <input
              id="login-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              required
            />

            <label htmlFor="login-password">Password</label>
            <div className="password-field">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? (
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M3 3L21 21" strokeWidth="1.8" strokeLinecap="round" />
                    <path
                      d="M10.58 10.58C10.21 10.95 10 11.46 10 12C10 13.1 10.9 14 12 14C12.54 14 13.05 13.79 13.42 13.42"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                    <path
                      d="M9.88 5.09C10.56 4.89 11.27 4.79 12 4.79C16.5 4.79 20.27 8.06 21.25 12C20.91 13.36 20.18 14.6 19.15 15.55M14.12 18.91C13.44 19.11 12.73 19.21 12 19.21C7.5 19.21 3.73 15.94 2.75 12C3.31 9.75 4.78 7.83 6.77 6.65"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M2.75 12C3.73 8.06 7.5 4.79 12 4.79C16.5 4.79 20.27 8.06 21.25 12C20.27 15.94 16.5 19.21 12 19.21C7.5 19.21 3.73 15.94 2.75 12Z"
                      strokeWidth="1.8"
                    />
                    <circle cx="12" cy="12" r="3" strokeWidth="1.8" />
                  </svg>
                )}
              </button>
            </div>

            <div className='auth-forgot-row'>
              <label className="auth-remember-option">
                <input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} />
                <span>Remember me</span>
              </label>
              <Link to='/forgot-password'>Forgot password?</Link>
            </div>

            <button type="submit" className={`solid-btn auth-submit${loading ? ' auth-submit-loading' : ''}`} disabled={loading}>
              {loading ? 'Logging in...' : 'Login'}
            </button>
          </form>

          <SocialAuthButtons
            next={redirectAfterLogin}
            disabled={loading}
            rememberMe={rememberMe}
            onError={setError}
          />

          {!loading && getWebRememberedAccounts().length > 0 && (
            <p className="auth-switch">
              <Link to={redirectAfterLogin ? `/auth/switch-account?next=${encodeURIComponent(redirectAfterLogin)}` : '/auth/switch-account'}>
                Use a saved account
              </Link>
            </p>
          )}

          <p className="auth-switch">
            No account yet? <Link to={registerTarget}>Register</Link>
          </p>

          <section className="support-wrap" aria-label="Login support">
            <p className="support-label">Trouble logging in?</p>
            <div className="support-actions">
              <button type="button" className="ghost-btn support-btn" onClick={() => openSupportChannel('report')}>
                Report Login Issue
              </button>
            </div>
          </section>
        </section>
      </div>

      {banDialog ? (
        <div className="ban-overlay" role="dialog" aria-modal="true" aria-label="Account banned">
          <div className="ban-card">
            <h2>Account Banned</h2>
            <p>This account is currently restricted by admin moderation.</p>

            <div className="ban-item">
              <span>Reason</span>
              <strong>{banDialog.reason}</strong>
            </div>

            <div className="ban-item">
              <span>Ban Ends</span>
              <strong>{banDialog.banEndsLabel}</strong>
            </div>

            <div className="ban-actions">
              <button type="button" className="ghost-btn" onClick={() => setBanDialog(null)}>
                Back
              </button>
              <button type="button" className="solid-btn" onClick={() => openSupportChannel('contact')}>
                Contact Support
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  )
}

export default LoginPage
