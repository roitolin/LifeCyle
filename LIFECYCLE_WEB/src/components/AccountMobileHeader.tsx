import AccountMobileNavigation from '@/components/AccountMobileNavigation'
import BrandLogo from '@/components/BrandLogo'
import PageBackButton from '@/components/PageBackButton'
import { useAccountProfile } from '@/hooks/useAccountProfile'
import '@/pages/UserProfilePage.css'

type AccountMobileHeaderProps = {
  homeTo?: string
  backTo?: string
  homeLabel?: string
  showAccountMenu?: boolean
}

export default function AccountMobileHeader({ homeTo = '/funeral', backTo, homeLabel = 'home', showAccountMenu = true }: AccountMobileHeaderProps) {
  const { user } = useAccountProfile()

  return (
    <div className="profile-page profile-mobile-account-header">
      <header className="sp-header profile-app-header">
        <div className="sp-header-inner profile-app-header-inner">
          <div className="profile-mobile-brand-row">
            {showAccountMenu && user && <AccountMobileNavigation />}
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
