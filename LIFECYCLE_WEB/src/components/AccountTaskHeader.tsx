import { Link } from 'react-router-dom'
import AccountMobileNavigation from '@/components/AccountMobileNavigation'
import BrandLogo from '@/components/BrandLogo'
import HeaderAccountMenu from '@/components/HeaderAccountMenu'
import './AccountTaskHeader.css'

export default function AccountTaskHeader({ title, showShopCenter = false, showAccountNavigation = false }: {
  title: string
  showShopCenter?: boolean
  showAccountNavigation?: boolean
}) {
  return (
    <header className="account-task-header">
      <div className="account-task-header-inner">
        <div className="account-task-brand-group">
          {showAccountNavigation && <AccountMobileNavigation showUnreadBadge={false} />}
          <BrandLogo to="/funeral" compact className="account-task-brand" />
        </div>
        <h1>{title}</h1>
        <div className="account-task-header-actions">
          <Link className="account-task-help" to="/user/help">Help Centre</Link>
          <HeaderAccountMenu task showShopCenter={showShopCenter} />
        </div>
      </div>
    </header>
  )
}
