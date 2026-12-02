import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { supabase } from '@/services/supabaseClient';
import { describeShopDeletionBlockers, type ShopDeletionResult } from '../../shared/shopDeletion';

export default function ShopDeletionCard({ onDeleted }: { onDeleted: () => void }) {
  const [visible, setVisible] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [blockers, setBlockers] = useState<string[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const checkShop = async (confirm = false) => {
    setBusy(true);
    setError('');
    setBlockers(null);
    try {
      const { data, error: requestError } = await supabase.rpc('shop_deletion', {
        p_confirmation: confirm ? 'DELETE' : null,
      });
      if (requestError) throw requestError;
      const result = data as ShopDeletionResult | null;
      if (result?.deleted) {
        setVisible(false);
        onDeleted();
        return;
      }
      if (!result?.blockers) throw new Error('The shop status could not be checked.');
      const outstanding = describeShopDeletionBlockers(result.blockers);
      if (outstanding.length) setConfirmation('');
      setBlockers(outstanding);
    } catch {
      setError('The shop status could not be checked. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Delete Shop</Text>
      <Text style={styles.copy}>Permanently remove your storefront and listings. LifeCycle keeps your personal account and transaction history.</Text>
      <TouchableOpacity accessibilityRole="button" style={styles.dangerButton} onPress={() => {
        setConfirmation('');
        setVisible(true);
        void checkShop();
      }}>
        <Text style={styles.dangerText}>Delete Shop</Text>
      </TouchableOpacity>
      <Modal visible={visible} transparent animationType="fade" onRequestClose={() => { if (!busy) setVisible(false); }}>
        <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView style={styles.dialog} contentContainerStyle={styles.dialogContent} keyboardShouldPersistTaps="handled" accessibilityViewIsModal>
            <Text accessibilityRole="header" style={styles.title}>Delete Shop</Text>
            {busy && <View style={styles.loading}>
              <ActivityIndicator color="#41514d" />
              <Text style={styles.copy}>Checking your shop for outstanding activity…</Text>
            </View>}
            {!!error && <Text accessibilityRole="alert" style={styles.dangerText}>{error}</Text>}
            {!!blockers?.length && (
              <>
                <Text style={styles.copy}>Complete these steps before you can delete your shop.</Text>
                {blockers.map(blocker => <Text key={blocker} style={styles.copy}>• {blocker}</Text>)}
              </>
            )}
            {blockers?.length === 0 && (
              <>
                <Text style={styles.copy}>Type DELETE to permanently delete your storefront and listings.</Text>
                <TextInput
                  style={styles.input}
                  accessibilityLabel="Type DELETE to confirm"
                  value={confirmation}
                  onChangeText={setConfirmation}
                  autoCapitalize="characters"
                  autoCorrect={false}
                />
              </>
            )}
            <View style={styles.actions}>
              <TouchableOpacity accessibilityRole="button" style={styles.button} disabled={busy} onPress={() => setVisible(false)}>
                <Text style={styles.buttonText}>Cancel</Text>
              </TouchableOpacity>
              {(!!error || !!blockers?.length) && (
                <TouchableOpacity accessibilityRole="button" style={styles.button} onPress={() => void checkShop()}>
                  <Text style={styles.buttonText}>Check again</Text>
                </TouchableOpacity>
              )}
              {blockers?.length === 0 && (
                <TouchableOpacity
                  accessibilityRole="button"
                  style={[styles.dangerButton, confirmation !== 'DELETE' && styles.disabled]}
                  disabled={confirmation !== 'DELETE'}
                  onPress={() => void checkShop(true)}
                >
                  <Text style={styles.dangerText}>Delete Shop</Text>
                </TouchableOpacity>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, gap: 10, backgroundColor: '#fff', borderWidth: 1, borderColor: '#d6dfda', borderRadius: 14 },
  title: { fontSize: 18, fontWeight: '800', color: '#22312d' },
  copy: { fontSize: 15, lineHeight: 21, color: '#41514d' },
  dangerButton: { alignSelf: 'flex-start', borderWidth: 1, borderColor: '#dea6aa', borderRadius: 10, padding: 12, minHeight: 44 },
  dangerText: { color: '#a52a33', fontWeight: '700', fontSize: 15 },
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 18, backgroundColor: 'rgba(24,35,31,.52)' },
  dialog: { flexGrow: 0, width: '100%', maxWidth: 480, maxHeight: '88%', borderRadius: 18, backgroundColor: '#fff' },
  dialogContent: { padding: 20, gap: 12 },
  loading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  input: { minHeight: 46, borderWidth: 1, borderColor: '#bbc9c2', borderRadius: 10, paddingHorizontal: 12, fontSize: 16, color: '#22312d' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, marginTop: 4 },
  button: { borderWidth: 1, borderColor: '#d6dfda', borderRadius: 10, padding: 12, minHeight: 44 },
  buttonText: { color: '#22312d', fontWeight: '700', fontSize: 15 },
  disabled: { opacity: 0.5 },
});
