import { useParams } from 'react-router-dom'
import MyServiceRequestsPage from './MyServiceRequestsPage'

export default function UserServiceRequestPage({ showPayment = false }: { showPayment?: boolean }) {
  const { requestId } = useParams<{ requestId: string }>()

  return <MyServiceRequestsPage detailRequestId={requestId || ''} showPayment={showPayment} />
}
