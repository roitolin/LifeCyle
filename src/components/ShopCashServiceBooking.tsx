import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { getCashServiceBooking, recordCashServiceReceipt, type CashServiceBooking } from '@/services/cashServiceBooking';
import { formatPhilippinePeso } from '@/utils/funeralCatalog';

export default function ShopCashServiceBooking({ requestId, status, onRecorded }: {
  requestId: string;
  status: 'reserved' | 'collected';
  onRecorded: () => Promise<void>;
}) {
  const [booking, setBooking] = useState<CashServiceBooking | null>(null);
  const [receipt, setReceipt] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    void getCashServiceBooking(requestId).then(value => {
      if (active) setBooking(value);
    }).catch(() => {});
    return () => { active = false; };
  }, [requestId, status]);

  if (!booking?.status) return null;

  return (
    <View style={styles.card}>
      <Text style={styles.heading}>Cash at the shop</Text>
      {booking.status === 'collected' ? (
        <Text>Received {formatPhilippinePeso(Number(booking.amount))}. Receipt {booking.receiptNumber}.</Text>
      ) : (
        <>
          <Text>Booking confirmed. Record the receipt after collecting {formatPhilippinePeso(Number(booking.amount))} in cash.</Text>
          <TextInput
            accessibilityLabel="Receipt number"
            placeholder="Receipt number"
            value={receipt}
            onChangeText={setReceipt}
            maxLength={100}
            style={styles.input}
          />
          <Pressable
            accessibilityRole="button"
            style={[styles.button, (saving || !receipt.trim()) && styles.disabled]}
            disabled={saving || !receipt.trim()}
            onPress={async () => {
              setSaving(true);
              setError('');
              try {
                await recordCashServiceReceipt(requestId, receipt);
                setBooking({ ...booking, status: 'collected', receiptNumber: receipt.trim().toUpperCase() });
                await onRecorded();
              } catch (failure) {
                setError((failure as { message?: string }).message || 'Unable to record the cash receipt.');
              } finally {
                setSaving(false);
              }
            }}
          >
            <Text style={styles.buttonText}>{saving ? 'Recording…' : 'Record cash received'}</Text>
          </Pressable>
          {!!error && <Text accessibilityRole="alert">{error}</Text>}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8, borderWidth: 1, borderColor: '#dce7e2', borderRadius: 12, padding: 12 },
  heading: { fontWeight: '700', color: '#254839' },
  input: { borderWidth: 1, borderColor: '#c5d1cb', borderRadius: 8, padding: 10, color: '#21332b' },
  button: { backgroundColor: '#2f6b55', borderRadius: 8, padding: 10, alignItems: 'center' },
  disabled: { opacity: 0.5 },
  buttonText: { color: 'white', fontWeight: '700' },
});
