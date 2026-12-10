import { supabase } from '@/lib/supabase'
import { parseServiceVat } from '../../../shared/serviceRequestVat'

export type ShopRequestViewState = {
  status: string
  shop_first_viewed_at?: string | null
}

export function isNewShopRequest(request: ShopRequestViewState) {
  return request.status === 'pending_shop_acceptance' && request.shop_first_viewed_at === null
}

export async function markShopRequestViewed(requestId: string, shopId: string) {
  const { error } = await supabase
    .from('funeral_service_requests')
    .update({ shop_first_viewed_at: new Date().toISOString() })
    .eq('id', requestId)
    .eq('shopId', shopId)
    .eq('status', 'pending_shop_acceptance')
    .is('shop_first_viewed_at', null)
  if (error) throw error
}

export type AcceptedServiceRequestPayment = {
  id: string
  status: 'awaiting_payment'
  paymentAmount: number | string
  acceptedAt?: string | null
  shopRespondedAt?: string | null
  [key: string]: unknown
}

export async function acceptFuneralServiceRequest(
  requestId: string,
  customPrice?: number,
  vatInput = '',
): Promise<AcceptedServiceRequestPayment> {
  const vatAmount = parseServiceVat(vatInput)
  const { error: acceptanceError } = await supabase.rpc('accept_funeral_service_request', {
    p_request_id: requestId,
    ...(customPrice == null ? {} : { p_custom_price: customPrice }),
    ...(vatAmount == null ? {} : { p_vat_amount: vatAmount }),
  })
  if (acceptanceError) throw acceptanceError

  const { data, error: readError } = await supabase
    .from('funeral_service_requests')
    .select('*')
    .eq('id', requestId)
    .single()
  if (readError) throw readError

  return data as AcceptedServiceRequestPayment
}
