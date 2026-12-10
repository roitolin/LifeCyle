import { supabase } from '@/services/supabaseClient';
import { parseServiceVat } from '../../shared/serviceRequestVat';

export type ShopRequestViewState = {
  status: string;
  shop_first_viewed_at?: string | null;
};

export function isNewShopRequest(request: ShopRequestViewState) {
  return request.status === 'pending_shop_acceptance' && request.shop_first_viewed_at === null;
}

export async function markShopRequestViewed(requestId: string, shopId: string) {
  const { error } = await supabase
    .from('funeral_service_requests')
    .update({ shop_first_viewed_at: new Date().toISOString() })
    .eq('id', requestId)
    .eq('shopId', shopId)
    .eq('status', 'pending_shop_acceptance')
    .is('shop_first_viewed_at', null);
  if (error) throw error;
}

export type AcceptedServiceRequestPayment = {
  id: string;
  status: 'awaiting_payment';
  paymentAmount: number | string;
  acceptedAt?: string | null;
  shopRespondedAt?: string | null;
  [key: string]: unknown;
};

export async function acceptFuneralServiceRequest(
  requestId: string,
  customPrice?: number,
  vatInput = '',
): Promise<AcceptedServiceRequestPayment> {
  const vatAmount = parseServiceVat(vatInput);
  const { error: acceptanceError } = await supabase.rpc('accept_funeral_service_request', {
    p_request_id: requestId,
    ...(customPrice == null ? {} : { p_custom_price: customPrice }),
    ...(vatAmount == null ? {} : { p_vat_amount: vatAmount }),
  });
  if (acceptanceError) throw acceptanceError;

  const { data, error: readError } = await supabase
    .from('funeral_service_requests')
    .select('*')
    .eq('id', requestId)
    .single();
  if (readError) throw readError;

  return data as AcceptedServiceRequestPayment;
}

export async function completeFuneralServiceRequest(requestId: string, requesterId: string) {
  const completedAt = new Date().toISOString();
  const { data, error } = await supabase
    .from('funeral_service_requests')
    .update({ status: 'completed', completedAt, updatedAt: completedAt })
    .eq('id', requestId)
    .eq('requesterId', requesterId)
    .eq('status', 'awaiting_customer_confirmation')
    .select('id,shopId,shopName,productId,productName,requestType,completedAt')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('This request is no longer awaiting confirmation.');

  if (data.shopId) {
    void supabase.from('notifications').insert({
      userId: data.shopId,
      type: 'funeral_request_completed',
      title: 'Request Confirmed Done',
      body: `The family confirmed the request for "${data.productName || 'a service request'}" as done.`,
      data: { requestId, requesterId },
      read: false,
    }).then(({ error: notificationError }) => {
      if (notificationError) console.warn('Failed to send completion notification:', notificationError);
    }, error => console.warn('Failed to send completion notification:', error));
  }
  return data;
}

type ReviewRequest = {
  productId?: string | null;
  requestType?: string | null;
  shopId?: string | null;
  shopName?: string | null;
};

export function hasCatalogReviewTarget(request: ReviewRequest): request is ReviewRequest & { productId: string; shopId: string } {
  return Boolean(request.shopId && request.productId && request.productId !== 'custom_casket_design' && request.requestType !== 'custom_casket');
}

export async function getServiceProductForReview(request: ReviewRequest) {
  if (!hasCatalogReviewTarget(request)) return null;
  try {
    const { data, error } = await supabase.from('funeral_products')
      .select('id,shopId,name,price,description,imageUrl')
      .eq('id', request.productId)
      .eq('shopId', request.shopId)
      .maybeSingle();
    if (error || !data) return null;
    return {
      ...data,
      name: data.name || 'Funeral product',
      price: String(data.price ?? 0),
      description: data.description ?? '',
      shopName: request.shopName ?? undefined,
    };
  } catch {
    return null;
  }
}
