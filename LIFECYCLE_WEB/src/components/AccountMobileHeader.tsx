import { useEffect, useState } from 'react'
import AccountMobileNavigation from '@/components/AccountMobileNavigation'
import BrandLogo from '@/components/BrandLogo'
import type { HeaderAccountProfile } from '@/components/HeaderAccountMenu'
import PageBackButton from '@/components/PageBackButton'
import { supabase } from '@/lib/supabase'
import '@/pages/UserProfilePage.css'

type AccountMobileHeaderProps = {
  homeTo?: string
  backTo?: string
  homeLabel?: string
  showAccountMenu?: boolean
}

export default function AccountMobileHeader({ homeTo = '/funeral', backTo, homeLabel = 'home', showAccountMenu = true }: AccountMobileHeaderProps) {
  const [account, setAccount] = useState<{ email?: string; profile?: HeaderAccountProfile | null } | null>(null)

  useEffect(() => {
    if (!showAccountMenu) return
    let active = true
    const loadAccount = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!active || !session?.user) return

      const { id, email } = session.user
      setAccount({ email })
      const { data: profile } = await supabase.from('users').select('fullName, photoURL, gender').eq('id', id).maybeSingle()
      if (active) setAccount({ email, profile })
    }

    void loadAccount().catch(() => { /* The public header is usable without account details. */ })
    return () => { active = false }
  }, [showAccountMenu])

  return (
    <div className="profile-page profile-mobile-account-header">
      <header className="sp-header profile-app-header">
        <div className="sp-header-inner profile-app-header-inner">
          <div className="profile-mobile-brand-row">
            {showAccountMenu && account && <AccountMobileNavigation profile={account.profile} email={account.email} />}
            <BrandLogo to={homeTo} ariaLabel={`LifeCycle ${homeLabel}`} compact className="profile-brand-logo" />
          </div>
          <div className="profile-mobile-header-actions">
            <PageBackButton fallbackTo={homeTo} to={backTo} label={backTo ? `Back to ${homeLabel}` : undefined} className="profile-mobile-home-link" />
          </div>
        </div>
      </header>
    </div>
  )
}
