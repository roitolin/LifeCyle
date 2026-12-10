import { useEffect, useState } from 'react';
import { formatServiceVat, SERVICE_VAT_LABEL, type ServiceVatAmount } from '../../shared/serviceRequestVat';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  getCashServiceBooking,
  reserveCashServiceBooking,
  type CashServiceBooking,
} from '@/services/cashServiceBooking';
import { startServiceOnlineCheckout, type ServicePaymentOption } from '@/services/serviceXendit';
import type { CheckoutStatus } from '@/hooks/useServiceCheckoutStatus';
import { openAppCheckout } from '@/services/appCheckoutBrowser';

const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });

type Props = {
  requestId: string;
  shopName?: string | null;
  productName?: string | null;
  productImageUrl?: string | null;
  variationName?: string | null;
  packageItems?: string[] | null;
  cashStatus?: 'reserved' | 'collected' | null;
  total: number;
  serviceVatAmount?: ServiceVatAmount;
  downpayment?: number;
  savedPaymentAmount?: number;
  paymentNotice?: string | null;
  onPaymentChanged: () => Promise<unknown>;
  onCheckoutOpened: () => void;
  checkoutStatus: CheckoutStatus;
  onCheckPayment: () => void;
};

export default function RequestPaymentActions({
  requestId, shopName, productName, productImageUrl, variationName, packageItems, cashStatus,
  total, serviceVatAmount, downpayment = 0, savedPaymentAmount = 0, paymentNotice, onPaymentChanged,
  onCheckoutOpened, checkoutStatus, onCheckPayment,
}: Props) {
  const [cash, setCash] = useState<CashServiceBooking | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [method, setMethod] = useState<'cash' | 'online' | null>(null);
  const [selectedAmount, setSelectedAmount] = useState<ServicePaymentOption | null>(null);
  const reserved = cashStatus === 'reserved' || cash?.status === 'reserved';
  const hasDownpayment = downpayment > 0 && downpayment <= total;
  const paymentOption = hasDownpayment ? selectedAmount : 'full';
  const cashAmount = paymentOption === 'downpayment' ? cash?.downpaymentAmount : cash?.amount;
  const canPayCash = cashAmount != null && (paymentOption === 'downpayment' ? cash?.downpaymentAvailable : cash?.available);
  const selectedPrice = paymentOption === 'downpayment' ? downpayment : total;
  const amountDue = reserved ? (cash?.amount ?? (savedPaymentAmount || total))
    : method === 'cash' ? (cashAmount ?? selectedPrice) : selectedPrice;
  const isDownpayment = reserved ? cash?.paymentOption === 'downpayment' : paymentOption === 'downpayment';
  const isCashPayment = reserved || method === 'cash';
  const remainingBalance = isDownpayment ? Math.max(0, total - amountDue) : 0;
  const servicePrice = isCashPayment && !isDownpayment ? amountDue : total;
  const inclusions = [...new Set((Array.isArray(packageItems) ? packageItems : [])
    .filter(item => typeof item === 'string').map(item => item.trim()).filter(Boolean))];
  const checking = checkoutStatus === 'checking';
  const pending = checkoutStatus === 'pending';
  const paymentLocked = busy || checking || pending;
  const disabled = paymentLocked || !method || !paymentOption || (method === 'cash' && !canPayCash);

  useEffect(() => {
    let active = true;
    void getCashServiceBooking(requestId).then(booking => {
      if (active) setCash(booking);
    }).catch(() => {
      if (active) setCash({ available: false });
    });
    return () => { active = false; };
  }, [requestId, cashStatus]);

  const confirmPayment = async () => {
    if (paymentLocked || !method || !paymentOption || (method === 'cash' && (!canPayCash || cashAmount == null))) return;
    setBusy(true);
    setError('');
    try {
      if (method === 'online') {
        const result = await startServiceOnlineCheckout(requestId, paymentOption);
        if (result.paid || result.status === 'payment_verified') {
          await onPaymentChanged();
        } else if (result.checkoutUrl) {
          onCheckoutOpened();
          await openAppCheckout(result.checkoutUrl);
        }
        return;
      }
      if (cashAmount == null) return;
      await reserveCashServiceBooking(requestId, cashAmount, paymentOption);
      setCash({ amount: cashAmount, available: false, status: 'reserved', paymentOption });
      await onPaymentChanged();
    } catch (failure) {
      setError((failure as { message?: string }).message || 'Could not continue. Try again.');
      if (method === 'cash') {
        const latest = await getCashServiceBooking(requestId).catch(() => null);
        if (latest) {
          setCash(latest);
          const stillAvailable = paymentOption === 'downpayment' ? latest.downpaymentAvailable : latest.available;
          if (!stillAvailable && latest.status !== 'reserved') setMethod(null);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.screen} edges={reserved ? ['left', 'right', 'bottom'] : ['left', 'right']}>
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.cardTitle}>Order summary</Text>
          <View style={styles.cardBody}>
            <View style={styles.product}>
              {productImageUrl ? <Image source={{ uri: productImageUrl }} style={styles.productImage} /> : null}
              <View style={styles.optionCopy}>
                <Text style={styles.optionLabel}>{productName || 'Funeral service'}</Text>
                {variationName && variationName !== productName ? <Text style={styles.message}>{variationName}</Text> : null}
              </View>
            </View>
            {inclusions.length > 0 && (
              <View style={styles.divided}>
                <Text accessibilityRole="header" style={styles.sectionLabel}>Package inclusions</Text>
                {inclusions.map(item => <Text key={item} style={styles.message}>• {item}</Text>)}
              </View>
            )}
            <View style={styles.divided}>
              <PaymentRow label="Service price" value={peso.format(servicePrice)} />
              <PaymentRow label={SERVICE_VAT_LABEL} value={formatServiceVat(serviceVatAmount)} />
              {remainingBalance > 0 && <PaymentRow label="Remaining balance" value={peso.format(remainingBalance)} />}
            </View>
            <View style={styles.divided}>
              <PaymentRow strong label={isCashPayment ? 'Cash due' : isDownpayment ? 'Down payment due' : 'Total to pay'} value={peso.format(amountDue)} />
            </View>
          </View>
        </View>
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.cardTitle}>Booking</Text>
          <View style={styles.cardBody}>
            <PaymentRow label="Request" value={`#${requestId.slice(0, 8).toUpperCase()}`} />
            {shopName ? <PaymentRow label="Funeral shop" value={shopName} /> : null}
          </View>
        </View>
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.cardTitle}>Payment details</Text>
          <View style={styles.cardBody}>
            {(checking || pending || checkoutStatus === 'active') && (
              <View accessibilityLiveRegion="polite">
                <Text style={styles.sectionLabel}>{checking ? 'Checking online payment…' : 'Online checkout started'}</Text>
                <Text style={styles.message}>If you already paid, wait for confirmation or check the payment status again.</Text>
                {!checking && (
                  <Pressable accessibilityRole="button" style={styles.checkStatus} onPress={onCheckPayment}>
                    <Text style={styles.optionLabel}>Check payment status</Text>
                  </Pressable>
                )}
              </View>
            )}
            {!reserved && !!paymentNotice && <Text style={styles.error}>{paymentNotice}</Text>}
            {reserved ? (
              <View accessibilityLiveRegion="polite">
                <Text style={styles.sectionLabel}>Cash booking confirmed</Text>
                <Text style={styles.message}>Pay in cash at {shopName || 'the funeral shop'}.</Text>
              </View>
            ) : hasDownpayment && (
              <View>
                <Text accessibilityRole="header" style={styles.sectionLabel}>Payment amount</Text>
                {(['full', 'downpayment'] as const).map(option => (
                  <Pressable key={option} accessibilityRole="radio" accessibilityState={{ checked: paymentOption === option, disabled: paymentLocked }}
                    style={[styles.option, option === 'downpayment' && styles.lastOption]}
                    disabled={paymentLocked} onPress={() => {
                      setSelectedAmount(option);
                      setMethod(null);
                      setError('');
                    }}>
                    <Ionicons name={paymentOption === option ? 'radio-button-on' : 'radio-button-off'} size={18} color="#2f6b55" />
                    <View style={styles.optionCopy}>
                      <Text style={styles.optionLabel}>{option === 'full' ? 'Full payment' : 'Down payment'}</Text>
                      {option === 'downpayment' && <Text style={styles.message}>{peso.format(total - downpayment)} remaining</Text>}
                    </View>
                    <Text style={styles.optionLabel}>{peso.format(option === 'full' ? total : downpayment)}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            {!reserved && paymentOption && (
              <View>
                <Text accessibilityRole="header" style={styles.sectionLabel}>Payment method</Text>
                <Pressable accessibilityRole="radio" accessibilityState={{ checked: method === 'cash', disabled: paymentLocked || !canPayCash }}
                  style={styles.option} disabled={paymentLocked || !canPayCash} onPress={() => setMethod('cash')}>
                  <Ionicons name={method === 'cash' ? 'radio-button-on' : 'radio-button-off'} size={18} color={canPayCash ? '#2f6b55' : '#73857b'} />
                  <Text style={[styles.optionLabel, styles.optionCopy]}>Cash</Text>
                  {!canPayCash && <Text style={styles.message}>{cash ? 'Unavailable' : 'Checking…'}</Text>}
                </Pressable>
                <Pressable accessibilityRole="radio" accessibilityState={{ checked: method === 'online', disabled: paymentLocked }}
                  style={[styles.option, styles.lastOption]} disabled={paymentLocked} onPress={() => setMethod('online')}>
                  <Ionicons name={method === 'online' ? 'radio-button-on' : 'radio-button-off'} size={18} color="#2f6b55" />
                  <Text style={[styles.optionLabel, styles.optionCopy]}>Online payment</Text>
                </Pressable>
              </View>
            )}
            {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          </View>
        </View>
      </ScrollView>
      {!reserved && (
        <SafeAreaView edges={['bottom']} style={styles.footer}>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled, busy }}
            style={[styles.button, disabled && styles.disabled]} disabled={disabled} onPress={() => void confirmPayment()}>
            <Text style={styles.primaryText}>{checking ? 'Checking payment…' : pending ? 'Confirmation pending' : busy ? 'Please wait…' : method === 'cash' ? 'Confirm booking' : method === 'online' ? (checkoutStatus === 'active' ? 'Resume payment' : 'Pay') : 'Continue'}</Text>
          </Pressable>
        </SafeAreaView>
      )}
    </SafeAreaView>
  );
}

function PaymentRow({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={strong ? styles.optionLabel : styles.message}>{label}</Text>
      <Text style={[styles.rowValue, strong && styles.due]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: 16, gap: 16 },
  card: { backgroundColor: '#fff', borderColor: '#d8e0dc', borderWidth: 1, borderRadius: 4 },
  cardTitle: { padding: 12, borderBottomWidth: 1, borderBottomColor: '#e8edeb', color: '#22312d', fontSize: 15, fontWeight: '700' },
  cardBody: { padding: 12, gap: 8 },
  product: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  productImage: { width: 52, height: 52, borderRadius: 4 },
  divided: { borderTopWidth: 1, borderTopColor: '#e8edeb', paddingTop: 8, gap: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  rowValue: { flexShrink: 1, color: '#22312d', textAlign: 'right', fontSize: 13 },
  due: { fontSize: 20, fontWeight: '700' },
  sectionLabel: { color: '#254839', fontSize: 15, fontWeight: '600' },
  message: { color: '#526b61', fontSize: 13 },
  checkStatus: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  footer: { backgroundColor: '#fff', borderTopColor: '#d8e0dc', borderTopWidth: 1, paddingVertical: 8, paddingHorizontal: 16 },
  button: { width: '100%', maxWidth: 528, alignSelf: 'center', alignItems: 'center', borderRadius: 4, minHeight: 48, justifyContent: 'center', padding: 8, backgroundColor: '#22312d' },
  primaryText: { color: '#fff', fontWeight: '700', textAlign: 'center' },
  option: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#e3e9e6' },
  lastOption: { borderBottomWidth: 0 },
  optionCopy: { flex: 1 },
  optionLabel: { color: '#254839', fontWeight: '600' },
  disabled: { opacity: 0.5 },
  error: { color: '#92372e' },
});
