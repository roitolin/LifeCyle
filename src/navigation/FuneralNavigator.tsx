import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { Ionicons } from "@expo/vector-icons";
import { getFocusedRouteNameFromRoute, CommonActions } from "@react-navigation/native";
import { useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { emitTabRefresh } from "@/utils/tabRefresh";
import { AppHeaderBackButton } from "@/components";
import AnimatedCountBadge from "@/components/AnimatedCountBadge";
import { attentionColor } from "@/components/NotificationAttention";
import { useAttentionArea } from "@/providers/NotificationAttentionProvider";
import { unreadLabel } from "@/utils/notificationAttention";
import { FuneralHomeScreen } from "@/pages/funeral";
import FuneralCartScreen from "@/screens/funeral/FuneralCartScreen";
import FuneralCheckoutScreen from "@/screens/funeral/FuneralCheckoutScreen";
import FuneralCustomCasketRequestScreen from "@/screens/funeral/FuneralCustomCasketRequestScreen";
import FuneralProductViewScreen from "@/screens/funeral/FuneralProductViewScreen";
import FuneralSearchScreen from "@/screens/funeral/FuneralSearchScreen";
import FuneralShopProductsScreen from "@/screens/funeral/FuneralShopProductsScreen";
import FuneralShopsScreen from "@/screens/funeral/FuneralShopsScreen";
import FuneralServiceRequestDetailsScreen from "@/screens/funeral/FuneralServiceRequestDetailsScreen";
import FuneralServiceRequestPaymentScreen from "@/screens/funeral/FuneralServiceRequestPaymentScreen";
import FuneralEditServiceRequestScreen from "@/screens/funeral/FuneralEditServiceRequestScreen";
import FuneralShopPaymentReceiptScreen from "@/screens/funeral/FuneralShopPaymentReceiptScreen";
import { ChatScreen, ConversationsList, DisputeReportScreen, NotificationsScreen } from "@/pages/shared";
import FuneralProfileStackNavigator from "./FuneralProfileStackNavigator";
import { smoothStackTransition, smoothTabTransition } from "./navigationTransitions";

import AnnouncementsScreen from '@/screens/shared/AnnouncementsScreen';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

const funeralHeaderOptions = {
  headerStyle: {
    backgroundColor: "#f8f6f2",
  },
  headerTintColor: "#22312d",
  headerShadowVisible: false,
  headerTitleStyle: {
    color: "#22312d",
    fontWeight: "700" as const,
  },
};

function TabBarIcon({ name, color, size, unread }: {
  name: keyof typeof Ionicons.glyphMap;
  color: string;
  size: number;
  unread?: number;
}) {
  return (
    <View>
      <Ionicons name={name} size={size} color={color} />
      {unread !== undefined ? (
        <AnimatedCountBadge count={unread} max={99} style={tabStyles.badge} textStyle={tabStyles.badgeText} />
      ) : null}
    </View>
  );
}

const tabStyles = StyleSheet.create({
  badge: {
    position: "absolute", top: -4, left: "72%", backgroundColor: attentionColor, borderRadius: 9,
    minWidth: 16, minHeight: 16, paddingHorizontal: 4, alignItems: "center", justifyContent: "center",
  },
  badgeText: { color: "#fff", fontSize: 10, fontWeight: "700" },
});

const tabIcon = (routeName: string, focused: boolean): keyof typeof Ionicons.glyphMap => {
  switch (routeName) {
    case "Home":
      return focused ? "home" : "home-outline";
    case "Shops":
      return focused ? "storefront" : "storefront-outline";
    case "Carts":
      return focused ? "cart" : "cart-outline";
    case "Profile":
      return focused ? "person" : "person-outline";
    default:
      return "ellipse-outline";
  }
};

function FuneralTabs() {
  const lastTabTap = useRef<{ routeKey: string; time: number } | null>(null);
  const { updates: requests } = useAttentionArea("MyServiceRequests");
  const { updates: payments } = useAttentionArea("UserPayments");
  const profileUnread = requests.length + payments.length;
  const tabs = [
    { name: "Home", component: FuneralHomeScreen, options: { title: "Home" } },
    { name: "Shops", component: FuneralShopsScreen, options: { title: "Shops" } },
    { name: "Carts", component: FuneralCartScreen, options: { title: "Carts" } },
    { name: "Profile", component: FuneralProfileStackNavigator, options: { title: "Profile", headerShown: false } },
  ];

  return (
    <Tab.Navigator
      backBehavior="history"
      screenOptions={({ route, navigation }) => {
        return {
          ...smoothTabTransition,
          tabBarPosition: "bottom",
          tabBarShowLabel: true,
          tabBarStyle: {
            backgroundColor: "#ffffff",
            borderTopWidth: 1,
            borderTopColor: "#d9d6cd",
            elevation: 0,
            shadowOpacity: 0,
          },
          tabBarLabelStyle: {
            fontSize: 11,
            fontWeight: "700",
          },
          tabBarIcon: ({ focused, color, size }) => (
            <TabBarIcon
              name={tabIcon(route.name, focused)}
              color={color}
              size={size}
              unread={route.name === "Profile" ? profileUnread : undefined}
            />
          ),
          tabBarHideOnKeyboard: true,
          tabBarActiveTintColor: "#5a6b64",
          tabBarInactiveTintColor: "#8a928d",
          tabBarButton: (props: any) => {
            const { onPress, children, ...rest } = props;
            const focused = Boolean(props.accessibilityState?.selected);
            return (
              <Pressable
                {...rest}
                onPress={event => {
                  const now = Date.now();
                  const tabState = navigation.getState();
                  const previousTap = lastTabTap.current;
                  if (
                    previousTap?.routeKey === route.key &&
                    now - previousTap.time < 450 &&
                    tabState.routes[tabState.index]?.key === route.key
                  ) {
                    lastTabTap.current = null;
                    emitTabRefresh(route.name);
                    return;
                  }
                  lastTabTap.current = { routeKey: route.key, time: now };

                  // Reset nested stack to initial route when the tab has stale navigation state
                  const routeIndex = tabState?.routes?.findIndex((r: any) => r.name === route.name);
                  const activeRoute = tabState?.routes?.[routeIndex];
                  const nestedState: any = activeRoute?.state;
                  if (nestedState && nestedState.index > 0) {
                    // Strip stale nested state from this tab's route and reset the whole tab navigator
                    const cleanRoutes = tabState.routes.map((r: any) => {
                      if (r.name === route.name) {
                        // Remove nested state so it starts fresh at the initial screen
                        const { state: _staleState, ...clean } = r;
                        return clean;
                      }
                      return r;
                    });
                    navigation.dispatch(
                      CommonActions.reset({
                        ...tabState,
                        routes: cleanRoutes,
                      })
                    );
                    onPress?.(event);
                    return;
                  }

                  onPress?.(event);
                }}
              >
                {children}
              </Pressable>
            );
          },
          headerShown: route.name !== "Home",
          ...funeralHeaderOptions,
        };
      }}
    >
      {tabs.map((tab) => (
        <Tab.Screen
          key={tab.name}
          name={tab.name}
          component={tab.component}
          options={({ route }) => {
            if (tab.name === "Carts") {
              return {
                ...tab.options,
                headerShown: false,
                tabBarStyle: { display: "none" },
              };
            }

            if (tab.name !== "Profile") {
              return tab.options;
            }

            const nestedRoute = getFocusedRouteNameFromRoute(route) ?? "ProfileMain";

            return {
              ...tab.options,
              tabBarAccessibilityLabel: unreadLabel("Profile", profileUnread),
              tabBarStyle:
                nestedRoute === "ShopCenter" ||
                nestedRoute === "ShopHelp" ||
                nestedRoute === "CustomerGuides" ||
                nestedRoute === "ProductEditor" ||
                nestedRoute === "ProductDetails" ||
                nestedRoute === "ShopCatalog" ||
                nestedRoute === "ShopPackages" ||
                nestedRoute === "ShopCustomers" ||
                nestedRoute === "ShopReports" ||
                nestedRoute === "ShopSettings" ||
                nestedRoute === "ShopQuickReplies" ||
                nestedRoute === "ShopMessages" ||
                nestedRoute === "MyServiceRequests" ||
                nestedRoute === "ServiceRequestsInbox" ||
                nestedRoute === "ServiceRequestDetails" ||
                nestedRoute === "EditServiceRequest" ||
                nestedRoute === "ServiceSchedule" ||
                nestedRoute === "ShopPayments" ||
                nestedRoute === "LifeCyclePayments" ||
                nestedRoute === "LifeCyclePaymentDetails" ||
                nestedRoute === "ShopBankPayouts" ||
                nestedRoute === "ShopPaymentReceipt" ||
                nestedRoute === "ShopInformation" ||
                nestedRoute === "BusinessInformation" ||
                nestedRoute === "Contact" ||
                nestedRoute === "AboutUs" ||
                nestedRoute === "Developers" ||
                nestedRoute === "AppFeedback" ||
                nestedRoute === "ManageProfile" ||
                nestedRoute === 'Login' ||
                nestedRoute === 'ForgotPassword' ||
                nestedRoute === 'Register' ||
                nestedRoute === 'VerifyEmail' ||
                nestedRoute === 'ManageDeviceAccounts' ||
                nestedRoute === 'AccountSecurity' ||
                nestedRoute === 'PrivacyData' ||
                nestedRoute === 'NotificationPreferences' ||
                nestedRoute === 'PrivacyPolicy' ||
                nestedRoute === 'TermsOfUse' ||
                nestedRoute === 'PasswordSecurity' ||
                nestedRoute === 'ActiveSessions' ||
                nestedRoute === 'BlockedAccounts' ||
                nestedRoute === 'AccountChangesActivity' ||
                nestedRoute === 'AccountActivityLog' ||
                nestedRoute === 'UserPayments' ||
                nestedRoute === "AccountSettings"
                  ? { display: "none" }
                  : undefined,
            };
          }}
        />
      ))}
    </Tab.Navigator>
  );
}

export default function FuneralNavigator() {
  return (
    <Stack.Navigator
      screenOptions={({ navigation }) => ({
        ...smoothStackTransition,
        headerShown: false,
        headerBackVisible: false,
        headerLeft: () => navigation.canGoBack() ? (
          <AppHeaderBackButton onPress={() => navigation.goBack()} />
        ) : null,
        ...funeralHeaderOptions,
      })}
    >
      <Stack.Screen name="FuneralTabs" component={FuneralTabs} />
      <Stack.Screen name="Search" component={FuneralSearchScreen} options={{ headerShown: true, title: "Search" }} />
      <Stack.Screen name='AllProducts' component={FuneralSearchScreen} options={{ headerShown: true, title: 'All Products' }} />
      <Stack.Screen name="ProductView" component={FuneralProductViewScreen} />
      <Stack.Screen name="ShopProducts" component={FuneralShopProductsScreen} />
      <Stack.Screen name="ShopChat" component={ChatScreen} options={{ headerShown: true, title: "Shop Chat" }} />
      <Stack.Screen name="Conversations" component={ConversationsList} options={{ headerShown: true, title: "Messages" }} />
      <Stack.Screen name="Chat" component={ChatScreen} options={{ headerShown: true, title: "Chat" }} />
      <Stack.Screen name="Notifications" component={NotificationsScreen} options={{ headerShown: true, title: "Notifications" }} />
      <Stack.Screen name="NotificationServiceRequestDetails" component={FuneralServiceRequestDetailsScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ServiceRequestPayment" component={FuneralServiceRequestPaymentScreen} options={{ headerShown: true, title: "Payment", contentStyle: { backgroundColor: "#f6f8f7" } }} />
      <Stack.Screen name="ShopPaymentReceipt" component={FuneralShopPaymentReceiptScreen} options={{ headerShown: false }} />
      <Stack.Screen name="EditServiceRequest" component={FuneralEditServiceRequestScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ReportCenter" component={DisputeReportScreen} options={{ headerShown: true, title: "Report Center" }} />
      <Stack.Screen name="FuneralCheckout" component={FuneralCheckoutScreen} options={{ headerShown: true, title: "Service Request" }} />
      <Stack.Screen name="FuneralCustomCasketRequest" component={FuneralCustomCasketRequestScreen} options={{ headerShown: true, title: "Custom Casket Request" }} />
      <Stack.Screen
        name='Announcements'
        component={AnnouncementsScreen}
        options={{ headerShown: false }}
      />
    </Stack.Navigator>
  );
}
