import { useState, type ComponentProps } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppBackButton from '@/components/AppBackButton';
import { customerGuideFaqs, serviceRequestGuideSteps, serviceRequestGuideTitle } from '../../../shared/serviceRequestGuide';

type HelpTopic = {
  title: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  answer: string;
  sections?: {
    title: string;
    text: string;
    screenshot?: { source: ImageSourcePropType; label: string };
  }[];
  action: string;
  route: 'ShopPayments' | 'LifeCyclePayments' | 'ServiceRequestsInbox' | 'MyServiceRequests' | 'Contact';
  params?: { section: 'payments' | 'withdrawals' };
};

const requestScreenshots: Record<string, ImageSourcePropType> = {
  'select-casket': require('../../../assets/Mobile Guides and FAQs/01_select_casket.png'),
  'buy-now': require('../../../assets/Mobile Guides and FAQs/02_buy_now.png'),
  'service-request-details': require('../../../assets/Mobile Guides and FAQs/03_service_request_details.png'),
  'send-service-request': require('../../../assets/Mobile Guides and FAQs/04_send_service_request.png'),
  'open-profile': require('../../../assets/Mobile Guides and FAQs/05_open_profile.png'),
  'track-service-request': require('../../../assets/Mobile Guides and FAQs/07_track_service_request.png'),
};

const requestTutorial: HelpTopic = {
  title: serviceRequestGuideTitle,
  icon: 'document-text-outline',
  answer: 'Follow these steps to send a funeral service request and check its status in the LifeCycle app.',
  sections: serviceRequestGuideSteps.map((step, index) => ({
    title: `${index + 1}. ${step.title}`,
    text: step.text,
    screenshot: step.screenshotAlt ? { source: requestScreenshots[step.id], label: step.screenshotAlt } : undefined,
  })),
  action: 'Open My Service Requests',
  route: 'MyServiceRequests',
};

const customerTopics: HelpTopic[] = [
  requestTutorial,
  {
    title: 'How to request a custom casket',
    icon: 'create-outline',
    answer: 'Send your design specifications and arrangement details to a funeral shop for review.',
    sections: [
      {
        title: '1. Open Shops',
        text: 'Tap Shops in the bottom navigation to browse funeral shops.',
        screenshot: {
          source: require('../../../assets/Mobile Guides and FAQs/Request caskets/request1.png'),
          label: 'LifeCycle home screen with the Shops tab highlighted.',
        },
      },
      {
        title: '2. Choose a funeral shop',
        text: 'Search by shop name or location, then tap Browse Catalog on the shop you choose.',
        screenshot: {
          source: require('../../../assets/Mobile Guides and FAQs/Request caskets/request2.png'),
          label: 'Shops screen with Browse Catalog highlighted on a shop card.',
        },
      },
      {
        title: '3. Scroll past the available products',
        text: 'Stay on the Shop tab and scroll down past Available products.',
        screenshot: {
          source: require('../../../assets/Mobile Guides and FAQs/Request caskets/request3.png'),
          label: 'Funeral shop storefront with the Available products section highlighted.',
        },
      },
      {
        title: '4. Open the custom request form',
        text: 'Tap Request a custom casket below the product listings.',
        screenshot: {
          source: require('../../../assets/Mobile Guides and FAQs/Request caskets/request4.png'),
          label: 'Request a custom casket highlighted below the shop’s product listings.',
        },
      },
      {
        title: '5. Add photos and arrangement details',
        text: 'Upload a memorial portrait and enter the arrangement details for your loved one. Add a design reference photo if you have one.',
        screenshot: {
          source: require('../../../assets/Mobile Guides and FAQs/Request caskets/request5.png'),
          label: 'Custom request form with Memorial portrait, Design reference, and Arrangement details highlighted.',
        },
      },
      {
        title: '6. Submit and track your request',
        text: 'Complete the schedule, pickup address, and contact number. Under Custom Design Specifications, describe the materials, colors, or features you want. Tap Send Custom Request and confirm. Check My Service Requests for the shop’s response and price if it accepts.',
        screenshot: {
          source: require('../../../assets/Mobile Guides and FAQs/Request caskets/request6.png'),
          label: 'Custom request form with schedule, contact details, design specifications, and Send Custom Request highlighted.',
        },
      },
    ],
    action: 'Open My Service Requests',
    route: 'MyServiceRequests',
  },
  {
    title: 'Frequently asked questions',
    icon: 'help-circle-outline',
    answer: 'Find answers about requests, payments, and support.',
    sections: customerGuideFaqs,
    action: 'Contact support',
    route: 'Contact',
  },
];

const shopTopics: HelpTopic[] = [
  {
    title: 'Online payments and earnings',
    icon: 'wallet-outline',
    answer: 'Check Family Payments to see what the family paid and view the receipt. LifeCycle calculates its 30% commission on the amount paid online, including when the family makes a down payment.',
    sections: [{
      title: 'LifeCycle admin commission example',
      text: 'If the family pays ₱10,000 online, LifeCycle receives ₱3,000 in commission and your shop earns ₱7,000.',
    }],
    action: 'View family payments',
    route: 'ShopPayments',
    params: { section: 'payments' },
  },
  {
    title: 'Cash bookings',
    icon: 'receipt-outline',
    answer: 'The family pays your shop directly. Check the service request for the amount to collect and whether it is a full payment or a down payment.',
    sections: [{
      title: 'Record the cash payment',
      text: 'Collect the agreed cash amount and give the family a receipt. Open the booking in Service Requests, enter the receipt number, and tap Record cash received to verify the payment and finalize the reserved commission.',
    }],
    action: 'Open Service Requests',
    route: 'ServiceRequestsInbox',
  },
  {
    title: 'Commission deductions',
    icon: 'calculator-outline',
    answer: 'When a family chooses cash, LifeCycle immediately reserves 30% of the amount due from your prepaid commission balance. Recording the receipt finalizes the same deduction.',
    sections: [
      { title: 'Full cash payment', text: 'With ₱5,000 in prepaid credit, a ₱10,000 cash payment reserves ₱3,000 and leaves ₱2,000 available. Recording the receipt keeps your available credit at ₱2,000 because the commission was already reserved.' },
      { title: 'Cash down payment', text: 'With ₱5,000 in prepaid credit, a ₱4,000 down payment reserves ₱1,200 and leaves ₱3,800 available. On a ₱10,000 booking, the family still owes ₱6,000.' },
      { title: 'Find a deduction', text: 'Open Withdrawals, tap Deductions, and select a completed entry to check its amount and cash receipt number. Open LifeCycle Payments to see the prepaid credit available for new cash bookings.' },
      { title: 'When your credit is too low', text: 'If the commission is ₱3,000 and your prepaid credit is ₱2,500, you are ₱500 short. The family can choose another available payment method. Contact LifeCycle for top-up instructions. Credit is added after the transfer is verified.' },
      { title: 'When an unpaid cash booking is canceled', text: 'The reserved commission returns to your prepaid balance. In the full-payment example, a cancellation brings your available credit back to ₱5,000 if there were no other transactions.' },
    ],
    action: 'Open withdrawals and deductions',
    route: 'ShopPayments',
    params: { section: 'withdrawals' },
  },
  {
    title: 'Balance and withdrawals',
    icon: 'cash-outline',
    answer: 'Your available balance shows eligible online earnings after LifeCycle’s commission and withdrawals that are processing or complete.',
    sections: [
      {
        title: '1. Open Withdrawals',
        text: 'Open the Shop Center menu and tap Withdrawals under Finance.',
        screenshot: {
          source: require('../../../assets/Shop Center Guides and FAQs/Mobile_STEPS/Mobile_Withdrawal_Step1.png'),
          label: 'Mobile Shop Center menu with Withdrawals highlighted under Finance.',
        },
      },
      {
        title: '2. Tap Withdraw',
        text: 'Tap Withdraw next to Add. Enter an amount up to the available balance or tap Max. Review the verified bank account and amount before confirming. Use Add to set up a bank account.',
        screenshot: {
          source: require('../../../assets/Shop Center Guides and FAQs/Mobile_STEPS/Mobile_withdrawal_Step2.png'),
          label: 'Mobile payout account with the Add and Withdraw buttons highlighted.',
        },
      },
      { title: 'Track your transfer', text: 'Tap Withdrawal in the history filters and select the transfer. It stays in progress until the provider reports success and an admin confirms it. Failed, canceled, or reversed amounts return to the available balance.' },
      { title: 'Daily withdrawal limit', text: 'Each shop can submit one withdrawal per Philippine calendar day, up to ₱100,000 or the shop’s available balance, whichever is lower. A submitted request uses that day’s slot even if the transfer fails.' },
    ],
    action: 'View withdrawals',
    route: 'ShopPayments',
    params: { section: 'withdrawals' },
  },
  {
    title: 'Set up a withdrawal account',
    icon: 'business-outline',
    answer: 'Open Withdrawals from the Shop Center menu and tap Add to create a payout method.',
    sections: [{
      title: 'Enter and save your bank details',
      text: 'Enter the name registered with your bank, select the bank, and fill in the account number and email. Confirm your details, then tap Save payout method. An admin verifies the account before you can use it for withdrawals.',
      screenshot: {
        source: require('../../../assets/Shop Center Guides and FAQs/Mobile_STEPS/Mobile_Withdrawal_Step3.png'),
        label: 'Mobile payout setup form with the bank details, confirmation checkbox, and Save payout method button highlighted.',
      },
    }],
    action: 'Open Withdrawals to add an account',
    route: 'ShopPayments',
    params: { section: 'withdrawals' },
  },
  {
    title: 'Shop subscription',
    icon: 'card-outline',
    answer: 'LifeCycle Payments shows your subscription fee, expiry date, and receipts. Renew an expired subscription before taking the shop live again.',
    action: 'View subscription',
    route: 'LifeCyclePayments',
  },
];

export default function FuneralShopHelpScreen({ navigation, route }: any) {
  const isCustomerGuide = route?.name === 'CustomerGuides';
  const [openTopic, setOpenTopic] = useState<number | null>(isCustomerGuide ? null : 0);

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <AppBackButton onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate(isCustomerGuide ? 'ProfileMain' : 'ShopCenter')} />
        <Text accessibilityRole="header" style={styles.title}>Guides &amp; FAQs</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.intro}>
          <Text accessibilityRole="header" style={styles.introTitle}>{isCustomerGuide ? 'Customer guides' : 'Shop Center guides'}</Text>
          <Text style={styles.body}>{isCustomerGuide ? 'Learn how to request funeral services and custom caskets, then track updates from the shop.' : 'Find guides on service requests, payments, commission deductions, and withdrawals.'}</Text>
        </View>

        <View style={styles.list}>
          {(isCustomerGuide ? customerTopics : shopTopics).map((topic, index) => {
            const expanded = openTopic === index;
            return (
              <View key={topic.title} style={[styles.topic, index > 0 && styles.divider]}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
                  onPress={() => setOpenTopic(expanded ? null : index)} style={styles.topicRow}>
                  <View style={styles.topicIcon}><Ionicons name={topic.icon} size={20} color="#2d5f4b" /></View>
                  <Text style={styles.topicTitle}>{topic.title}</Text>
                  <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={17} color="#50675c" />
                </Pressable>
                {expanded && (
                  <View style={styles.answer}>
                    <Text style={styles.body}>{topic.answer}</Text>
                    {topic.sections?.map(section => (
                      <View key={section.title} style={styles.example}>
                        <Text accessibilityRole="header" style={styles.topicTitle}>{section.title}</Text>
                        <Text style={styles.body}>{section.text}</Text>
                        {section.screenshot && (
                          <View style={styles.screenshotFrame}>
                            <Image
                              source={section.screenshot.source}
                              style={styles.screenshot}
                              resizeMode="contain"
                              accessible
                              accessibilityLabel={section.screenshot.label}
                            />
                          </View>
                        )}
                      </View>
                    ))}
                    <Pressable accessibilityRole="button" style={styles.action}
                      onPress={() => navigation.navigate(topic.route, topic.params)}>
                      <Text style={styles.actionText}>{topic.action}</Text>
                      <Ionicons name="arrow-forward" size={16} color="#2d5f4b" />
                    </Pressable>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f4f6f2' },
  header: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  title: { fontSize: 20, fontWeight: '800', color: '#22312d', flexShrink: 1 },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24, gap: 16 },
  intro: { gap: 6 },
  introTitle: { fontSize: 24, fontWeight: '800', color: '#22312d' },
  body: { fontSize: 14, lineHeight: 21, color: '#465c52' },
  list: { borderRadius: 20, borderWidth: 1, borderColor: '#dfe7df', backgroundColor: '#fff' },
  topic: { paddingHorizontal: 14 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#dce5de' },
  topicRow: { minHeight: 64, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 10 },
  topicIcon: { width: 38, height: 38, borderRadius: 13, backgroundColor: '#eaf2eb', alignItems: 'center', justifyContent: 'center' },
  topicTitle: { flexShrink: 1, fontSize: 15, fontWeight: '700', color: '#253a32' },
  answer: { paddingBottom: 10, gap: 8 },
  example: { padding: 12, gap: 4, borderRadius: 12, backgroundColor: '#f1f5ef' },
  screenshotFrame: { alignSelf: 'center', width: '100%', maxWidth: 345, aspectRatio: 345 / 767, marginTop: 8, borderRadius: 10, backgroundColor: '#fff', overflow: 'hidden' },
  screenshot: { width: '100%', height: '100%' },
  action: { alignSelf: 'flex-start', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  actionText: { flexShrink: 1, fontSize: 14, fontWeight: '700', color: '#2d5f4b' },
});
