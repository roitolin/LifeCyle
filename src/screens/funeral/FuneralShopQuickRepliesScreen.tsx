import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import KeyboardAwareScrollView from '@/components/KeyboardAwareScrollView';
import ShopQuickReplyEditor from '@/components/ShopQuickReplyEditor';
import { useAuth } from '@/context/AuthContext';

export default function FuneralShopQuickRepliesScreen() {
  const { user } = useAuth();
  if (!user) return null;

  return (
    <SafeAreaView style={styles.screen} edges={['bottom', 'left', 'right']}>
      <KeyboardAwareScrollView contentContainerStyle={styles.content}>
        <ShopQuickReplyEditor key={user.id} shopId={user.id} />
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#eef1ec' },
  content: { width: '100%', maxWidth: 760, alignSelf: 'center', padding: 16, paddingBottom: 28 },
});
