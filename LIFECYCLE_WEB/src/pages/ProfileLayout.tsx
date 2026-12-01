import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import type { User } from '@supabase/supabase-js'
import AccountMobileNavigation from '@/components/AccountMobileNavigation'
import AttentionBadge from '@/components/AttentionBadge'
import { useNotificationAttention } from '@/hooks/useNotificationAttention'
import { attentionLabel, countAttentionByPage } from '@/utils/notificationAttention'
import BrandLogo from '@/components/BrandLogo'
import PageBackButton from '@/components/PageBackButton'
import HeaderAccountMenu, { type HeaderAccountProfile } from '@/components/HeaderAccountMenu'
import { supabase } from '@/lib/supabase'
import { accountLinks, accountPolicyLinks, accountSupportLinks } from '@/utils/accountNavigation'
import './UserProfilePage.css'

type ProfileLayoutProps = {
  children: ReactNode
  title: string
  subtitle?: string
  mainClassName?: string
  headerAction?: ReactNode
}

export default function ProfileLayout({ children, title, subtitle, mainClassName, headerAction }: ProfileLayoutProps) {
  const [viewer, setViewer] = useState<User | null>(null)
  const [profile, setProfile] = useState<HeaderAccountProfile | null>(null)
  const navigate = useNavigate()
  const { items } = useNotificationAttention()
  const attentionCounts = countAttentionByPage(items, false)

  useEffect(() => {
    const load = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        navigate('/login')
        return
      }
      setViewer(session.user)
      const { data } = await supabase.from('users').select('*').eq('id', session.user.id).maybeSingle()
      if (data) setProfile(data)
    }
    void load()
  }, [navigate])

  const navLink = ({ to, label }: { to: string; label: string }) => {
    const count = attentionCounts.get(to) ?? 0
    return <NavLink key={to} to={to} end aria-label={attentionLabel(label, count)}>{label}<AttentionBadge count={count} /></NavLink>
  }

  return (
    <div className="sp-page profile-page">
      <header className="sp-header profile-app-header">
        <div className="sp-header-inner profile-app-header-inner">
          <div className="profile-mobile-brand-row">
            <AccountMobileNavigation profile={profile} email={viewer?.email} />
            <BrandLogo compact className="profile-brand-logo" />
          </div>
          <div className="profile-mobile-header-actions">
            <PageBackButton className="profile-mobile-home-link" />
          </div>
          <div className="profile-desktop-header-actions">
            <Link to="/funeral" className="profile-browse-link">Browse services</Link>
            <HeaderAccountMenu profile={profile} fallbackName={viewer?.email} showNotifications={false} />
          </div>
        </div>
      </header>

      <div className="sp-body">
        <div className="sp-body-inner profile-body-grid">
          <aside className="profile-sidebar">
            <nav className="profile-nav" aria-label="Account navigation">
              <div className="profile-nav-group">{accountLinks.map(link => navLink(link))}</div>
              <div className="profile-nav-group profile-nav-support">{accountSupportLinks.map(link => navLink(link))}</div>
              <div className="profile-nav-group profile-nav-legal">
                {accountPolicyLinks.map(link => navLink(link))}
              </div>
            </nav>
          </aside>

          <main className={mainClassName ? `profile-main ${mainClassName}` : 'profile-main'}>
            <div className="profile-header">
              <h1>{title}</h1>
              {subtitle && <p>{subtitle}</p>}
              {headerAction}
            </div>
            <div className="profile-content">{children}</div>
          </main>
        </div>
      </div>
    </div>
  )
}
