import bankSetupStepOne from '../../../assets/Shop Center Guides and FAQs/Withdrawal_Account_Setup/withdrawalAcc_Setup_step1.png'
import bankSetupStepTwo from '../../../assets/Shop Center Guides and FAQs/Withdrawal_Account_Setup/withdrawalAcc_Setup_step2.png'
import withdrawalStepOne from '../../../assets/Shop Center Guides and FAQs/Withdrawal_STEPS/withdrawal_Step1.png'
import withdrawalStepTwo from '../../../assets/Shop Center Guides and FAQs/Withdrawal_STEPS/withdrawal_step2.png'
import GuideWorkspace, { GuideScreenshot, type Guide, type GuideGroup } from './GuideWorkspace'
import { Link, Navigate, useParams } from 'react-router-dom'

function CommissionExample() {
  return (
    <table className="shop-guide-table">
      <caption>Example of a ₱10,000 online payment</caption>
      <thead>
        <tr><th scope="col">Payment breakdown</th><th scope="col">Amount</th></tr>
      </thead>
      <tbody>
        <tr><th scope="row">Family payment</th><td>₱10,000</td></tr>
        <tr><th scope="row">LifeCycle admin commission (₱10,000 × 30%)</th><td>₱3,000</td></tr>
        <tr className="shop-guide-table-total"><th scope="row">Shop earnings (₱10,000 − ₱3,000)</th><td>₱7,000</td></tr>
      </tbody>
    </table>
  )
}

const financeGuides: Guide[] = [
  {
    id: 'online-payments',
    label: 'Online payments and earnings',
    title: 'How online payments become shop earnings',
    description: 'Find what the family paid, how commission is calculated, and what your shop earns from an online payment.',
    sections: [
      { id: 'payment-records', title: 'Find the family’s payment', content: <p>Open Family Payments to review the amount paid, the receipt, and the payment status. A down payment shows the amount collected so far.</p> },
      { id: 'commission', title: 'Understand the commission', content: <p>LifeCycle calculates a 30% commission on the amount collected for each online service payment. The remaining 70% is your shop’s net earning. Eligible online earnings appear in <Link to="/seller/help/withdrawals">Withdrawals</Link>.</p> },
      { id: 'example', title: 'Example payment breakdown', content: <CommissionExample /> },
    ],
    action: { to: '/seller?tab=payments', label: 'Open Family Payments' },
  },
  {
    id: 'cash-bookings',
    label: 'Cash bookings',
    title: 'Accept and record cash payments',
    description: 'Collect cash from the family and confirm the payment with a receipt.',
    sections: [
      { id: 'cash-payment', title: 'When a family chooses cash', content: (
        <p>The family pays your shop directly. Check the service request to see whether they chose a full payment or a down payment and how much to collect. LifeCycle reserves the <Link to="/seller/help/cash-deductions">cash booking commission</Link> from your prepaid balance when the family chooses cash.</p>
      ) },
      { id: 'cash-receipt', title: 'Record the cash payment', content: (
        <ol>
          <li>Collect the agreed cash amount and give the family a receipt.</li>
          <li>Open the booking in <strong>Service Requests</strong> and enter that receipt number.</li>
          <li>Select <strong>Record cash received</strong> to verify the payment and finalize the reserved commission.</li>
        </ol>
      ) },
    ],
    action: { to: '/seller?tab=orders', label: 'Open Service Requests' },
  },
  {
    id: 'cash-deductions',
    label: 'Commission deductions',
    title: 'How cash booking commission deductions work',
    description: 'Learn how LifeCycle deducts the 30% cash booking commission from your prepaid balance and how to match the deduction to a receipt.',
    sections: [
      { id: 'prepaid-balance', title: 'When the commission is reserved', content: (
        <p>When a family chooses cash, LifeCycle sets aside <strong>30% of the selected cash payment</strong> from your prepaid commission balance. The amount is reserved immediately, so your available balance drops before the family pays. The family pays the full agreed cash amount directly to your shop. Check your available commission balance in <strong>LifeCycle Payments</strong>.</p>
      ) },
      { id: 'deduction-examples', title: 'Full payment and down payment examples', content: (
        <>
          <p>Both examples start with ₱5,000 in available prepaid commission credit.</p>
          <table className="shop-guide-table">
            <caption>How a cash booking affects your prepaid balance</caption>
            <thead><tr><th scope="col">Detail</th><th scope="col">Full payment</th><th scope="col">Down payment</th></tr></thead>
            <tbody>
              <tr><th scope="row">Total booking price</th><td>₱10,000</td><td>₱10,000</td></tr>
              <tr><th scope="row">Cash the family pays now</th><td>₱10,000</td><td>₱4,000</td></tr>
              <tr><th scope="row">Commission reserved at 30%</th><td>₱3,000</td><td>₱1,200</td></tr>
              <tr className="shop-guide-table-total"><th scope="row">Prepaid credit left for other bookings</th><td>₱2,000</td><td>₱3,800</td></tr>
            </tbody>
          </table>
          <p className="shop-guide-cash-note">In the down payment example, the commission is based on the ₱4,000 due now. The family still owes ₱6,000 on the booking.</p>
        </>
      ) },
      { id: 'cash-receipt', title: 'When the deduction is finalized', content: (
        <p><Link to="/seller/help/cash-bookings#cash-receipt">Recording the cash receipt</Link> finalizes the deduction. In the full payment example, your available prepaid balance stays at ₱2,000 because LifeCycle already reserved the ₱3,000 commission when the family chose cash.</p>
      ) },
      { id: 'deduction-history', title: 'Find a deduction', content: (
        <p>Go to <strong>Withdrawals → History → Deductions</strong>. Open a completed deduction to check its amount and match the cash receipt number to your records. The prepaid balance in LifeCycle Payments shows how much credit is available for new cash bookings.</p>
      ) },
      { id: 'deduction-faq', title: 'Cash deduction FAQs', content: (
        <ol className="shop-guide-faq">
          <li>
            <h3>What if my prepaid balance is too low?</h3>
            <p>If a booking needs ₱3,000 in commission and you have ₱2,500 available, you’re ₱500 short. The family can use another available payment method. Contact LifeCycle for top-up instructions. Your prepaid balance updates after LifeCycle verifies the transfer.</p>
          </li>
          <li>
            <h3>What if the booking is canceled before payment?</h3>
            <p>Canceling an unpaid cash booking releases the reserved commission back into your prepaid balance. In the full payment example, the ₱3,000 reservation would bring your available balance from ₱2,000 back to ₱5,000, assuming there were no other transactions.</p>
          </li>
        </ol>
      ) },
    ],
    action: { to: '/seller?tab=admin_payments', label: 'Open LifeCycle Payments' },
  },
  {
    id: 'withdrawals',
    label: 'Balance and withdrawals',
    title: 'Withdraw your shop’s available balance',
    description: 'See what you can withdraw, how LifeCycle’s admin commission is calculated, and how to track a bank transfer.',
    sections: [
      { id: 'available-balance', title: 'When earnings are available', content: <p><strong>Available to withdraw</strong> shows your eligible online earnings after LifeCycle’s commission and any withdrawals that are processing or complete.</p> },
      { id: 'withdrawal-rules', title: 'Withdrawal rules', content: (
        <table className="shop-guide-table">
          <caption>Manual withdrawals in Shop Center</caption>
          <thead><tr><th scope="col">Detail</th><th scope="col">How it works</th></tr></thead>
          <tbody>
            <tr><th scope="row">Destination</th><td>Withdraw to an active bank account verified by a LifeCycle admin.</td></tr>
            <tr><th scope="row">Frequency</th><td>Each shop can submit one withdrawal per Philippine calendar day. A submitted request uses that day’s slot even if the transfer fails.</td></tr>
            <tr><th scope="row">Withdrawal amount</th><td>Enter a positive amount up to ₱100,000 or your available balance, whichever is lower. Select <strong>Max</strong> to use that limit.</td></tr>
            <tr><th scope="row">Commission</th><td>The <Link to="#admin-commission">LifeCycle admin commission</Link> is calculated on the family’s payment. LifeCycle submits the withdrawal for the amount you confirm.</td></tr>
          </tbody>
        </table>
      ) },
      { id: 'admin-commission', title: 'LifeCycle admin commission', content: (
        <>
          <p>For an online service payment, LifeCycle’s commission is <strong>30% of the amount the family pays</strong>. The remaining <strong>70%</strong> is credited as shop earnings. If the family pays a deposit, the calculation uses the deposit collected.</p>
          <CommissionExample />
        </>
      ) },
      { id: 'request-a-withdrawal', title: 'Request a withdrawal', content: (
        <>
          <p>You’ll need a <Link to="/seller/help/withdrawal-account-setup">verified withdrawal account</Link> to request a transfer.</p>
          <ol className="shop-guide-illustrated-steps">
            <li>
              Open <strong>Withdrawals</strong> under Finance in the Shop Center sidebar.
              <GuideScreenshot src={withdrawalStepOne} alt="Shop Center dashboard with Withdrawals highlighted in the Finance menu." />
            </li>
            <li>
              Select <strong>Withdraw</strong> next to your available balance.
              <GuideScreenshot src={withdrawalStepTwo} alt="Withdrawals page with the Withdraw button highlighted beside the available balance." />
            </li>
            <li>Enter the amount and select <strong>Withdraw</strong>. Review the bank account and amount before you confirm.</li>
          </ol>
          <p className="shop-guide-screenshot-note">The screenshots show an example balance. Your available amount will vary.</p>
        </>
      ) },
      { id: 'transfer-status', title: 'Check the transfer status', content: <p>Find the transfer in the withdrawal history to view its amount, status, and reference number. A withdrawal stays in progress until the provider reports success and an admin confirms it. Failed, canceled, or reversed transfers are released back to the balance.</p> },
      { id: 'withdrawal-faq', title: 'Withdrawal FAQs', content: (
        <ol className="shop-guide-faq">
          <li>
            <h3>Why did my available balance drop before the money reached my bank?</h3>
            <p>LifeCycle sets the requested amount aside while the transfer is processing. You can follow its status in <strong>Withdrawals → History</strong>.</p>
          </li>
          <li>
            <h3>Can I withdraw money from a cash booking?</h3>
            <p>Your shop collects cash directly from the family. LifeCycle handles the commission through your <Link to="/seller/help/cash-deductions">prepaid commission balance</Link>.</p>
          </li>
          <li>
            <h3>What if my bank account is pending verification?</h3>
            <p>Wait for an admin to verify it. Check its status in <strong>Withdrawals → Manage bank account</strong>.</p>
          </li>
        </ol>
      ) },
    ],
    action: { to: '/seller?tab=withdrawals', label: 'Open Withdrawals' },
  },
  {
    id: 'withdrawal-account-setup',
    label: 'Set up a withdrawal account',
    title: 'Set up a bank account for withdrawals',
    description: 'Add and verify the bank account where your shop will receive withdrawals.',
    sections: [
      { id: 'manage-bank-account', title: '1. Open bank account settings', content: (
        <>
          <p>In <strong>Withdrawals</strong>, select <strong>Manage bank account</strong> under Primary bank account. On the Payout methods page, select <strong>Add payout method</strong>.</p>
          <GuideScreenshot src={bankSetupStepOne} alt="Withdrawals page with Manage bank account highlighted in the Primary bank account panel." />
        </>
      ) },
      { id: 'save-payout-method', title: '2. Enter and save your bank details', content: (
        <>
          <p>Enter the name registered with your bank, select the bank, and fill in the account number and email. Confirm that your details are correct, then select <strong>Save payout method</strong>.</p>
          <GuideScreenshot src={bankSetupStepTwo} alt="Add payout method form with the name, bank, account number, and email fields highlighted." height={913} />
          <p>Once an admin verifies the account, you can <Link to="/seller/help/withdrawals#request-a-withdrawal">request a withdrawal</Link>.</p>
        </>
      ) },
    ],
    action: { to: '/seller?tab=withdrawals', label: 'Open Withdrawals' },
  },
  {
    id: 'subscription',
    label: 'Shop subscription',
    title: 'Check or renew your shop subscription',
    description: 'Manage the subscription that lets your shop list its products on the marketplace.',
    sections: [
      { id: 'subscription-status', title: 'Check fees, dates, and receipts', content: <p>Open LifeCycle Payments to see your current fee, expiry date, and payment history. Select a payment record to view its receipt.</p> },
      { id: 'renew-subscription', title: 'Renew an expired subscription', content: <p>Use the payment option in LifeCycle Payments when renewal is available. After LifeCycle confirms the payment, use Profile &amp; Settings to take your storefront live.</p> },
    ],
    action: { to: '/seller?tab=admin_payments', label: 'Check subscription details' },
  },
]

const shopGuides: Guide[] = [
  {
    id: 'service-requests',
    label: 'Service requests',
    title: 'Manage service requests',
    description: 'Review and track the arrangements families request from your shop.',
    sections: [
      { id: 'review-requests', title: 'Review the request', content: <p>Open a request to check the family’s details, confirm availability, and follow its payment and service status.</p> },
      { id: 'contact-families', title: 'Coordinate with the family', content: <p>Use Shop Center Messages to discuss the arrangement and answer the family’s questions.</p> },
    ],
    action: { to: '/seller?tab=orders', label: 'Open Service Requests' },
  },
  {
    id: 'products-and-packages',
    label: 'Products and packages',
    title: 'Update products and package inclusions',
    description: 'Manage what families see on each listing and what comes with a casket.',
    sections: [
      { id: 'edit-products', title: 'Update a product listing', content: <p>Open Product Catalog to edit photos, stock, prices, and variations.</p> },
      { id: 'shared-inclusions', title: 'Update shared inclusions', content: <p>Edit the names and photos in Packages, then save. Open a product to check how the saved inclusions appear in its package preview.</p> },
    ],
    action: { to: '/seller?tab=products', label: 'Open Product Catalog' },
  },
  {
    id: 'storefront',
    label: 'Storefront settings',
    title: 'Manage your public storefront',
    description: 'Keep your shop information current and control when it appears on the marketplace.',
    sections: [
      { id: 'shop-profile', title: 'Update your profile', content: <p>Use Profile &amp; Settings to update your shop name, address, contact details, logo, and cover photo.</p> },
      { id: 'shop-availability', title: 'Change storefront availability', content: <p>Use the storefront availability controls in Profile &amp; Settings to take the shop live or offline.</p> },
    ],
    action: { to: '/seller?tab=settings', label: 'Open Profile & Settings' },
  },
]

const guideGroups: GuideGroup[] = [
  { title: 'Finance', guides: financeGuides },
  { title: 'Shop operations', guides: shopGuides, hidden: true },
]

export default function SellerHelpCentre() {
  const { topic } = useParams()
  if (topic === 'request-and-track-service') return <Navigate to="/user/help/request-and-track-service" replace />

  return <GuideWorkspace groups={guideGroups} defaultGuide={financeGuides[0]} helpPath="/seller/help" returnTo={{ to: '/seller', label: 'Shop Center' }} />
}
