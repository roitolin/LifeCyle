import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { AppBackButton, AppHeaderBackButton } from "@/components";
import {
  ForgotPasswordScreen,
  LoginScreen,
  RegisterScreen,
  VerifyEmailScreen,
} from '@/pages/auth';
import {
  AboutUsScreen,
  ContactScreen,
  DevelopersScreen,
  ProfileScreen,
} from "@/pages/user";
import {
  AccountSecurityScreen,
  AccountSettingsScreen,
  AppFeedbackScreen,
  ChatScreen,
  ConversationsList,
  DisputeReportScreen,
} from "@/pages/shared";
import FuneralBusinessInformationScreen from "@/screens/funeral/FuneralBusinessInformationScreen";
import FuneralMyServiceRequestsScreen from "@/screens/funeral/FuneralMyServiceRequestsScreen";
import FuneralProductEditorScreen from "@/screens/funeral/FuneralProductEditorScreen";
import FuneralProductDetailsScreen from "@/screens/funeral/FuneralProductDetailsScreen";
import FuneralServiceRequestsInboxScreen from "@/screens/funeral/FuneralServiceRequestsInboxScreen";
import FuneralServiceRequestDetailsScreen from "@/screens/funeral/FuneralServiceRequestDetailsScreen";
import FuneralEditServiceRequestScreen from "@/screens/funeral/FuneralEditServiceRequestScreen";
import FuneralShopScheduleScreen from "@/screens/funeral/FuneralShopScheduleScreen";
import FuneralShopPaymentsScreen from "@/screens/funeral/FuneralShopPaymentsScreen";
import FuneralLifeCyclePaymentsScreen, { FuneralLifeCyclePaymentDetailsScreen } from "@/screens/funeral/FuneralLifeCyclePaymentsScreen";
import FuneralShopBankPayoutScreen from "@/screens/funeral/FuneralShopBankPayoutScreen";
import FuneralShopPaymentReceiptScreen from "@/screens/funeral/FuneralShopPaymentReceiptScreen";
import FuneralShopCatalogScreen from "@/screens/funeral/FuneralShopCatalogScreen";
import FuneralShopPackagesScreen from "@/screens/funeral/FuneralShopPackagesScreen";
import FuneralShopSettingsScreen from "@/screens/funeral/FuneralShopSettingsScreen";
import FuneralShopQuickRepliesScreen from '@/screens/funeral/FuneralShopQuickRepliesScreen';
import FuneralShopCenterScreen from "@/screens/funeral/FuneralShopCenterScreen";
import FuneralShopHelpScreen from "@/screens/funeral/FuneralShopHelpScreen";
import FuneralShopInformationScreen from "@/screens/funeral/FuneralShopInformationScreen";

import FuneralShopCustomersScreen from '@/screens/funeral/FuneralShopCustomersScreen';
import FuneralShopReportsScreen from '@/screens/funeral/FuneralShopReportsScreen';
import PasswordSecurityScreen from '@/screens/shared/PasswordSecurityScreen';
import ActiveSessionsScreen from '@/screens/shared/ActiveSessionsScreen';
import AccountActivityLogScreen from '@/screens/shared/AccountActivityLogScreen';
import AccountChangesActivityScreen from '@/screens/shared/AccountChangesActivityScreen';
import BlockedAccountsScreen from '@/screens/shared/BlockedAccountsScreen';
import UserPaymentsScreen from '@/screens/user/UserPaymentsScreen';
import PrivacyDataScreen from '@/screens/shared/PrivacyDataScreen';
import NotificationPreferencesScreen from '@/screens/shared/NotificationPreferencesScreen';
import PrivacyPolicyScreen from '@/screens/shared/PrivacyPolicyScreen';
import TermsOfUseScreen from '@/screens/shared/TermsOfUseScreen';
import ManageDeviceAccountsScreen from '@/screens/shared/ManageDeviceAccountsScreen';
import { smoothStackTransition } from './navigationTransitions';
import { colors } from '@/theme';

const Stack = createNativeStackNavigator();

const SHOP_CENTER_ROUTES = new Set([
  "ShopInformation",
  "BusinessInformation",
  "ShopCenter",
  "ShopHelp",
  "ProductEditor",
  "ProductDetails",
  "ShopCatalog",
  "ShopPackages",
  "ShopSettings",
  "ShopQuickReplies",
  "ServiceRequestsInbox",
  "ServiceRequestDetails",
  "ServiceSchedule",
  "ShopPayments",
  "LifeCyclePayments",
  "LifeCyclePaymentDetails",
  "ShopBankPayouts",
  "ShopPaymentReceipt",
  "ShopMessages",
]);

export default function FuneralProfileStackNavigator({ initialRouteName = "ProfileMain" }: { initialRouteName?: string }) {
  return (
    <Stack.Navigator
      initialRouteName={initialRouteName}
      screenOptions={({ navigation, route }) => {
        const BackButton = SHOP_CENTER_ROUTES.has(route.name)
          ? AppBackButton
          : AppHeaderBackButton;

        return {
          ...smoothStackTransition,
          headerBackVisible: false,
          headerLeft: () => navigation.canGoBack() ? (
            <BackButton onPress={() => navigation.goBack()} />
          ) : null,
          headerStyle: {
            backgroundColor: "#f8f6f2",
          },
          headerTintColor: "#22312d",
          headerShadowVisible: false,
          headerTitleStyle: {
            color: "#22312d",
            fontWeight: "700",
          },
          contentStyle: {
            backgroundColor: "#eef1ec",
          },
        };
      }}
    >
      <Stack.Screen
        name="ProfileMain"
        component={ProfileScreen}
        options={{
          title: "Profile",
          headerLeft: () => null,
          headerTitleAlign: "center",
        }}
      />
      <Stack.Screen name='ShopCustomers' component={FuneralShopCustomersScreen} options={{ headerShown: false }} />
      <Stack.Screen name='ShopReports' component={FuneralShopReportsScreen} options={{ headerShown: false }} />
      <Stack.Screen name='Login' component={LoginScreen} initialParams={{ addAccount: true }} options={{ title: 'Add Account' }} />
      <Stack.Screen name='ForgotPassword' component={ForgotPasswordScreen} options={{ title: 'Forgot Password' }} />
      <Stack.Screen name='Register' component={RegisterScreen} options={{ title: 'Create Account' }} />
      <Stack.Screen name='VerifyEmail' component={VerifyEmailScreen} options={{ title: 'Verify Email' }} />
      <Stack.Screen name='ManageDeviceAccounts' component={ManageDeviceAccountsScreen} options={{ title: 'Accounts on This Device' }} />
      <Stack.Screen name="ShopInformation" component={FuneralShopInformationScreen} options={{ title: "Shop Information" }} />
      <Stack.Screen name="BusinessInformation" component={FuneralBusinessInformationScreen} options={{ title: "Business Information" }} />
      <Stack.Screen name="ShopCenter" component={FuneralShopCenterScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ShopHelp" component={FuneralShopHelpScreen} options={{ headerShown: false }} />
      <Stack.Screen name="CustomerGuides" component={FuneralShopHelpScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ShopMessages" component={ConversationsList} initialParams={{ initialInbox: "shop" }} options={{ title: "Shop Messages" }} />
      <Stack.Screen name="Chat" component={ChatScreen} options={{ title: "Chat" }} />
      <Stack.Screen name="ProductEditor" component={FuneralProductEditorScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ProductDetails" component={FuneralProductDetailsScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ShopCatalog" component={FuneralShopCatalogScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ShopPackages" component={FuneralShopPackagesScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ShopSettings" component={FuneralShopSettingsScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ShopQuickReplies" component={FuneralShopQuickRepliesScreen} options={{ title: "Quick replies" }} />
      <Stack.Screen
        name="ServiceRequestsInbox"
        component={FuneralServiceRequestsInboxScreen}
        options={({ navigation: nav }) => ({
          title: "Service Requests",
          headerLeft: () => (
            <AppBackButton onPress={() => nav.canGoBack() ? nav.goBack() : nav.navigate("ShopCenter")} />
          ),
        })}
      />
      <Stack.Screen name="ServiceRequestDetails" component={FuneralServiceRequestDetailsScreen} options={{ headerShown: false }} />
      <Stack.Screen name="EditServiceRequest" component={FuneralEditServiceRequestScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ServiceSchedule" component={FuneralShopScheduleScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ShopPayments" component={FuneralShopPaymentsScreen} options={{ headerShown: false }} />
      <Stack.Screen name="LifeCyclePayments" component={FuneralLifeCyclePaymentsScreen} options={{ headerShown: false }} />
      <Stack.Screen name="LifeCyclePaymentDetails" component={FuneralLifeCyclePaymentDetailsScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ShopBankPayouts" component={FuneralShopBankPayoutScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ShopPaymentReceipt" component={FuneralShopPaymentReceiptScreen} options={{ headerShown: false }} />
      <Stack.Screen
        name="MyServiceRequests"
        component={FuneralMyServiceRequestsScreen}
        options={({ navigation: nav }) => ({
          title: "My Service Requests",
          headerLeft: () => (
            <AppHeaderBackButton onPress={() => nav.canGoBack() ? nav.goBack() : nav.navigate("ProfileMain")} />
          ),
        })}
      />
      <Stack.Screen name="Contact" component={ContactScreen} options={{ title: "Contact Support" }} />
      <Stack.Screen name="SupportChat" component={ChatScreen} options={{ title: "Support Chat" }} />
      <Stack.Screen name='ManageProfile' component={AccountSettingsScreen} options={{ title: 'Personal Information' }} />
      <Stack.Screen name='AccountSecurity' component={AccountSecurityScreen} options={{ title: 'Account Settings' }} />
      <Stack.Screen name='PrivacyData' component={PrivacyDataScreen} options={{ title: 'Privacy & Data' }} />
      <Stack.Screen name='NotificationPreferences' component={NotificationPreferencesScreen} options={{ title: 'Notification Preferences' }} />
      <Stack.Screen name='PrivacyPolicy' component={PrivacyPolicyScreen} options={{ title: 'Privacy Policy' }} />
      <Stack.Screen name='TermsOfUse' component={TermsOfUseScreen} options={{ title: 'Terms of Use' }} />
      <Stack.Screen name='PasswordSecurity' component={PasswordSecurityScreen} options={{ title: 'Password & Security' }} />
      <Stack.Screen name='ActiveSessions' component={ActiveSessionsScreen} options={{ title: 'Active Sessions' }} />
      <Stack.Screen name='BlockedAccounts' component={BlockedAccountsScreen} options={{ title: 'Blocked Accounts' }} />
      <Stack.Screen name='AccountChangesActivity' component={AccountChangesActivityScreen} options={{ title: 'Activity Log' }} />
      <Stack.Screen name='AccountActivityLog' component={AccountActivityLogScreen} options={{ title: 'Login & Logout History' }} />
      <Stack.Screen name='UserPayments' component={UserPaymentsScreen} options={{ title: 'My Payments' }} />
      <Stack.Screen name="AccountSettings" component={AccountSettingsScreen} options={{ title: "Account Settings" }} />
      <Stack.Screen name="AppFeedback" component={AppFeedbackScreen} options={{ title: "Rate & Feedback" }} />
      <Stack.Screen name="ReportCenter" component={DisputeReportScreen} options={{ title: "Report Center" }} />
      <Stack.Screen name="AboutUs" component={AboutUsScreen} options={{ title: "About Us" }} />
      <Stack.Screen
        name="Developers"
        component={DevelopersScreen}
        options={({ navigation: nav }) => ({
          title: "Our developers",
          headerStyle: { backgroundColor: colors.surfaceWarm },
          headerTintColor: colors.text,
          headerTitleAlign: "center",
          headerTitleStyle: { color: colors.text, fontWeight: "800" },
          contentStyle: { backgroundColor: colors.surfaceMuted },
          headerLeft: () => (
            <AppHeaderBackButton
              color={colors.text}
              onPress={() => nav.canGoBack() ? nav.goBack() : nav.navigate("AboutUs")}
            />
          ),
        })}
      />
    </Stack.Navigator>
  );
}
