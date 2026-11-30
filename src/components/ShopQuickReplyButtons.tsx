import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { generateId } from '@/utils/generateId';
import { loadShopReplyButtons, sendShopQuickReply, type ShopReplyButton } from '@/utils/shopQuickReplies';

type Props = {
  shopId: string;
  conversationId: string;
  avatarSource: ImageSourcePropType;
  onAvailabilityChange: (available: boolean) => void;
  onDontShowAgain: () => void;
  onReply: () => void;
};

export default function ShopQuickReplyButtons({ shopId, conversationId, avatarSource, onAvailabilityChange, onDontShowAgain, onReply }: Props) {
  const [buttons, setButtons] = useState<ShopReplyButton[]>([]);
  const [expanded, setExpanded] = useState(true);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState('');
  const pendingRef = useRef(false);
  const activeRef = useRef(false);
  const retry = useRef<{ replyId: string; clickId: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await loadShopReplyButtons(shopId);
      if (activeRef.current) {
        setButtons(next);
        onAvailabilityChange(next.length > 0);
      }
    } catch {
      // Chat can still be used while quick replies are unavailable.
    }
  }, [onAvailabilityChange, shopId]);

  useEffect(() => {
    activeRef.current = true;
    void load();
    return () => {
      activeRef.current = false;
      onAvailabilityChange(false);
    };
  }, [load, onAvailabilityChange]);
  useRealtimeRefresh([{ table: 'shop_chat_quick_replies', filter: `shop_id=eq.${shopId}`, includeDeletes: true }], load);

  const select = async (replyId: string) => {
    if (pendingRef.current) return;
    const clickId = retry.current?.replyId === replyId ? retry.current.clickId : generateId();
    retry.current = { replyId, clickId };
    pendingRef.current = true;
    setPending(replyId);
    setError('');
    try {
      await sendShopQuickReply(conversationId, replyId, clickId);
      retry.current = null;
      if (activeRef.current) onReply();
    } catch (cause) {
      if (activeRef.current) {
        setError(cause instanceof Error ? cause.message : 'Could not get the quick reply. Try again.');
        void load();
      }
    } finally {
      pendingRef.current = false;
      if (activeRef.current) setPending(null);
    }
  };

  if (!buttons.length && !error) return null;

  return (
    <View style={styles.row}>
      <Image source={avatarSource} style={styles.avatar} accessible={false} />
      {expanded ? (
        <View style={styles.bubble}>
          {buttons.length ? (
            <>
              <Text style={styles.prompt}>How can I help you today? Type a message or choose an option below.</Text>
              <View style={styles.options}>
                {buttons.map(button => (
                  <Pressable
                    key={button.id}
                    accessibilityRole="button"
                    accessibilityState={{ busy: pending === button.id, disabled: pending !== null }}
                    disabled={pending !== null}
                    onPress={() => void select(button.id)}
                    style={[styles.button, pending && styles.pending]}
                  >
                    <Text style={styles.question}>{pending === button.id ? 'Getting reply…' : button.question}</Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.actions}>
                <Pressable accessibilityRole="button" onPress={() => setExpanded(false)} style={styles.action}>
                  <Text style={styles.actionText}>Hide</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={onDontShowAgain} style={styles.action}>
                  <Text style={styles.actionText}>Don’t show again</Text>
                </Pressable>
              </View>
            </>
          ) : null}
          {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
        </View>
      ) : (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: false }} onPress={() => setExpanded(true)} style={styles.button}>
          <Text style={styles.question}>Show quick replies</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 7, marginTop: 8, marginBottom: 4 },
  avatar: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#d8e5de' },
  bubble: { width: 320, minWidth: 0, flexShrink: 1, overflow: 'hidden', borderWidth: 1, borderColor: '#d8e5de', backgroundColor: '#f2f6f3', borderRadius: 15, borderBottomLeftRadius: 5 },
  prompt: { paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#e3eee7', color: '#223a30', fontSize: 13, lineHeight: 19 },
  options: { padding: 8, gap: 6 },
  button: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderRadius: 8, borderColor: '#cedfd5', backgroundColor: '#e5efe8' },
  question: { color: '#234c3e', fontSize: 13, fontWeight: '700', textAlign: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingHorizontal: 6 },
  action: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' },
  actionText: { color: '#3b594c', fontSize: 12, fontWeight: '600' },
  pending: { opacity: 0.65 },
  error: { paddingHorizontal: 12, paddingVertical: 6, color: '#913a32', fontSize: 12 },
});
