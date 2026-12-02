import selectCasket from '../../../assets/Web Guides and FAQs/Service Request/01_web_select_casket.png'
import addToCart from '../../../assets/Web Guides and FAQs/Service Request/02_web_add_to_cart.png'
import selectCartItem from '../../../assets/Web Guides and FAQs/Service Request/03_web_select_cart_item.png'
import checkOut from '../../../assets/Web Guides and FAQs/Service Request/04_web_checkout.png'
import requestDetails from '../../../assets/Web Guides and FAQs/Service Request/05_web_service_arrangement_details.png'
import sendRequest from '../../../assets/Web Guides and FAQs/Service Request/06_web_send_service_request.png'
import openRequests from '../../../assets/Web Guides and FAQs/Service Request/07_web_open_my_service_requests.png'
import trackRequest from '../../../assets/Web Guides and FAQs/Service Request/08_web_track_service_requests.png'
import openFuneralShops from '../../../assets/Web Guides and FAQs/01_web_custom_funeral_shops.png'
import chooseCustomCasket from '../../../assets/Web Guides and FAQs/02_web_custom_funeral_shops.png'
import customRequestDetails from '../../../assets/Web Guides and FAQs/03_web_custom_photos_arrangement.png'
import sendCustomRequest from '../../../assets/Web Guides and FAQs/04_web_send_custom_request.png'
import { Link } from 'react-router-dom'
import { customerGuideFaqs, serviceRequestGuideTitle } from '../../../shared/serviceRequestGuide'
import GuideWorkspace, { GuideScreenshot, type Guide, type GuideGroup } from './GuideWorkspace'

const requestSteps = [
  {
    id: 'select-casket', title: 'Choose a casket',
    text: 'Browse Available Caskets in the marketplace and open a listing to see its price, options, and availability.',
    screenshot: selectCasket, height: 915, alt: 'Available Caskets with a casket listing highlighted.',
  },
  {
    id: 'buy-now', title: 'Add the casket to your cart',
    text: 'Choose a variation if the listing offers one, select Add to cart, then open the shopping cart in the header. You can also select Buy now to go directly to the request form.',
    screenshot: addToCart, height: 925, alt: 'Product page with Add to cart and the shopping cart icon highlighted.',
  },
  {
    id: 'select-cart-item', title: 'Select the cart item',
    text: 'Tick the checkbox beside the casket you want to request. Select one casket per service request.',
    screenshot: selectCartItem, height: 916, alt: 'Shopping cart with the checkbox beside a casket highlighted.',
  },
  {
    id: 'checkout', title: 'Check out',
    text: 'Review the casket and total in the order summary, then select Check out to open the Service Request form.',
    screenshot: checkOut, height: 913, alt: 'Shopping cart with one item selected and Check out highlighted.',
  },
  {
    id: 'service-request-details', title: 'Fill in the arrangement details',
    text: 'Upload a memorial portrait and enter the required arrangement details, including your loved one’s name and dates of birth and passing.',
    screenshot: requestDetails, height: 916, alt: 'Service Request form with the memorial portrait and arrangement details highlighted.',
  },
  {
    id: 'send-service-request', title: 'Send the service request',
    text: 'Complete the wake schedule, burial time, pickup address, and contact number. Review the form, select Send Service Request, and confirm. The shop reviews your request before asking for payment.',
    screenshot: sendRequest, height: 917, alt: 'Service Request form with schedule and contact fields and Send Service Request highlighted.',
  },
  {
    id: 'my-service-requests', title: 'Open My Service Requests',
    text: 'Open the account menu in the web header and select My Service Requests.',
    screenshot: openRequests, height: 912, alt: 'Account menu with My Service Requests highlighted.',
  },
  {
    id: 'track-service-request', title: 'Track the request and next steps',
    text: 'Check the status on your request card. Use Refresh to check for updates or View details to open the request. If it shows Awaiting Payment, select Choose payment method to see your options.',
    screenshot: trackRequest, height: 917, alt: 'My Service Requests with Refresh, status badges, View details, and Choose payment method highlighted.',
  },
]
const requestGuide: Guide = {
  id: 'request-and-track-service',
  label: 'Request and track a funeral service',
  title: serviceRequestGuideTitle,
  description: 'Choose a casket, send your arrangement details to the shop, and track the request from your LifeCycle account.',
  sections: requestSteps.map((step, index) => ({
    id: step.id,
    title: `${index + 1}. ${step.title}`,
    content: (
      <>
        <p>{step.text}</p>
        <GuideScreenshot src={step.screenshot} alt={step.alt} height={step.height} />
      </>
    ),
  })),
  action: { to: '/user/requests', label: 'Open My Service Requests' },
}
const customCasketGuide: Guide = {
  id: 'request-a-custom-casket',
  label: 'Request a custom casket',
  title: 'How to request a custom casket',
  description: 'Send your design and arrangement details to a funeral shop for review, then track its response in your account.',
  sections: [
    { id: 'open-funeral-shops', title: '1. Open Funeral Shops', content: (
      <>
        <p>Open <Link to="/funeral/shops">Funeral Shops</Link> from the search filters in the LifeCycle marketplace.</p>
        <GuideScreenshot src={openFuneralShops} alt="Marketplace search filters with Funeral Shops highlighted." />
      </>
    ) },
    { id: 'choose-a-shop', title: '2. Choose a funeral shop', content: (
      <>
        <p>Find the shop you want to work with and select <strong>Custom casket</strong> on its card.</p>
        <GuideScreenshot src={chooseCustomCasket} alt="Funeral shops list with the Custom casket button highlighted on a shop card." height={911} />
      </>
    ) },
    { id: 'photos-and-arrangement', title: '3. Add photos and arrangement details', content: (
      <>
        <p>Upload a memorial portrait, fill in the arrangement details, and add a design reference photo if you have one.</p>
        <GuideScreenshot src={customRequestDetails} alt="Custom casket request form with the memorial portrait, design reference, and arrangement details highlighted." height={913} />
      </>
    ) },
    { id: 'send-custom-request', title: '4. Submit and track the request', content: (
      <>
        <p>Complete the schedule, pickup address, and contact number. Under <strong>Custom Design Specifications</strong>, describe the materials, colors, or features you want. Select <strong>Send Custom Request</strong> and confirm. Open <strong>My Service Requests</strong> to check the shop’s response and see its price if it accepts.</p>
        <GuideScreenshot src={sendCustomRequest} alt="Custom casket request form with pickup address, contact number, design specifications, and Send Custom Request highlighted." height={912} />
      </>
    ) },
  ],
  action: { to: '/user/requests', label: 'Open My Service Requests' },
}
const faqGuide: Guide = {
  id: 'faqs',
  label: 'Frequently asked questions',
  title: 'Frequently asked questions',
  description: 'Answers about finding a shop, sending requests, making payments, and getting support.',
  sections: customerGuideFaqs.map(faq => ({ id: faq.id, title: faq.title, content: <p>{faq.text}</p> })),
  action: { to: '/user/contact', label: 'Contact support' },
}

const guideGroups: GuideGroup[] = [{ title: 'Customer guides', guides: [requestGuide, customCasketGuide, faqGuide] }]

export default function HelpCentrePage() {
  return <GuideWorkspace groups={guideGroups} defaultGuide={requestGuide} helpPath="/user/help" returnTo={{ to: '/user/profile', label: 'Profile' }} />
}
