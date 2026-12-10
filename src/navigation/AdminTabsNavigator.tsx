import { createDrawerNavigator } from '@react-navigation/drawer';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '@/context/AuthContext';
import { AdminSidebarContent } from '@/components';
import {
  AdminAuditLogsScreen,
  AdminAnnouncementsScreen,
  AdminDashboard,
  AdminFuneralShopVerificationsScreen,
  AdminHomeContentScreen,
  AdminLoginSecurityScreen,
  AdminModerationScreen,
  AdminOrdersScreen,
  AdminPaymentsScreen,
  AdminPayoutAccountsScreen,
  AdminProductsScreen,
  AdminSupportMessages,
  AdminUsersScreen,
} from '@/pages/admin';
import { AppFeedbackScreen } from '@/pages/shared';
import { useAdminNotificationCount } from '@/hooks';
import { logAdminAction } from '@/utils/adminAuditLog';
import { colors } from '@/theme';
import { AttentionCount } from '@/components/NotificationAttention';
import { useNotificationAttention } from '@/providers/NotificationAttentionProvider';
import { attentionArea, unreadLabel } from '@/utils/notificationAttention';

const Drawer = createDrawerNavigator();

const routeLabels: Record<string, string> = {
  Dashboard: 'Dashboard',
  Analytics: 'Analytics',
  Products: 'Products',
  Orders: 'Service Requests',
  Funeral: 'Funeral Shops',
  Users: 'Users',
  Payments: 'Shop Payments',
  Moderation: 'Moderation',
  Feedback: 'Rate & Feedback',
  Support: 'Support Inbox',
  ActivityLogs: 'Activity Logs',
  LoginSecurity: 'Login & Security',
  HomeContent: 'Mobile Home Feature',
  PayoutAccounts: 'Withdrawal Accounts',
  Announcements: 'Announcements',
};

function HeaderMenuButton({ navigation, showUnreadBadge }: { navigation: any; showUnreadBadge: boolean }) {
  const { items } = useNotificationAttention();
  const count = showUnreadBadge ? items.filter(item => attentionArea(item, true)).length : 0;
  return (
    <TouchableOpacity
      accessibilityLabel={unreadLabel("Open admin navigation", count)}
      accessibilityRole="button"
      onPress={() => navigation.openDrawer()}
      style={styles.menuButton}
    >
      <Ionicons name="menu-outline" size={27} color={colors.surface} />
      <AttentionCount count={count} style={styles.badge} />
    </TouchableOpacity>
  );
}

function NotificationBell() {
  const navigation = useNavigation<any>();
  const unreadCount = useAdminNotificationCount();

  const openNotifications = () => {
    navigation.getParent()?.navigate('Notifications');
  };

  return (
    <TouchableOpacity
      accessibilityLabel={unreadLabel("Open notifications", unreadCount)}
      onPress={openNotifications}
      style={styles.notificationButton}
    >
      <View>
        <Ionicons name="notifications-outline" size={24} color={colors.surface} />
        <AttentionCount count={unreadCount} style={styles.badge} />
      </View>
    </TouchableOpacity>
  );
}

export default function AdminTabsNavigator() {
  const { role, user } = useAuth();
  const isRootAdmin = role === 'super_admin' || role === 'admin';

  return (
    <Drawer.Navigator
      initialRouteName="Dashboard"
      drawerContent={(props) => <AdminSidebarContent {...props} />}
      screenListeners={({ route }) => ({
        focus: () => {
          void logAdminAction({
            adminId: user?.id,
            action: 'screen_viewed',
            targetType: 'screen',
            targetId: route.name,
            summary: `Opened ${routeLabels[route.name] || route.name}.`,
            metadata: { role },
          });
        },
      })}
      screenOptions={({ navigation, route }) => {
        const hasNotificationBell = route.name === "Dashboard" || route.name === "Analytics";
        return {
          drawerType: 'front',
          drawerStyle: styles.drawer,
          headerLeft: () => <HeaderMenuButton navigation={navigation} showUnreadBadge={!hasNotificationBell} />,
          headerRight: hasNotificationBell ? () => <NotificationBell /> : undefined,
          headerStyle: styles.header,
          headerTintColor: colors.surface,
          headerTitleStyle: styles.headerTitle,
          drawerActiveTintColor: colors.primary,
          drawerInactiveTintColor: colors.textMuted,
          drawerActiveBackgroundColor: colors.surfaceMuted,
          drawerLabelStyle: styles.drawerLabel,
          drawerItemStyle: styles.drawerItem,
        };
      }}
    >
      <Drawer.Screen name="Dashboard" component={AdminDashboard} options={{ title: 'Dashboard' }} />
      {isRootAdmin ? <Drawer.Screen name="Analytics" component={AdminDashboard} options={{ title: 'Analytics' }} /> : null}
      {isRootAdmin ? <Drawer.Screen name="Products" component={AdminProductsScreen} options={{ title: 'Products' }} /> : null}
      {isRootAdmin ? <Drawer.Screen name="Orders" component={AdminOrdersScreen} options={{ title: 'Service Requests' }} /> : null}
      {isRootAdmin ? <Drawer.Screen name="Funeral" component={AdminFuneralShopVerificationsScreen} options={{ title: 'Funeral Shops' }} /> : null}
      <Drawer.Screen name="Users" component={AdminUsersScreen} options={{ title: 'Users' }} />
      <Drawer.Screen name="Payments" component={AdminPaymentsScreen} options={{ title: 'Shop Payments' }} />
      <Drawer.Screen name="Moderation" component={AdminModerationScreen} options={{ title: 'Moderation' }} />
      <Drawer.Screen name="Feedback" component={AppFeedbackScreen} options={{ title: 'Rate & Feedback' }} />
      <Drawer.Screen name="Support" component={AdminSupportMessages} options={{ title: 'Support Inbox' }} />
      <Drawer.Screen name="ActivityLogs" component={AdminAuditLogsScreen} options={{ title: 'Activity Logs' }} />
      <Drawer.Screen name="LoginSecurity" component={AdminLoginSecurityScreen} options={{ title: 'Login & Security' }} />
      {isRootAdmin ? <Drawer.Screen name="HomeContent" component={AdminHomeContentScreen} options={{ title: 'Mobile Home Feature' }} /> : null}
      {isRootAdmin ? <Drawer.Screen name="PayoutAccounts" component={AdminPayoutAccountsScreen} options={{ title: 'Withdrawal Accounts' }} /> : null}
      {isRootAdmin ? <Drawer.Screen name="Announcements" component={AdminAnnouncementsScreen} options={{ title: 'Announcements' }} /> : null}
    </Drawer.Navigator>
  );
}

const styles = StyleSheet.create({
  drawer: {
    width: 304,
    backgroundColor: colors.surface,
  },
  header: {
    backgroundColor: colors.primaryDark,
  },
  headerTitle: {
    color: colors.surface,
    fontSize: 18,
    fontWeight: '800',
  },
  menuButton: {
    marginLeft: 12,
    padding: 7,
  },
  notificationButton: {
    marginRight: 15,
    padding: 5,
  },
  badge: {
    position: 'absolute',
    right: -6,
    top: -3,
  },
  drawerLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  drawerItem: {
    borderRadius: 11,
  },
});
