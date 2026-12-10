import { useCallback, useEffect, useRef, useState } from 'react';
import { useRoute, type RouteProp } from '@react-navigation/native';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import RequestPaymentActions from '@/components/RequestPaymentActions';
import { useAuth } from '@/context/AuthContext';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { useServiceCheckoutStatus } from '@/hooks/useServiceCheckoutStatus';
import { supabase } from '@/services/supabaseClient';
import type { BalanceRequest } from '@/services/remainingBalancePayments';

type PaymentRoute = RouteProp<{ ServiceRequestPayment: { requestId: string } }, 'ServiceRequestPayment'>;
type PaymentRequest = BalanceRequest & {
  packageItems?: string[] | null;
  cashBookingStatus?: 'reserved' | 'collected' | null;
  paymentRejectionReason?: string | null;
  paymentProvider?: string | null;
  providerCheckoutId?: string | null;
};

export default function FuneralServiceRequestPaymentScreen() {
  const requestId = useRoute<PaymentRoute>().params?.requestId;
  const { user } = useAuth();
  const requesterId = user?.id;
  const [request, setRequest] = useState<PaymentRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [checkoutAttempt, setCheckoutAttempt] = useState(0);
  const latestRead = useRef(0);

  const refreshRequest = useCallback(async () => {
    if (!requestId || !requesterId) return null;
    const read = ++latestRead.current;
    try {
      const { data, error } = await supabase.from('funeral_service_requests')
        .select('*').eq('id', requestId).eq('requesterId', requesterId).maybeSingle();
      if (error) throw error;
      const latest = data as PaymentRequest | null;
      if (read === latestRead.current) {
        setRequest(latest);
        setLoadError(false);
      }
      return latest;
    } catch {
      if (read === latestRead.current) setLoadError(true);
      return null;
    } finally {
      if (read === latestRead.current) setLoading(false);
    }
  }, [requestId, requesterId]);

  useEffect(() => {
    void refreshRequest();
    return () => {
      latestRead.current += 1;
    };
  }, [refreshRequest]);

  useRealtimeRefresh([{ table: 'funeral_service_requests', filter: `id=eq.${requestId}` }],
    refreshRequest, Boolean(requestId && requesterId));

  const ownedRequest = request && request.id === requestId && request.requesterId === requesterId ? request : null;
  const total = Number(ownedRequest?.productFullPrice) || Number(ownedRequest?.productPrice) || Number(ownedRequest?.paymentAmount) || 0;
  const recordedPaid = Boolean(ownedRequest?.paymentVerifiedAt) || ['paid_waiting_for_split', 'payment_verified', 'awaiting_customer_confirmation', 'completed'].includes(ownedRequest?.status ?? '');
  const hasCheckout = ownedRequest?.status === 'awaiting_payment' && ownedRequest.cashBookingStatus !== 'reserved'
    && (Boolean(ownedRequest.providerCheckoutId) || checkoutAttempt > 0);
  const { status: checkoutStatus, checkAgain } = useServiceCheckoutStatus(requestId, Boolean(requesterId && hasCheckout), refreshRequest, checkoutAttempt);
  const paid = recordedPaid || checkoutStatus === 'confirmed';

  if (ownedRequest?.status === 'awaiting_payment' && !paid && total > 0) {
    return (
      <RequestPaymentActions
        key={ownedRequest.id}
        requestId={ownedRequest.id}
        shopName={ownedRequest.shopName}
        productName={ownedRequest.productName}
        productImageUrl={ownedRequest.productImageUrl}
        variationName={ownedRequest.variationName}
        packageItems={ownedRequest.packageItems}
        cashStatus={ownedRequest.cashBookingStatus}
        total={total}
        serviceVatAmount={ownedRequest.serviceVatAmount}
        downpayment={Number(ownedRequest.downpaymentPercentageSnapshot) > 0 ? Number(ownedRequest.downpaymentAmountSnapshot) : 0}
        savedPaymentAmount={Number(ownedRequest.paymentAmount) || 0}
        paymentNotice={ownedRequest.paymentRejectionReason}
        onPaymentChanged={refreshRequest}
        onCheckoutOpened={() => setCheckoutAttempt(count => count + 1)}
        checkoutStatus={checkoutStatus}
        onCheckPayment={checkAgain}
      />
    );
  }

  return (
    <View style={styles.state}>
      {loading && requestId && requesterId ? <ActivityIndicator accessibilityLabel="Loading payment" color="#22312d" /> : (
        <>
          <Text accessibilityRole="header" style={styles.title}>
            {paid ? 'Payment received' : loadError ? 'Unable to load payment' : ownedRequest?.status === 'payment_submitted' ? 'Payment under review' : 'Payment unavailable'}
          </Text>
          {paid && <Text style={styles.message}>{ownedRequest?.paymentOption === 'downpayment' ? 'Down payment confirmed.' : 'Full payment confirmed.'}</Text>}
          {loadError && !paid && (
            <Pressable accessibilityRole="button" style={styles.retry} onPress={() => void refreshRequest()}>
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  state: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16 },
  title: { color: '#22312d', fontSize: 20, fontWeight: '700', textAlign: 'center' },
  message: { color: '#526b61', fontSize: 15, textAlign: 'center' },
  retry: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 },
  retryText: { color: '#2f6b55', fontSize: 15, fontWeight: '700' },
});
