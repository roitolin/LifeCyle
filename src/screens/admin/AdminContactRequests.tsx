import { useCallback, useState } from 'react';
import { ActivityIndicator, AppState, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '@/services/supabaseClient';
import { ensureConversationForUsers } from '@/utils/chatHelpers';

type ContactRequest = { id: string; userId: string; email: string | null; subject: string; message: string; createdAt: string };
const PAGE_SIZE = 25;

export default function AdminContactRequests({ adminId, onOpenChat }: {
  adminId: string;
  onOpenChat: (conversationId: string, otherUserId: string) => void;
}) {
  const [rows, setRows] = useState<ContactRequest[]>([]);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selected, setSelected] = useState<ContactRequest | null>(null);
  const [draft, setDraft] = useState('');
  const [pendingAction, setPendingAction] = useState<'reply' | 'open' | null>(null);
  const [feedback, setFeedback] = useState('');
  const [conversationId, setConversationId] = useState('');
  const busy = pendingAction !== null;

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const start = page * PAGE_SIZE;
      const query = supabase.from('support_messages').select('id, userId, email, subject, message, createdAt')
        .order('createdAt', { ascending: false }).order('id', { ascending: false }).range(start, start + PAGE_SIZE);
      const { data, error } = await (signal ? query.abortSignal(signal) : query);
      if (error) throw error;
      if (signal?.aborted) return;
      setRows(data ?? []);
      setLoadError('');
    } catch {
      if (!signal?.aborted) setLoadError('Unable to load contact requests. Pull down to try again.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [page]);

  useFocusEffect(useCallback(() => {
    if (selected) return;
    const controller = new AbortController();
    void load(controller.signal);
    const timer = page === 0 ? setInterval(() => {
      if (AppState.currentState === 'active') void load(controller.signal);
    }, 15000) : undefined;
    return () => { controller.abort(); clearInterval(timer); };
  }, [load, page, selected]));

  const send = async () => {
    const text = draft.trim();
    if (!selected || !text || busy || !adminId || selected.userId === adminId) return;
    setPendingAction('reply');
    setFeedback('');
    try {
      const id = await ensureConversationForUsers(null, adminId, selected.userId);
      const { data: conversation, error: lookupError } = await supabase.from('conversations').select('hiddenFor').eq('id', id).single();
      if (lookupError) throw lookupError;
      const { data, error } = await supabase.from('messages')
        .insert({ conversationId: id, senderId: adminId, text, readBy: [adminId], sentAsShop: false })
        .select('id,timestamp').single();
      if (error) throw error;
      setDraft('');
      setConversationId(id);
      const hiddenFor = (conversation.hiddenFor ?? []).filter((userId: string) => userId !== adminId && userId !== selected.userId);
      const { error: previewError } = await supabase.from('conversations').update({
        updatedAt: data.timestamp,
        hiddenFor,
        lastMessage: { id: data.id, text, timestamp: data.timestamp, senderId: adminId, readBy: [adminId] },
      }).eq('id', id).lte('updatedAt', data.timestamp);
      setFeedback(previewError ? 'Reply sent. The conversation preview could not refresh.' : 'Reply sent to the sender’s Messages.');
    } catch {
      setFeedback('Unable to send the reply. Try again.');
    } finally {
      setPendingAction(null);
    }
  };

  const openConversation = async () => {
    if (!selected || !adminId || selected.userId === adminId || busy) return;
    setPendingAction('open');
    setFeedback('');
    try {
      const id = conversationId || await ensureConversationForUsers(null, adminId, selected.userId);
      setConversationId(id);
      onOpenChat(id, selected.userId);
    } catch {
      setFeedback('Unable to open the conversation. Try again.');
    } finally {
      setPendingAction(null);
    }
  };

  if (selected) return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Pressable accessibilityRole="button" style={styles.textButton} disabled={busy} onPress={() => setSelected(null)}>
        <Text style={styles.link}>‹ Back to requests</Text>
      </Pressable>
      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.title}>{selected.subject}</Text>
        <Text style={styles.body}>{selected.email || 'LifeCycle account'}</Text>
        <Text style={styles.body}>{selected.message}</Text>
      </View>
      <TextInput accessibilityLabel="Reply" placeholder="Write a reply…" style={styles.input}
        multiline maxLength={1500} value={draft} onChangeText={setDraft} editable={!busy} />
      <Pressable accessibilityRole="button" style={[styles.send, (!draft.trim() || busy) && styles.disabled]}
        disabled={!draft.trim() || busy} onPress={() => void send()}>
        <Text style={styles.sendText}>{pendingAction === 'reply' ? 'Sending…' : 'Send reply'}</Text>
      </Pressable>
      {feedback ? <Text accessibilityLiveRegion="polite" style={styles.body}>{feedback}</Text> : null}
      {selected.userId !== adminId && <Pressable accessibilityRole="button" style={styles.textButton} disabled={busy}
        onPress={() => void openConversation()}><Text style={styles.link}>{pendingAction === 'open' ? 'Opening…' : 'Open conversation'}</Text></Pressable>}
    </ScrollView>
  );

  return (
    <FlatList
      contentContainerStyle={styles.content} data={rows.slice(0, PAGE_SIZE)} keyExtractor={item => item.id}
      refreshing={loading} onRefresh={() => { setLoading(true); void load(); }}
      ListEmptyComponent={loading ? <ActivityIndicator /> : <Text style={styles.body}>{loadError || 'No contact requests yet.'}</Text>}
      ListHeaderComponent={rows.length > 0 && loadError ? <Text style={styles.body}>{loadError}</Text> : undefined}
      renderItem={({ item }) => (
        <Pressable accessibilityRole="button" onPress={() => { setSelected(item); setDraft(''); setFeedback(''); setConversationId(''); }} style={styles.card}>
          <Text style={styles.title}>{item.subject}</Text>
          <Text style={styles.body}>{item.email || 'LifeCycle account'} · {new Date(item.createdAt).toLocaleDateString()}</Text>
          <Text numberOfLines={2} style={styles.body}>{item.message}</Text>
        </Pressable>
      )}
      ListFooterComponent={(page > 0 || rows.length > PAGE_SIZE) ? (
        <View style={styles.paging}>
          {page > 0 && <Pressable accessibilityRole="button" style={styles.textButton} onPress={() => { setRows([]); setLoading(true); setPage(page - 1); }}>
            <Text style={styles.link}>Newer requests</Text>
          </Pressable>}
          {rows.length > PAGE_SIZE && <Pressable accessibilityRole="button" style={styles.textButton} onPress={() => { setRows([]); setLoading(true); setPage(page + 1); }}>
            <Text style={styles.link}>Older requests</Text>
          </Pressable>}
        </View>
      ) : undefined}
    />
  );
}

const styles = StyleSheet.create({
  content: { gap: 10, paddingVertical: 10, paddingBottom: 22 },
  card: { gap: 6, padding: 14, borderRadius: 14, backgroundColor: '#fff', borderWidth: 1, borderColor: '#dbe4dd' },
  title: { color: '#22312d', fontSize: 16, fontWeight: '800' },
  body: { color: '#51625b', lineHeight: 20 },
  input: { minHeight: 82, padding: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: '#b7c9bd', borderRadius: 12, color: '#22312d', textAlignVertical: 'top' },
  send: { minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#2d5f4b' },
  sendText: { color: '#fff', fontWeight: '700' },
  disabled: { opacity: 0.5 },
  textButton: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { color: '#2d5f4b', fontWeight: '700' },
  paging: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
});
