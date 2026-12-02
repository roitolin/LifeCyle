type ServiceRequestGuideStep = {
  id: string
  title: string
  text: string
  screenshotAlt?: string
}

export const serviceRequestGuideTitle = 'How to request and track a funeral service'

export const serviceRequestGuideSteps: ServiceRequestGuideStep[] = [
  { id: 'select-casket', title: 'Choose a casket', text: 'Browse the LifeCycle marketplace and open a casket listing to see its price, variations, and availability.', screenshotAlt: 'Available caskets with a listing highlighted.' },
  { id: 'buy-now', title: 'Select Buy now', text: 'Choose a variation if the listing offers one, then select Buy now to open the service request form.', screenshotAlt: 'Casket details with Buy now highlighted.' },
  { id: 'service-request-details', title: 'Fill in the arrangement details', text: 'Enter the requested details and follow the prompts to add a memorial portrait.', screenshotAlt: 'Service Request form with the memorial portrait and arrangement details highlighted.' },
  { id: 'send-service-request', title: 'Send the service request', text: 'Complete the requested schedule, pickup address, and contact details. Review the form and select Send Service Request. The shop will review it before payment.', screenshotAlt: 'Schedule and contact fields and the Send Service Request button highlighted.' },
  { id: 'open-profile', title: 'Open your profile', text: 'Tap Profile in the bottom navigation.', screenshotAlt: 'LifeCycle app with the Profile tab highlighted.' },
  { id: 'my-service-requests', title: 'Open My Service Requests', text: 'Under Services & Payments in Profile, select My Service Requests.' },
  { id: 'track-service-request', title: 'Track the request and next steps', text: 'Open the request to check the shop’s response and payment status. If it shows Awaiting Payment, select Payment options to see how you can pay.', screenshotAlt: 'My Service Requests with the status filters, Awaiting Payment badge, and Payment options highlighted.' },
]

export const customerGuideFaqs = [
  { id: 'find-a-shop', title: 'How do I find a funeral shop?', text: 'Open Shops in the app or Funeral shops on the web. Select a shop to see its listings and published contact details.' },
  { id: 'send-a-request', title: 'What happens after I send a request?', text: 'The shop reviews the arrangement first. Open My Service Requests from your Profile to see its response and any actions you need to take.' },
  { id: 'pay', title: 'When can I pay for a request?', text: 'When an accepted request shows Awaiting Payment, open the request to see the available payment options and follow their instructions.' },
  { id: 'track-request', title: 'Where can I see my request status?', text: 'Go to Profile and select My Service Requests. Open the request to check its status, payment details, and any next steps.' },
  { id: 'contact-support', title: 'How do I contact support?', text: 'Open the support form from Profile and send a subject and message. Include your service request reference if it helps explain the issue.' },
]
