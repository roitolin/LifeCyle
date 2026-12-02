import React from 'react';
import { TouchableOpacity, View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useUnreadCount } from '@/hooks';
import { ProfileStackParamList } from '@/types';
import AnimatedCountBadge from '@/components/AnimatedCountBadge';

type ProfileNavigationProp = NativeStackNavigationProp<ProfileStackParamList>;

export default function NotificationBell() {
  const unreadCount = useUnreadCount();
  const navigation = useNavigation<ProfileNavigationProp>();

  return (
    <TouchableOpacity
      onPress={() => navigation.navigate('Notifications')}
      style={{ marginRight: 15 }}
      accessibilityRole="button"
      accessibilityLabel={unreadCount ? `Open notifications, ${unreadCount} unread` : 'Open notifications'}
    >
      <View>
        <Ionicons name="notifications-outline" size={24} color="black" />
        <AnimatedCountBadge count={unreadCount} max={9} style={styles.badge} textStyle={styles.badgeText} />
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    right: -6,
    top: -3,
    backgroundColor: '#b42332',
    borderRadius: 10,
    minWidth: 16,
    minHeight: 16,
    paddingHorizontal: 3,
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: 'bold' },
});
