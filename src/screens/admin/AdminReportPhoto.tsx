import { useEffect, useState } from 'react';
import { Image, Modal, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Text } from 'react-native-paper';
import { supabase } from '@/services/supabaseClient';
import { openReportEvidence } from '../../../shared/reportEvidence';

export default function AdminReportPhoto({ evidencePath, evidenceURL }: { evidencePath?: string | null; evidenceURL?: string | null }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void openReportEvidence(supabase, evidencePath, evidenceURL).then(
      value => { if (active) setUrl(value); },
      () => { if (active) setError(true); },
    );
    return () => { active = false; };
  }, [evidencePath, evidenceURL, open]);

  const close = () => { setOpen(false); setUrl(''); setError(false); };

  return (
    <>
      <Button mode="outlined" compact onPress={() => setOpen(true)}>View photo evidence</Button>
      {open && (
        <Modal visible animationType="fade" onRequestClose={close}>
          <SafeAreaView style={styles.screen}>
            <View style={styles.header}>
              <Text variant="titleLarge" accessibilityRole="header">Photo evidence</Text>
              <Button onPress={close}>Close</Button>
            </View>
            {error ? <Text accessibilityRole="alert">The evidence photo couldn’t be loaded. Close and reopen it to try again.</Text>
              : url ? <Image source={{ uri: url }} style={styles.photo} resizeMode="contain" accessibilityLabel="Photo attached to this report" onError={() => setError(true)} />
              : <Text accessibilityLiveRegion="polite">Loading evidence photo…</Text>}
          </SafeAreaView>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff', paddingHorizontal: 16, gap: 12 },
  header: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' },
  photo: { flex: 1, width: '100%', marginBottom: 12, backgroundColor: '#f3f6f4' },
});
