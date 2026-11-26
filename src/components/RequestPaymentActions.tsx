import { useEffect, useState } from 'react';
import { AppState, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  getCashServiceBooking,
  reserveCashServiceBooking,
  type CashServiceBooking,
} from '@/services/cashServiceBooking';
import { startServiceOnlineCheckout, syncServiceXenditCheckout, type ServicePaymentOption } from '@/services/serviceXendit';

const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });

type Props = {
  requestId: string;
  shopName?: string | null;
  cashStatus?: 'reserved' | 'collected' | null;
  total: number;
  downpayment?: number;
  savedPaymentAmount?: number;
  onPaymentChanged: () => void | Promise<void>;
};

export default function RequestPaymentActions({
  requestId, shopName, cashStatus, total, downpayment = 0, savedPaymentAmount = 0, onPaymentChanged,
}: Props) {
  const [cash, setCash] = useState<CashServiceBooking | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [method, setMethod] = useState<'cash' | 'online' | null>(null);
  const [selectedAmount, setSelectedAmount] = useState<ServicePaymentOption | null>(null);
  const [waitingForOnline, setWaitingForOnline] = useState(false);
  const reserved = cashStatus === 'reserved' || cash?.status === 'reserved';
  const hasDownpayment = downpayment > 0 && downpayment <= total;
  const paymentOption = hasDownpayment ? selectedAmount : 'full';
  const cashAmount = paymentOption === 'downpayment' ? cash?.downpaymentAmount : cash?.amount;
  const canPayCash = cashAmount != null && (paymentOption === 'downpayment' ? cash?.downpaymentAvailable : cash?.available);
  const selectedPrice = paymentOption === 'downpayment' ? downpayment : total;
  const amountDue = reserved ? (cash?.amount ?? (savedPaymentAmount || total))
    : method === 'cash' ? (cashAmount ?? selectedPrice) : selectedPrice;

  useEffect(() => {
    let active = true;
    void getCashServiceBooking(requestId).then(booking => {
      if (active) setCash(booking);
    }).catch(() => {
      if (active) setCash({ available: false });
    });
    return () => { active = false; };
  }, [requestId, cashStatus]);

  useEffect(() => {
    if (!waitingForOnline) return;
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') return;
      setWaitingForOnline(false);
      void syncServiceXenditCheckout(requestId).catch(() => null).then(onPaymentChanged);
    });
    return () => subscription.remove();
  }, [waitingForOnline, requestId, onPaymentChanged]);

  const confirmPayment = async () => {
    if (busy || !method || !paymentOption || (method === 'cash' && (!canPayCash || cashAmount == null))) return;
    setBusy(true);
    setError('');
    try {
      if (method === 'online') {
        const result = await startServiceOnlineCheckout(requestId, paymentOption);
        if (result.paid || result.status === 'payment_verified') {
          await onPaymentChanged();
        } else if (result.checkoutUrl) {
          setWaitingForOnline(true);
          await Linking.openURL(result.checkoutUrl);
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
      } else {
        setWaitingForOnline(false);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.actions}>
      {reserved ? (
        <View accessibilityLiveRegion="polite">
          <Text style={styles.sectionLabel}>Cash booking confirmed</Text>
          <Text style={styles.message}>Pay in cash at {shopName || 'the funeral shop'}.</Text>
        </View>
      ) : hasDownpayment && (
        <>
          <Text accessibilityRole="header" style={styles.sectionLabel}>Payment amount</Text>
          {(['full', 'downpayment'] as const).map(option => (
            <Pressable key={option} accessibilityRole="radio" accessibilityState={{ checked: paymentOption === option }}
              style={[styles.option, option === 'downpayment' && styles.lastOption]}
              disabled={busy} onPress={() => {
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
        </>
      )}
      {!reserved && paymentOption && (
        <>
          <Text accessibilityRole="header" style={styles.sectionLabel}>Payment method</Text>
          <Pressable accessibilityRole="radio" accessibilityState={{ checked: method === 'cash', disabled: !canPayCash }}
            style={styles.option}
            disabled={busy || !canPayCash} onPress={() => setMethod('cash')}>
            <Ionicons name={method === 'cash' ? 'radio-button-on' : 'radio-button-off'} size={18} color={canPayCash ? '#2f6b55' : '#73857b'} />
            <Text style={[styles.optionLabel, styles.optionCopy]}>Cash</Text>
            {!canPayCash && <Text style={styles.message}>{cash ? 'Unavailable' : 'Checking…'}</Text>}
          </Pressable>
          <Pressable accessibilityRole="radio" accessibilityState={{ checked: method === 'online' }}
            style={[styles.option, styles.lastOption]}
            disabled={busy} onPress={() => setMethod('online')}>
            <Ionicons name={method === 'online' ? 'radio-button-on' : 'radio-button-off'} size={18} color="#2f6b55" />
            <Text style={[styles.optionLabel, styles.optionCopy]}>Online payment</Text>
          </Pressable>
        </>
      )}
      <View style={styles.total}>
        <Text style={styles.message}>{reserved ? 'Cash due' : paymentOption ? 'Amount due' : 'Order total'}</Text>
        <Text style={[styles.message, styles.strong]}>{amountDue > 0 ? peso.format(amountDue) : '—'}</Text>
      </View>
      {reserved && cash?.paymentOption === 'downpayment' && total > amountDue && (
        <Text style={styles.message}>Balance after payment · {peso.format(total - amountDue)}</Text>
      )}
      {!reserved && (
        <Pressable accessibilityRole="button" style={[styles.button, styles.primary, (!method || busy) && styles.disabled]}
          disabled={busy || !method || !paymentOption || (method === 'cash' && !canPayCash)} onPress={() => void confirmPayment()}>
          <Text style={styles.primaryText}>{busy ? 'Please wait…' : method === 'cash' ? 'Confirm booking' : method === 'online' ? 'Continue to Xendit' : 'Continue'}</Text>
        </Pressable>
      )}
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { gap: 4, marginTop: 8 },
  sectionLabel: { color: '#254839', fontWeight: '600' },
  message: { color: '#526b61' },
  strong: { fontWeight: '700' },
  button: { alignItems: 'center', borderRadius: 8, minHeight: 44, justifyContent: 'center', padding: 10 },
  primary: { backgroundColor: '#2f6b55' },
  primaryText: { color: '#fff', fontWeight: '700', textAlign: 'center' },
  option: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#e3e9e6' },
  lastOption: { borderBottomWidth: 0 },
  optionCopy: { flex: 1 },
  optionLabel: { color: '#254839', fontWeight: '600' },
  total: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#e3e9e6', paddingTop: 10, paddingBottom: 4 },
  disabled: { opacity: 0.5 },
  error: { color: '#92372e' },
});
