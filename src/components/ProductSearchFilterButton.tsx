import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors, radii } from '@/theme';

export default function ProductSearchFilterButton({ count, onPress }: { count: number; onPress: () => void }) {
  const hasFilters = count > 0;

  return (
    <TouchableOpacity
      accessibilityLabel={hasFilters ? `Product filters, ${count} active` : 'Show product filters'}
      accessibilityRole="button"
      activeOpacity={0.76}
      style={[styles.button, hasFilters && styles.buttonWithCount]}
      onPress={onPress}
    >
      <Ionicons name="options-outline" size={20} color={colors.primary} />
      {hasFilters ? (
        <View style={styles.badge}>
          <Text style={styles.count}>{count}</Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    minWidth: 48,
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonWithCount: {
    gap: 4,
    paddingHorizontal: 10,
  },
  badge: {
    minWidth: 16,
    minHeight: 16,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
  },
  count: {
    color: colors.surface,
    fontSize: 10,
    fontWeight: '800',
  },
});
