import { Link, useOutletContext } from 'react-router-dom'
import type { User } from '@supabase/supabase-js'
import AccountMobileNavigation from '@/components/AccountMobileNavigation'
import BrandLogo from '@/components/BrandLogo'
import HeaderAccountMenu, { type HeaderAccountProfile } from '@/components/HeaderAccountMenu'
import './AccountTaskHeader.css'

export type AccountHeaderProfile = HeaderAccountProfile

export default function AccountTaskHeader({ title, profile, showShopCenter = false, showAccountNavigation = false }: {
  title: string
  profile: AccountHeaderProfile | null
  showShopCenter?: boolean
  showAccountNavigation?: boolean
}) {
  const viewer = useOutletContext<User | null>()

  return (
    <header className="account-task-header">
      <div className="account-task-header-inner">
        <div className="account-task-brand-group">
          {showAccountNavigation && <AccountMobileNavigation profile={profile} email={viewer?.email} />}
          <BrandLogo to="/funeral" compact className="account-task-brand" />
        </div>
        <h1>{title}</h1>
        <div className="account-task-header-actions">
          <Link className="account-task-help" to="/user/help">Help Centre</Link>
          <HeaderAccountMenu profile={profile} task showShopCenter={showShopCenter} />
        </div>
      </div>
    </header>
  )
}
