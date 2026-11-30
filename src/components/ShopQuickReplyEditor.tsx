import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useConfirmation } from '@/providers/ConfirmationProvider';
import { uploadChatMedia } from '@/services/supabaseStorage';
import { colors } from '@/theme';
import { launchImageLibraryAsync } from '@/utils/permissionImagePicker';
import {
  deleteShopQuickReply,
  emptyQuickReply,
  loadShopQuickReplies,
  replyTypes,
  saveShopQuickReply,
  type ShopQuickReply,
  type ShopQuickReplyDraft,
} from '@/utils/shopQuickReplies';

type ActionProps = {
  label: string;
  primary?: boolean;
  disabled?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
};

function Action({ label, primary, disabled, onPress, accessibilityLabel }: ActionProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      onPress={onPress}
      style={[styles.action, primary && styles.primary, disabled && styles.disabled]}
    >
      <Text style={[styles.actionText, primary && styles.primaryText]}>{label}</Text>
    </Pressable>
  );
}

export default function ShopQuickReplyEditor({ shopId }: { shopId: string }) {
  const confirm = useConfirmation();
  const [replies, setReplies] = useState<ShopQuickReply[]>([]);
  const [draft, setDraft] = useState<ShopQuickReplyDraft | null>(null);
  const [editingId, setEditingId] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      setReplies(await loadShopQuickReplies(shopId));
    } catch (cause) {
      const code = typeof cause === 'object' && cause && 'code' in cause ? cause.code : null;
      setLoadError(code === 'PGRST205' || code === '42P01'
        ? 'Quick replies need a database update.'
        : 'Could not load quick replies.');
    } finally {
      setLoading(false);
    }
  }, [shopId]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const edit = (reply?: ShopQuickReply) => {
    setEditingId(reply?.id);
    setDraft(reply ?? emptyQuickReply);
    setError('');
    setFeedback('');
  };

  const save = async () => {
    if (!draft || busy) return;
    setBusy(true);
    setError('');
    try {
      const reply = await saveShopQuickReply(shopId, draft, editingId);
      setReplies(current => editingId ? current.map(item => item.id === reply.id ? reply : item) : [...current, reply]);
      setDraft(null);
      setFeedback('Quick reply saved.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the quick reply. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const upload = async () => {
    const mediaType = draft?.response_type;
    if (busy || (mediaType !== 'image' && mediaType !== 'video')) return;
    setBusy(true);
    setError('');
    try {
      const result = await launchImageLibraryAsync({ mediaTypes: [mediaType === 'image' ? 'images' : 'videos'], quality: 0.82 });
      const asset = result.assets?.[0];
      if (!asset) return;
      const { mediaUrl } = await uploadChatMedia(asset.uri, {
        mediaType,
        fileName: asset.fileName ?? undefined,
        mimeType: asset.mimeType,
      });
      setDraft(current => current ? { ...current, response_body: mediaUrl } : current);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not upload the attachment. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const remove = (reply: ShopQuickReply) => confirm('Delete quick reply?', `Customers will no longer see “${reply.question}” in chat.`, [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Delete',
      style: 'destructive',
      onPress: () => {
        setBusy(true);
        setError('');
        void deleteShopQuickReply(shopId, reply.id).then(() => {
          setReplies(current => current.filter(item => item.id !== reply.id));
          if (editingId === reply.id) setDraft(null);
          setFeedback('Quick reply deleted.');
        }).catch(() => setError('Could not delete the quick reply. Try again.')).finally(() => setBusy(false));
      },
    },
  ]);

  const isMessage = draft?.response_type === 'text';

  return (
    <View style={styles.panel}>
      <Text style={styles.title}>Reply buttons</Text>
      <Text style={styles.description}>Add questions customers can tap to get an automatic answer in chat.</Text>
      {loading ? <Text accessibilityLiveRegion="polite">Loading quick replies…</Text> : null}
      {loadError ? (
        <View>
          <Text style={styles.error} accessibilityRole="alert">{loadError}</Text>
          <Action label="Try again" onPress={() => void load()} />
        </View>
      ) : null}
      {replies.map(reply => (
        <View style={styles.row} key={reply.id}>
          <Text style={styles.question}>{reply.question}</Text>
          <Text style={styles.description}>{replyTypes.find(type => type.value === reply.response_type)?.label}</Text>
          <View style={styles.actions}>
            <Action label="Edit" accessibilityLabel={`Edit ${reply.question}`} disabled={busy} onPress={() => edit(reply)} />
            <Action label="Delete" accessibilityLabel={`Delete ${reply.question}`} disabled={busy} onPress={() => remove(reply)} />
          </View>
        </View>
      ))}
      {!draft && !loading && !loadError ? <Action primary label="Add quick reply" disabled={busy} onPress={() => edit()} /> : null}
      {draft ? (
        <View style={styles.form}>
          <Text style={styles.question}>{editingId ? 'Edit quick reply' : 'New quick reply'}</Text>
          <Text style={styles.label}>Button question</Text>
          <TextInput
            accessibilityLabel="Button question"
            editable={!busy}
            maxLength={100}
            placeholder="When are you online?"
            value={draft.question}
            style={styles.input}
            onChangeText={question => setDraft({ ...draft, question })}
          />
          <Text style={styles.label}>Reply type</Text>
          <View style={styles.actions} accessibilityLabel="Reply type">
            {replyTypes.map(type => (
              <Pressable
                key={type.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: draft.response_type === type.value, disabled: busy }}
                disabled={busy}
                onPress={() => {
                  if (type.value !== draft.response_type) setDraft({ ...draft, response_type: type.value, response_body: '' });
                }}
                style={[styles.action, draft.response_type === type.value && styles.primary]}
              >
                <Text style={[styles.actionText, draft.response_type === type.value && styles.primaryText]}>{type.label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.label}>{isMessage ? 'Reply message' : `Direct ${draft.response_type} address`}</Text>
          <TextInput
            key={draft.response_type}
            accessibilityLabel={isMessage ? 'Reply message' : `Direct ${draft.response_type} address`}
            autoCapitalize={isMessage ? 'sentences' : 'none'}
            autoCorrect={isMessage}
            editable={!busy}
            keyboardType={isMessage ? 'default' : 'url'}
            maxLength={isMessage ? 1200 : 2048}
            multiline={isMessage}
            placeholder={isMessage ? undefined : 'https://'}
            value={draft.response_body}
            style={[styles.input, isMessage && styles.textarea]}
            onChangeText={response_body => setDraft({ ...draft, response_body })}
          />
          {draft.response_type === 'image' || draft.response_type === 'video' ? (
            <Action label={draft.response_type === 'image' ? 'Upload image' : 'Upload video'} disabled={busy} onPress={() => void upload()} />
          ) : null}
          <View style={styles.actions}>
            <Action label="Cancel" disabled={busy} onPress={() => { setDraft(null); setError(''); }} />
            <Action primary label={busy ? 'Working…' : 'Save quick reply'} disabled={busy} onPress={() => void save()} />
          </View>
        </View>
      ) : null}
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
      {feedback ? <Text style={styles.description} accessibilityLiveRegion="polite">{feedback}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderRadius: 16, borderWidth: 1, borderColor: '#dce6e0', backgroundColor: '#fff', padding: 16, gap: 10 },
  title: { color: colors.text, fontSize: 17, fontWeight: '800' },
  description: { color: '#52665f', lineHeight: 19, fontSize: 13 },
  row: { paddingVertical: 10, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#dce6e0' },
  question: { color: colors.text, fontSize: 14, fontWeight: '700' },
  label: { color: colors.text, fontSize: 13, fontWeight: '600', marginTop: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: '#bdcec5' },
  actionText: { color: '#274c40', fontWeight: '700', fontSize: 13 },
  primary: { backgroundColor: '#2e5d4e', borderColor: '#2e5d4e' },
  primaryText: { color: '#fff' },
  disabled: { opacity: 0.5 },
  form: { borderRadius: 10, borderWidth: 1, borderColor: '#dce6e0', padding: 12, gap: 8 },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 8, borderColor: '#bdcec5', paddingHorizontal: 10, paddingVertical: 8, color: colors.text },
  textarea: { minHeight: 96, textAlignVertical: 'top' },
  error: { color: '#913a32', fontSize: 13 },
});
