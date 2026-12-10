import {
  type ComponentProps,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Alert,
  type DimensionValue,
  Image,
  Linking,
  Modal,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type ScrollViewInstance,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "@/utils/permissionImagePicker";
import { useFocusEffect } from "@react-navigation/native";
import { useAttentionArea } from "@/providers/NotificationAttentionProvider";
import { AppBackButton } from "@/components";
import DeathCertificateRequestCard from "@/components/DeathCertificateRequestCard";
import RemainingBalancePaymentCard from "@/components/RemainingBalancePaymentCard";
import ShopCashServiceBooking from "@/components/ShopCashServiceBooking";
import { syncServiceXenditCheckout } from "@/services/serviceXendit";
import { requestShopSaleWithdrawal } from "@/services/shopPayout";
import { getShopWithdrawalStatusLabel, SHOP_DAILY_WITHDRAWAL_LIMIT, withdrawalUsesBalance } from "../../../shared/shopWithdrawalBalance";
import { formatServiceVat, SERVICE_VAT_HELP, SERVICE_VAT_LABEL, type ServiceVatAmount } from "../../../shared/serviceRequestVat";
import { supabase } from "@/services/supabaseClient";
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { auth, uploadCertificate } from "@/services";
import { acceptFuneralServiceRequest, completeFuneralServiceRequest, getServiceProductForReview, hasCatalogReviewTarget, isNewShopRequest, markShopRequestViewed, type ShopRequestViewState } from '@/utils/serviceRequestFlow';
import { hapticMedium, hapticSuccess } from "@/utils/haptics";
import {
  paymentSubmissionErrorMessage,
  validatePaymentSubmission,
} from '@/utils/paymentValidation';
import {
  EMPTY_SERVICE_PREPARATION_CHECKLIST,
  getServicePreparationChecklist,
  saveServicePreparationChecklist,
  type ServicePreparationChecklist,
} from '@/utils/servicePreparationChecklist';
import { formatServiceDate, formatServiceTime } from "@/utils/serviceRequestSchedule";
import { getProfileImageSource } from "@/utils/defaultProfileImage";
import { useConfirmation } from '@/providers/ConfirmationProvider';

type FuneralServiceRequest = ShopRequestViewState & {
  id: string;
  requesterId: string;
  shopId: string;
  shopName: string;
  productId: string;
  productName: string;
  productPrice?: string;
  paymentOption?: "pending" | "full" | "downpayment" | null;
  productFullPrice?: number | string | null;
  serviceVatAmount?: ServiceVatAmount;
  downpaymentAmountSnapshot?: number | string | null;
  downpaymentPercentageSnapshot?: number | string | null;
  remainingBalance?: number | string | null;
  productImageUrl?: string | null;
  variationName?: string | null;
  packageItems?: string[] | null;
  requestType?: string;
  customDesignNotes?: string | null;
  memorialPhotoUrl?: string | null;
  referencePhotoUrl?: string | null;
  deceasedFullName: string;
  deceasedDateOfBirth?: string;
  deceasedDateOfPassing?: any;
  deceasedAge?: number | null;
  tributeMessage: string;
  familyCoordinatorName: string;
  wakeAddress: string;
  churchName?: string | null;
  cemeteryName?: string | null;
  wakeStartDate?: string | null;
  wakeEndDate?: string | null;
  burialTime?: string | null;
  pickupAddress: string;
  contactNumber: string;
  shopContactNumber?: string | null;
  shopAddress?: string | null;
  status: string;
  paymentAmount?: number | string | null;
  paymentProvider?: string;
  providerCheckoutId?: string | null;
  providerPaymentMethod?: string | null;
  providerPaymentCompletedAt?: any;
  paymentPayerName?: string | null;
  paymentGcashName?: string | null;
  paymentGcashNumber?: string | null;
  paymentReferenceNumber?: string | null;
  paymentProofImageUrl?: string | null;
  paymentSubmittedAt?: any;
  paymentVerifiedAt?: any;
  cashBookingStatus?: "reserved" | "collected" | null;
  paymentRejectionReason?: string | null;
  payoutId?: string | null;
  payoutStatus?: string | null;
  payoutAmount?: number | null;
  shopNetAmount?: number | null;
  payoutCompletedAt?: any;
  payoutFailureCode?: string | null;
  completionProofImageUrl?: string | null;
  shopMarkedCompletedAt?: any;
  completionProofSeenAt?: any;
  completedAt?: any;
  createdAt?: any;
  acceptedAt?: any;
  declinedAt?: any;
  cancelledAt?: any;
};

type PaymentSubmissionForm = {
  senderName: string;
  gcashName: string;
  gcashNumber: string;
  referenceNumber: string;
  proofImageUrl: string | null;
};

type ContactProfile = {
  name?: string | null;
  photoURL?: string | null;
  gender?: string | null;
  isShop?: boolean;
};

const EMPTY_PAYMENT_FORM: PaymentSubmissionForm = {
  senderName: "",
  gcashName: "",
  gcashNumber: "",
  referenceNumber: "",
  proofImageUrl: null,
};

const isCancellable = (status: string) =>
  ["pending_shop_acceptance", "accepted_by_shop", "awaiting_payment"].includes(
    String(status || "").toLowerCase()
  );

const hasPaymentSetup = (request: FuneralServiceRequest) =>
  Number(request.paymentAmount) > 0;

const isCustomCasketRequest = (request: FuneralServiceRequest) =>
  request.requestType === "custom_casket" || request.productId === "custom_casket_design";

const parseCustomCasketPrice = (value: string) => {
  const amount = Number(value.replace(/[^\d.]/g, ""));
  return Number.isFinite(amount) ? amount : 0;
};

const getStatusMeta = (status: string, paymentOption: string | null | undefined, requesterView: boolean) => {
  const normalized = String(status || "").toLowerCase();
  const isDownpayment = String(paymentOption || "").toLowerCase() === "downpayment";
  if (normalized === "accepted_by_shop") {
    return {
      label: requesterView ? "Accepted by Shop" : "Accepted",
      background: "#e7f5ec",
      text: "#166534",
      icon: "checkmark-circle-outline" as IoniconName,
      message: "The shop accepted this request and is preparing its payment details.",
      shopMessage: "You accepted this request. The secure casket checkout will use its saved order price.",
    };
  }
  if (normalized === "awaiting_payment") {
    return {
      label: "Awaiting Payment",
      background: "#e0eefa",
      text: "#1c4f7e",
      icon: "wallet-outline" as IoniconName,
      message: "Choose how to pay in your booking.",
      shopMessage: "Waiting for the family to choose a payment method.",
    };
  }
  if (normalized === "payment_submitted") {
    const paymentLabel = isDownpayment ? "Downpayment" : "Payment";
    return {
      label: `${paymentLabel} ${requesterView ? "Under Review" : "Submitted"}`,
      background: "#e0eefa",
      text: "#1c4f7e",
      icon: "receipt-outline" as IoniconName,
      message: "Your payment proof is being reviewed by the shop.",
      shopMessage: "Payment proof is ready for review. Verify its details before accepting it.",
    };
  }
  if (normalized === "paid_waiting_for_split") {
    return {
      label: isDownpayment ? "Downpayment Confirmed" : "Payment Confirmed",
      background: "#fef3c7",
      text: "#86654a",
      icon: "wallet-outline" as IoniconName,
      message: "Payment received. The order is confirmed, and the shop can withdraw its 70% share.",
      shopMessage: "Payment received. Your 70% share is available to withdraw when you are ready.",
    };
  }
  if (normalized === "commission_failed") {
    return {
      label: "Payout Review",
      background: "#fde8e8",
      text: "#991b1b",
      icon: "warning-outline" as IoniconName,
      message: "Payment was received, but the shop payout needs administrator review.",
      shopMessage: "Payment was received, but the 70% payout encountered an issue. An administrator will review.",
    };
  }
  if (normalized === "payment_verified") {
    return {
      label: isDownpayment ? "Downpayment Confirmed" : "Payment Confirmed",
      background: "#e7f5ec",
      text: "#166534",
      icon: "shield-checkmark-outline" as IoniconName,
      message: isDownpayment
        ? "The shop confirmed your downpayment and is preparing the service."
        : "The shop confirmed your payment and is preparing the service.",
      shopMessage: isDownpayment
        ? "Downpayment is confirmed. Complete the service and attach delivery proof when it is ready."
        : "Payment is verified. Complete the service and attach delivery proof when it is ready.",
    };
  }
  if (normalized === "awaiting_customer_confirmation") {
    return {
      label: requesterView ? "Awaiting Your Confirmation" : "Awaiting Family Confirmation",
      background: "#fef3c7",
      text: "#86654a",
      icon: "hourglass-outline" as IoniconName,
      message: "The shop has delivered and attached a completion proof. Review the photo and mark the request as done.",
      shopMessage: "Delivery proof was submitted. Waiting for the family to confirm completion.",
    };
  }
  if (normalized === "completed") {
    return {
      label: "Completed",
      background: "#14532d",
      text: "#ffffff",
      icon: "checkmark-done-circle-outline" as IoniconName,
      message: "This service request has been completed.",
      shopMessage: "The family confirmed that this service request is complete.",
    };
  }
  if (normalized === "declined_by_shop") {
    return {
      label: "Declined",
      background: "#fde8e8",
      text: "#991b1b",
      icon: "close-circle-outline" as IoniconName,
      message: "The shop declined this service request.",
      shopMessage: "This request was declined and no further action is needed.",
    };
  }
  if (normalized === "cancelled" || normalized === "cancelled_by_requester") {
    return {
      label: "Cancelled",
      background: "#eef1ec",
      text: "#4c5b57",
      icon: "ban-outline" as IoniconName,
      message: normalized === "cancelled_by_requester" ? "You cancelled this service request." : "This service request was cancelled.",
      shopMessage: normalized === "cancelled_by_requester" ? "The family cancelled this service request." : "This service request was cancelled.",
    };
  }
  return {
    label: requesterView ? "Waiting for Shop" : "Needs Response",
    background: "#fef3c7",
    text: "#86654a",
    icon: "time-outline" as IoniconName,
    message: "The request is waiting for the shop to accept or decline it.",
    shopMessage: "This new request is waiting for your review.",
  };
};

const formatTimestamp = (value: any) => {
  const date = value?.toDate ? value.toDate() : value ? new Date(value) : null;
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "Just now";
  return date.toLocaleString(undefined, { hour12: true });
};

type IoniconName = ComponentProps<typeof Ionicons>["name"];

const formatCurrency = (value: number | string | null | undefined) => {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0
    ? "\u20B1" + amount.toLocaleString("en-PH")
    : "Not set";
};

const formatPaymentMethodLabel = (request: FuneralServiceRequest) => {
  const code = String(request.providerPaymentMethod || "").trim().toUpperCase();
  const map: Record<string, string> = {
    PH_GCASH: "GCash",
    GCASH: "GCash",
    PH_MAYA: "Maya",
    PAYMAYA: "Maya",
    MAYA: "Maya",
    PH_BDO: "BDO",
    BDO: "BDO",
    PH_BPI: "BPI",
    BPI: "BPI",
    PH_METROBANK: "Metrobank",
    METROBANK: "Metrobank",
    PH_LANDBANK: "Landbank",
    LANDBANK: "Landbank",
    PH_CHINABANK: "Chinabank",
    CHINABANK: "Chinabank",
    PH_UBP: "UnionBank",
    UBP: "UnionBank",
    PH_RCBC: "RCBC",
    RCBC: "RCBC",
    PH_PNB: "PNB",
    PNB: "PNB",
    CARDS: "Cards (Visa, Mastercard, JCB)",
    CARD: "Cards (Visa, Mastercard, JCB)",
    CREDIT_CARD: "Cards (Visa, Mastercard, JCB)",
  };
  if (code) return map[code] || code.replace(/^PH_/, "").replace(/_/g, " ");
  if (request.paymentGcashNumber || request.paymentGcashName) return "GCash";
  if (request.paymentProvider === "xendit") return "Online";
  return "";
};

const formatPaymentType = (request: FuneralServiceRequest) => {
  const optionLabel =
    request.paymentOption === "downpayment"
      ? "Downpayment"
      : request.paymentOption === "full"
        ? "Full payment"
        : "Online payment";
  const methodLabel = formatPaymentMethodLabel(request);
  return methodLabel ? `${optionLabel} · ${methodLabel}` : optionLabel;
};

function DetailCard({
  icon,
  title,
  subtitle,
  children,
  defaultOpen = false,
}: {
  icon: IoniconName;
  title: string;
  subtitle?: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <View style={styles.detailCard}>
      <TouchableOpacity
        style={[styles.detailCardHeader, open ? styles.detailCardHeaderOpen : null]}
        onPress={() => setOpen((current) => !current)}
        accessibilityRole="button"
        accessibilityLabel={`${open ? "Hide" : "Show"} ${title}`}
        accessibilityState={{ expanded: open }}
      >
        <View style={styles.detailCardIcon}>
          <Ionicons name={icon} size={19} color="#846a4f" />
        </View>
        <View style={styles.detailCardHeading}>
          <Text style={styles.detailCardTitle}>{title}</Text>
          {subtitle ? <Text style={styles.detailCardSubtitle}>{subtitle}</Text> : null}
        </View>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={19} color="#6f7b76" />
      </TouchableOpacity>
      {open ? <View style={styles.detailCardBody}>{children}</View> : null}
    </View>
  );
}

function InfoRow({
  icon,
  label,
  value,
  emphasize = false,
}: {
  icon: IoniconName;
  label: string;
  value: ReactNode;
  emphasize?: boolean;
}) {
  return (
    <View style={styles.infoRow}>
      <Ionicons name={icon} size={18} color="#7c8a84" style={styles.infoRowIcon} />
      <View style={styles.infoRowCopy}>
        <Text style={styles.infoRowLabel}>{label}</Text>
        <Text style={[styles.infoRowValue, emphasize ? styles.infoRowValueStrong : null]}>{value}</Text>
      </View>
    </View>
  );
}

function TimelineItem({
  label,
  value,
  active,
  last,
}: {
  label: string;
  value: string;
  active?: boolean;
  last?: boolean;
}) {
  return (
    <View style={styles.timelineItem}>
      <View style={styles.timelineRail}>
        <View style={[styles.timelineDot, active ? styles.timelineDotActive : null]}>
          <Ionicons name={active ? "checkmark" : "ellipse"} size={active ? 12 : 6} color="#ffffff" />
        </View>
        {!last ? <View style={styles.timelineLine} /> : null}
      </View>
      <View style={styles.timelineCopy}>
        <Text style={styles.timelineLabel}>{label}</Text>
        <Text style={styles.timelineValue}>{value}</Text>
      </View>
    </View>
  );
}

const REQUEST_PROGRESS_STAGES: { label: string; icon: IoniconName }[] = [
  { label: "Request", icon: "document-text-outline" },
  { label: "Accepted", icon: "hand-left-outline" },
  { label: "Payment", icon: "wallet-outline" },
  { label: "Delivery", icon: "car-outline" },
  { label: "Complete", icon: "checkmark-done-outline" },
];

const getRequestProgressIndex = (status: string) => {
  switch (String(status || "").toLowerCase()) {
    case "accepted_by_shop":
      return 1;
    case "awaiting_payment":
    case "payment_submitted":
      return 2;
    case "paid_waiting_for_split":
    case "payment_verified":
    case "awaiting_customer_confirmation":
      return 3;
    case "completed":
      return 4;
    default:
      return 0;
  }
};

function RequestProgressStepper({ status }: { status: string }) {
  const normalized = String(status || "").toLowerCase();
  const stopped = ["declined_by_shop", "cancelled_by_requester"].includes(normalized);
  const activeIndex = getRequestProgressIndex(normalized);

  return (
    <View style={styles.progressCard}>
      <View style={styles.progressHeader}>
        <View>
          <Text style={styles.progressTitle}>Current stage</Text>
        </View>
        <View style={styles.progressCountBadge}>
          <Text style={styles.progressCountText}>
            {stopped ? "Closed" : "Step " + (activeIndex + 1) + " of " + REQUEST_PROGRESS_STAGES.length}
          </Text>
        </View>
      </View>
      <View style={styles.progressStages}>
        {REQUEST_PROGRESS_STAGES.map((stage, index) => {
          const completed = !stopped && (index < activeIndex || normalized === "completed");
          const current = !stopped && index === activeIndex && normalized !== "completed";
          return (
            <View style={styles.progressStage} key={stage.label}>
              {index < REQUEST_PROGRESS_STAGES.length - 1 ? (
                <View style={[styles.progressConnector, completed ? styles.progressConnectorActive : null]} />
              ) : null}
              <View
                style={[
                  styles.progressNode,
                  completed ? styles.progressNodeComplete : null,
                  current ? styles.progressNodeCurrent : null,
                  stopped && index === 0 ? styles.progressNodeStopped : null,
                ]}
              >
                <Ionicons
                  name={completed ? "checkmark" : stopped && index === 0 ? "close" : stage.icon}
                  size={completed ? 15 : 14}
                  color={completed || current || (stopped && index === 0) ? "#ffffff" : "#929c98"}
                />
              </View>
              <Text
                numberOfLines={1}
                style={[
                  styles.progressStageLabel,
                  completed || current ? styles.progressStageLabelActive : null,
                ]}
              >
                {stage.label}
              </Text>
            </View>
          );
        })}
      </View>
      {stopped ? (
        <View style={styles.progressStoppedNotice}>
          <Ionicons name="information-circle-outline" size={17} color="#9b403b" />
          <Text style={styles.progressStoppedText}>
            This request journey ended before completion.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

type PreparationChecklistKey = keyof ServicePreparationChecklist;

const SHOP_PREPARATION_ITEMS: {
  key: PreparationChecklistKey;
  label: string;
  description: string;
  icon: IoniconName;
}[] = [
  {
    key: "details_confirmed",
    label: "Confirm service details",
    description: "Review the selected item, variation, and memorial information.",
    icon: "reader-outline",
  },
  {
    key: "family_contacted",
    label: "Contact the family",
    description: "Confirm the coordinator's contact number and availability.",
    icon: "call-outline",
  },
  {
    key: "item_prepared",
    label: "Prepare requested item",
    description: "Prepare the casket or custom design requested by the family.",
    icon: "construct-outline",
  },
  {
    key: "schedule_confirmed",
    label: "Confirm the schedule",
    description: "Double-check wake dates, burial time, and pickup address.",
    icon: "calendar-outline",
  },
  {
    key: "delivery_scheduled",
    label: "Schedule delivery",
    description: "Assign the final delivery or service fulfilment schedule.",
    icon: "car-outline",
  },
];

function PhotoFrame({
  uri,
  ratio,
  fallbackHeight,
  wrapperStyle,
  onPress,
}: {
  uri: string;
  ratio?: number;
  fallbackHeight: number;
  wrapperStyle?: object;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      activeOpacity={0.94}
      onPress={onPress}
      style={[
        styles.photoFrame,
        ratio ? styles.photoFrameNatural : { height: fallbackHeight },
        wrapperStyle,
      ]}
    >
      <Image
        source={{ uri }}
        style={[
          styles.photoImage,
          ratio ? { aspectRatio: ratio, maxHeight: 360 } : { height: fallbackHeight },
        ]}
        resizeMode={ratio ? "contain" : "cover"}
      />
    </TouchableOpacity>
  );
}

export default function FuneralServiceRequestDetailsScreen({ navigation, route }: any) {
  const showConfirmation = useConfirmation();
  const insets = useSafeAreaInsets();
  const initialRequest = route.params?.request as FuneralServiceRequest;
  const requesterView = Boolean(route.params?.requesterView);
  const focusPaymentOnOpen = Boolean(route.params?.focusPayment);
  const [request, setRequest] = useState<FuneralServiceRequest>(initialRequest);
  const { forRecord, markRead } = useAttentionArea("MyServiceRequests");
  const { forRecord: paymentUpdatesForRecord } = useAttentionArea("UserPayments");
  const unreadIds = [...forRecord(request.id), ...paymentUpdatesForRecord(request.id)].map(item => item.id).join(",");
  useFocusEffect(useCallback(() => {
    if (requesterView && unreadIds) void markRead(unreadIds.split(",")).catch(() => {});
  }, [markRead, requesterView, unreadIds]));
  const isRequestOwner = requesterView && request.requesterId === auth.currentUser?.uid;
  const [updatingRequestId, setUpdatingRequestId] = useState<string | null>(null);
  const [withdrawingPayout, setWithdrawingPayout] = useState(false);
  const [customPrice, setCustomPrice] = useState(() =>
    Number(initialRequest.paymentAmount) > 0 ? String(initialRequest.paymentAmount) : ""
  );
  const [vatDraft, setVatDraft] = useState<{ requestId: string; value: string }>();

  const [paymentForm, setPaymentForm] = useState<PaymentSubmissionForm>(EMPTY_PAYMENT_FORM);
  const [uploadingProof, setUploadingProof] = useState(false);
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [paymentExpanded, setPaymentExpanded] = useState(
    focusPaymentOnOpen ||
      ["awaiting_payment", "payment_submitted"].includes(String(initialRequest.status || "").toLowerCase()) ||
      (initialRequest.paymentOption === "downpayment" && Number(initialRequest.remainingBalance) > 0)
  );
  const [paymentSuccessRequest, setPaymentSuccessRequest] = useState<FuneralServiceRequest | null>(null);
  const [completionProofUrl, setCompletionProofUrl] = useState<string | null>(initialRequest.completionProofImageUrl || null);
  const [contactProfile, setContactProfile] = useState<ContactProfile | null>(null);
  const [uploadingCompletionProof, setUploadingCompletionProof] = useState(false);
  const [rejectReasonVisible, setRejectReasonVisible] = useState(false);
  const [rejectReasonRequest, setRejectReasonRequest] = useState<FuneralServiceRequest | null>(null);
  const [rejectReasonText, setRejectReasonText] = useState("");
  const [rejectingPayment, setRejectingPayment] = useState(false);
  const [shopChecklist, setShopChecklist] = useState<ServicePreparationChecklist>({
    ...EMPTY_SERVICE_PREPARATION_CHECKLIST,
  });
  const [checklistLoading, setChecklistLoading] = useState(!requesterView);
  const [checklistSavingKey, setChecklistSavingKey] = useState<PreparationChecklistKey | null>(null);
  const [checklistError, setChecklistError] = useState<string | null>(null);
  const scrollViewRef = useRef<ScrollViewInstance>(null);
  const paymentSectionY = useRef(0);
  const paymentFocusHandledRef = useRef(false);
  const actionSectionY = useRef(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void (async () => {
        if (
          String(request.status || "").toLowerCase() === "awaiting_payment" &&
          (request.paymentProvider === "xendit" || Boolean(request.providerCheckoutId))
        ) {
          try {
            await syncServiceXenditCheckout(request.id);
          } catch {
            // ignore error and proceed to query
          }
        }
        const { data, error } = await supabase
          .from("funeral_service_requests")
          .select("*")
          .eq("id", request.id)
          .maybeSingle();
        if (!active || error || !data) return;
        const latest = data as FuneralServiceRequest;
        setRequest(latest);
        setCustomPrice((current) => current || (Number(latest.paymentAmount) > 0 ? String(latest.paymentAmount) : ""));
        setCompletionProofUrl(latest.completionProofImageUrl || null);
        const shopId = auth.currentUser?.uid;
        if (!requesterView && shopId && latest.shopId === shopId && isNewShopRequest(latest)) {
          void markShopRequestViewed(latest.id, shopId).catch(error => console.warn('Could not mark request as viewed:', error));
        }
      })();
      return () => {
        active = false;
      };
    }, [request.id, request.paymentProvider, request.providerCheckoutId, request.status, requesterView])
  );

  useRealtimeRefresh([{ table: 'funeral_service_requests', filter: `id=eq.${request.id}` }], async () => {
    const { data, error } = await supabase.from('funeral_service_requests').select('*').eq('id', request.id).maybeSingle();
    if (error || !data) return;
    const latest = data as FuneralServiceRequest;
    setRequest(current => current.id === latest.id ? latest : current);
    setCompletionProofUrl(latest.completionProofImageUrl || null);
  }, Boolean(request.id));

  const confirmShopWithdrawal = useCallback(() => {
    const user = auth.currentUser;
    if (!user || requesterView || request.shopId !== user.uid || withdrawingPayout) return;
    const status = String(request.status || "").toLowerCase();
    const isPaid =
      ["payment_verified", "awaiting_customer_confirmation", "completed"].includes(status) ||
      Boolean(request.paymentVerifiedAt) ||
      Boolean(request.providerPaymentCompletedAt);
    const isXendit =
      request.paymentProvider === "xendit" ||
      Boolean(request.providerPaymentCompletedAt) ||
      Boolean(request.providerCheckoutId);
    if (!isXendit || !isPaid) {
      Alert.alert("Withdrawal unavailable", "Only a verified Xendit service payment can be withdrawn here.");
      return;
    }

    const explicitAmount = Number(request.shopNetAmount || request.payoutAmount || 0);
    const isDownpayment = String(request.paymentOption || "").toLowerCase() === "downpayment";
    const grossPaid = Number(
      request.paymentAmount ||
        (isDownpayment ? request.downpaymentAmountSnapshot : (request.productFullPrice ?? request.productPrice)) ||
        0
    );
    const amount = explicitAmount > 0 ? explicitAmount : Math.round(grossPaid * 0.7 * 100) / 100;
    if (amount > SHOP_DAILY_WITHDRAWAL_LIMIT) {
      Alert.alert("Amount exceeds the daily limit", "Open Shop Center Withdrawals to request an amount up to ₱100,000.");
      return;
    }
    showConfirmation(
      "Withdraw this sale?",
      `Request an Xendit test withdrawal of ${formatCurrency(amount)} (your 70% share) to your verified payout account.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Withdraw",
          onPress: async () => {
            setWithdrawingPayout(true);
            try {
              const result = await requestShopSaleWithdrawal(request.id);
              const { data: latest } = await supabase
                .from("funeral_service_requests")
                .select("*")
                .eq("id", request.id)
                .maybeSingle();
              if (latest) setRequest(latest as FuneralServiceRequest);
              const released = !withdrawalUsesBalance(result.payoutStatus);
              if (!released) hapticSuccess();
              Alert.alert(
                released ? "Withdrawal did not go through" : result.alreadyInitiated ? "Withdrawal already recorded" : "Withdrawal requested",
                result.alreadyInitiated || released
                  ? `Withdrawal status: ${getShopWithdrawalStatusLabel(result.payoutStatus)}.`
                  : "Track the transfer and admin confirmation in Shop Center Withdrawals."
              );
            } catch (error: any) {
              Alert.alert("Withdrawal not completed", error?.message || "Please refresh and try again.");
            } finally {
              setWithdrawingPayout(false);
            }
          },
        },
      ]
    );
  }, [showConfirmation, request, requesterView, withdrawingPayout]);

  useEffect(() => {
    let active = true;
    const loadContactProfile = async () => {
      const contactId = requesterView ? request.shopId : request.requesterId;
      if (!contactId) {
        setContactProfile(null);
        return;
      }
      const { data } = requesterView
        ? await supabase.from("funeral_shops").select("shopName, shopImageUrl").eq("id", contactId).maybeSingle()
        : await supabase.from("users").select("fullName, photoURL, gender").eq("id", contactId).maybeSingle();
      const profileData = data as any;
      if (!active) return;
      if (requesterView) {
        setContactProfile(profileData ? { name: profileData.shopName, photoURL: profileData.shopImageUrl, isShop: true } : null);
      } else {
        setContactProfile(profileData ? { name: profileData.fullName, photoURL: profileData.photoURL, gender: profileData.gender } : null);
      }
    };
    void loadContactProfile();
    return () => {
      active = false;
    };
  }, [request.requesterId, request.shopId, requesterView]);

  const scrollToSection = useCallback((position: number) => {
    scrollViewRef.current?.scrollTo({ y: Math.max(0, position - 12), animated: true });
  }, []);


  const loadShopChecklist = useCallback(async () => {
    if (requesterView) {
      setChecklistLoading(false);
      return;
    }
    setChecklistLoading(true);
    setChecklistError(null);
    try {
      setShopChecklist(await getServicePreparationChecklist(request.id));
    } catch (error: any) {
      console.warn('Unable to load the shop preparation checklist:', error);
      setChecklistError(error?.message || 'Unable to load the preparation checklist.');
    } finally {
      setChecklistLoading(false);
    }
  }, [request.id, requesterView]);

  useEffect(() => {
    void loadShopChecklist();
  }, [loadShopChecklist]);

  const toggleShopChecklistItem = useCallback(
    async (key: PreparationChecklistKey) => {
      if (requesterView || checklistSavingKey) return;
      const previous = shopChecklist;
      const next = { ...previous, [key]: !previous[key] };
      setShopChecklist(next);
      setChecklistSavingKey(key);
      setChecklistError(null);
      hapticMedium();
      try {
        setShopChecklist(await saveServicePreparationChecklist(request.id, request.shopId, next));
      } catch (error: any) {
        setShopChecklist(previous);
        setChecklistError(error?.message || 'Unable to save the preparation checklist.');
        Alert.alert(
          'Checklist Not Saved',
          error?.message || 'Unable to save this checklist item. Please try again.'
        );
      } finally {
        setChecklistSavingKey(null);
      }
    },
    [checklistSavingKey, request.id, request.shopId, requesterView, shopChecklist]
  );


  const [photoViewerUrl, setPhotoViewerUrl] = useState<string | null>(null);
  const [photoRatios, setPhotoRatios] = useState<Record<string, number>>({});

  const registerPhotoRatio = useCallback((url: string) => {
    if (!url || photoRatios[url]) return;
    Image.getSize(
      url,
      (width, height) => {
        if (height > 0) {
          setPhotoRatios((current) => ({ ...current, [url]: width / height }));
        }
      },
      () => {}
    );
  }, [photoRatios]);

  useEffect(() => {
    const urls = [
      request.productImageUrl,
      request.memorialPhotoUrl,
      request.referencePhotoUrl,
      request.paymentProofImageUrl,
      request.completionProofImageUrl,
    ].filter((url): url is string => Boolean(url));
    urls.forEach(registerPhotoRatio);
  }, [request, registerPhotoRatio]);

  const requestIdRef = useRef(request.id);
  const markedSeenRef = useRef(false);
  useEffect(() => {
    const isAwaitingConfirmation =
      String(request.status || "").toLowerCase() === "awaiting_customer_confirmation";
    if (!isRequestOwner || !isAwaitingConfirmation || !request.completionProofImageUrl) return;
    if (markedSeenRef.current) return;
    if (request.completionProofSeenAt) return;
    markedSeenRef.current = true;
    void (async () => {
      const { error: updateError } = await supabase
        .from("funeral_service_requests")
        .update({ completionProofSeenAt: new Date().toISOString() })
        .eq("id", requestIdRef.current)
        .eq("status", "awaiting_customer_confirmation")
        .is("completionProofSeenAt", null);
      if (updateError) {
        console.warn("Failed to mark completion proof seen:", updateError);
        return;
      }
      const { error: notifyError } = await supabase
        .from("notifications")
        .update({ read: true })
        .eq("userId", auth.currentUser?.uid || "")
        .eq("type", "funeral_request_completed")
        .eq("data->>requestId", requestIdRef.current);
      if (notifyError) console.warn("Failed to mark notification read:", notifyError);
    })();
  }, [isRequestOwner, request.status, request.completionProofImageUrl, request.completionProofSeenAt]);

  const openPhoneLink = useCallback(async (mode: "call" | "sms", rawPhone: string | null | undefined) => {
    const phone = String(rawPhone || "").trim();
    if (!phone) {
      Alert.alert("Unavailable", mode === "call" ? "No contact number available for calling." : "No contact number available for SMS.");
      return;
    }

    try {
      await Linking.openURL(`${mode === "call" ? "tel" : "sms"}:${phone.replace(/\s+/g, "")}`);
    } catch {
      Alert.alert("Unavailable", mode === "call" ? "Call is not available on this device." : "SMS is not available on this device.");
    }
  }, []);

  const openContactChat = useCallback(() => {
    const otherUserId = String(requesterView ? request.shopId : request.requesterId || "").trim();
    if (!otherUserId) {
      Alert.alert("Chat unavailable", "This request does not have a linked account available to contact.");
      return;
    }
    navigation.navigate("Chat", {
      otherUserId,
      otherUserName: requesterView ? request.shopName || "Funeral shop" : request.familyCoordinatorName || "Family coordinator",
      shopId: request.shopId,
      requestId: request.id,
    });
  }, [navigation, request.familyCoordinatorName, request.id, request.requesterId, request.shopId, request.shopName, requesterView]);

  const pickPaymentProof = useCallback(async () => {
    const picker = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      quality: 0.7,
    });
    if (picker.canceled || !picker.assets[0]) return;

    setUploadingProof(true);
    try {
      const url = await uploadCertificate(picker.assets[0].uri);
      setPaymentForm((current) => ({ ...current, proofImageUrl: url }));
    } catch (error: any) {
      Alert.alert("Upload Failed", error?.message || "Failed to upload your proof of payment.");
    } finally {
      setUploadingProof(false);
    }
  }, []);

  const pickCompletionProof = useCallback(async () => {
    const picker = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      quality: 0.7,
    });
    if (picker.canceled || !picker.assets[0]) return;

    setUploadingCompletionProof(true);
    try {
      const url = await uploadCertificate(picker.assets[0].uri);
      setCompletionProofUrl(url);
    } catch (error: any) {
      Alert.alert("Upload Failed", error?.message || "Failed to upload your completion proof.");
    } finally {
      setUploadingCompletionProof(false);
    }
  }, []);

  const submitRequesterPayment = useCallback(async () => {
    const user = auth.currentUser;
    if (!user || submittingPayment) return;

    const validation = validatePaymentSubmission(paymentForm);
    if (!validation.value) {
      Alert.alert('Check Payment Details', validation.message || 'Complete all required payment fields.');
      return;
    }
    const { senderName, gcashName, gcashNumber, referenceNumber, proofImageUrl } = validation.value;

    setSubmittingPayment(true);
    try {
      const submittedAt = new Date().toISOString();
      const { data, error } = await supabase
        .from("funeral_service_requests")
        .update({
          status: "payment_submitted",
          paymentPayerName: senderName,
          paymentGcashName: gcashName,
          paymentGcashNumber: gcashNumber,
          paymentReferenceNumber: referenceNumber,
          paymentProofImageUrl: proofImageUrl,
          paymentSubmittedAt: submittedAt,
          paymentRejectionReason: null,
          updatedAt: submittedAt,
        })
        .eq("id", request.id)
        .eq("requesterId", user.uid)
        .eq("status", "awaiting_payment")
        .select("*")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("This request is no longer awaiting payment. Reopen it to see the latest status.");

      const submittedRequest = data as FuneralServiceRequest;
      setRequest(submittedRequest);
      setPaymentForm(EMPTY_PAYMENT_FORM);
      hapticSuccess();

      try {
        await supabase.from("notifications").insert({
          userId: request.shopId,
          type: "funeral_payment_submitted",
          title: "Payment Submitted",
          body: senderName + " submitted payment proof for " + (request.productName || "a service request") + ". Please verify it.",
          data: { requestId: request.id, requesterId: user.uid },
          read: false,
        });
      } catch (notificationError) {
        console.warn("Failed to create payment notification:", notificationError);
      }

      setPaymentSuccessRequest(submittedRequest);
    } catch (error: any) {
      Alert.alert('Payment Not Submitted', paymentSubmissionErrorMessage(error));
    } finally {
      setSubmittingPayment(false);
    }
  }, [paymentForm, request, submittingPayment]);

  const cancelRequesterRequest = useCallback(() => {
    const user = auth.currentUser;
    if (!user || updatingRequestId || !isCancellable(request.status)) return;

    showConfirmation("Cancel Request", "Are you sure you want to cancel this service request?", [
      { text: "Keep Request", style: "cancel" },
      {
        text: "Cancel Request",
        style: "destructive",
        onPress: async () => {
          setUpdatingRequestId(request.id);
          try {
            const cancelledAt = new Date().toISOString();
            const { data, error } = await supabase
              .from("funeral_service_requests")
              .update({
                status: "cancelled_by_requester",
                cancelledAt,
                updatedAt: cancelledAt,
              })
              .eq("id", request.id)
              .eq("requesterId", user.uid)
              .in("status", ["pending_shop_acceptance", "accepted_by_shop", "awaiting_payment"])
              .select("*")
              .maybeSingle();
            if (error) throw error;
            if (!data) throw new Error("This request can no longer be cancelled.");
            setRequest(data as FuneralServiceRequest);
            Alert.alert("Cancelled", "Your service request has been cancelled.");
          } catch (error: any) {
            Alert.alert("Error", error?.message || "Failed to cancel your request.");
          } finally {
            setUpdatingRequestId(null);
          }
        },
      },
    ]);
  }, [showConfirmation, request, updatingRequestId]);

  const updateRequestStatus = useCallback(
    async (requestItem: FuneralServiceRequest, nextStatus: "accepted_by_shop" | "declined_by_shop") => {
      const user = auth.currentUser;
      if (!user) return;

      setUpdatingRequestId(requestItem.id);
      try {
        let acceptedRequest: FuneralServiceRequest | null = null;
        if (nextStatus === "accepted_by_shop") {
          const customRequest = isCustomCasketRequest(requestItem);
          const enteredCustomPrice = parseCustomCasketPrice(customPrice);
          if (customRequest && enteredCustomPrice <= 0) {
            Alert.alert("Price required", "Enter the custom casket price before accepting. The price is saved only when you accept the request.");
            setUpdatingRequestId(null);
            return;
          }
          acceptedRequest = await acceptFuneralServiceRequest(
            requestItem.id,
            customRequest ? enteredCustomPrice : undefined,
            vatDraft?.requestId === requestItem.id ? vatDraft.value : undefined,
          ) as unknown as FuneralServiceRequest;
        } else {
          const respondedAt = new Date().toISOString();
          const { error: declineError } = await supabase.from("funeral_service_requests").update({
            status: "declined_by_shop",
            updatedAt: respondedAt,
            shopRespondedAt: respondedAt,
            acceptedAt: null,
            declinedAt: respondedAt,
            handledByShopId: user.uid,
          }).eq("id", requestItem.id).eq("status", "pending_shop_acceptance");
          if (declineError) throw declineError;
        }

        try {
          await supabase.from("notifications").insert({
            userId: requestItem.requesterId,
            type: nextStatus === "accepted_by_shop" ? "funeral_payment_ready" : "funeral_request_updated",
            title: nextStatus === "accepted_by_shop" ? "Request Accepted - Payment Ready" : "Request Declined",
            body:
              nextStatus === "accepted_by_shop"
                ? (requestItem.shopName || "The shop") + " accepted your request. Secure online checkout is ready in your request."
                : `${requestItem.shopName || "The shop"} declined your service request.`,
            data: {
              requestId: requestItem.id,
              shopId: user.uid,
            },
            read: false,
          });
        } catch (notificationError) {
          console.warn("Failed to create notification:", notificationError);
        }

        setRequest((current) =>
          current?.id === requestItem.id
            ? acceptedRequest || {
                ...current,
                status: nextStatus,
                declinedAt: new Date().toISOString(),
              }
            : current
        );
        Alert.alert(
          "Updated",
          nextStatus === "accepted_by_shop"
            ? "Request accepted. Secure online checkout is now available to the family."
            : "Request declined."
        );
      } catch (error: any) {
        Alert.alert("Error", error?.message || "Failed to update request.");
      } finally {
        setUpdatingRequestId(null);
      }
    },
    [customPrice, vatDraft]
  );

  const verifyPayment = useCallback(
    async (requestItem: FuneralServiceRequest) => {
      const user = auth.currentUser;
      if (!user) return;

      setUpdatingRequestId(requestItem.id);
      try {
        const { error: verifyError } = await supabase.from("funeral_service_requests").update({
          status: "payment_verified",
          paymentVerifiedAt: new Date().toISOString(),
          paymentRejectionReason: null,
          updatedAt: new Date().toISOString(),
        }).eq("id", requestItem.id).eq("status", "payment_submitted");
        if (verifyError) throw verifyError;

        setRequest((current) =>
          current?.id === requestItem.id
            ? { ...current, status: "payment_verified", paymentVerifiedAt: new Date().toISOString() }
            : current
        );
        Alert.alert("Verified", "Payment verified. You can now prepare the casket and mark the request as completed once delivered.");

        try {
          await supabase.from("notifications").insert({
            userId: requestItem.requesterId,
            type: "funeral_payment_verified",
            title: "Payment Verified",
            body: `${requestItem.shopName || "The shop"} confirmed your payment for "${requestItem.productName || "your request"}".`,
            data: { requestId: requestItem.id, shopId: user.uid },
            read: false,
          });
        } catch (notificationError) {
          console.warn("Failed to create notification:", notificationError);
        }
      } catch (error: any) {
        Alert.alert("Error", error?.message || "Failed to verify the payment.");
      } finally {
        setUpdatingRequestId(null);
      }
    },
    []
  );

  const openRejectReason = useCallback((requestItem: FuneralServiceRequest) => {
    setRejectReasonRequest(requestItem);
    setRejectReasonText("");
    setRejectReasonVisible(true);
  }, []);

  const closeRejectReason = useCallback(() => {
    if (rejectingPayment) return;
    setRejectReasonVisible(false);
    setRejectReasonRequest(null);
    setRejectReasonText("");
  }, [rejectingPayment]);

  const confirmRejectPayment = useCallback(
    async () => {
      const requestItem = rejectReasonRequest;
      const user = auth.currentUser;
      if (!requestItem || !user || rejectingPayment) return;

      const reason = rejectReasonText.trim();
      if (!reason) {
        Alert.alert("Reason Required", "Tell the family why the payment could not be verified.");
        return;
      }

      setRejectingPayment(true);
      try {
        const { error: rejectError } = await supabase.from("funeral_service_requests").update({
          status: "awaiting_payment",
          paymentVerifiedAt: null,
          paymentRejectionReason: reason,
          updatedAt: new Date().toISOString(),
        }).eq("id", requestItem.id).eq("status", "payment_submitted");
        if (rejectError) throw rejectError;

        setRequest((current) =>
          current?.id === requestItem.id
            ? {
                ...current,
                status: "awaiting_payment",
                paymentPayerName: null,
                paymentGcashName: null,
                paymentGcashNumber: null,
                paymentReferenceNumber: null,
                paymentProofImageUrl: null,
                paymentSubmittedAt: null,
                paymentVerifiedAt: null,
                paymentRejectionReason: reason,
              }
            : current
        );
        setRejectReasonVisible(false);
        setRejectReasonRequest(null);
        setRejectReasonText("");
        Alert.alert("Rejected", "The family will be asked to review and resubmit their payment.");

        try {
          await supabase.from("notifications").insert({
            userId: requestItem.requesterId,
            type: "funeral_payment_rejected",
            title: "Payment Needs Review",
            body: rejectReasonText.trim()
              ? `${requestItem.shopName || "The shop"} could not verify your payment: ${rejectReasonText.trim()}`
              : `${requestItem.shopName || "The shop"} could not verify your payment. Please review and resubmit.`,
            data: { requestId: requestItem.id, shopId: user.uid },
            read: false,
          });
        } catch (notificationError) {
          console.warn("Failed to create notification:", notificationError);
        }
      } catch (error: any) {
        Alert.alert("Error", error?.message || "Failed to reject the payment.");
      } finally {
        setRejectingPayment(false);
      }
    },
    [rejectReasonRequest, rejectReasonText, rejectingPayment]
  );

  const markCompleted = useCallback(
    async (requestItem: FuneralServiceRequest) => {
      const user = auth.currentUser;
      if (!user) return;
      if (!completionProofUrl) {
        Alert.alert("Proof Required", "Attach a completion proof photo before marking this request as completed.");
        return;
      }

      showConfirmation("Mark as Completed", "Attach the completion proof and confirm this request has been delivered? The family will review the photo and confirm the request as done.", [
        { text: "Not Yet", style: "cancel" },
        {
          text: "Mark Completed",
          onPress: async () => {
            hapticMedium();
            setUpdatingRequestId(requestItem.id);
            try {
              const { error: completionError } = await supabase.from("funeral_service_requests").update({
                status: "awaiting_customer_confirmation",
                completionProofImageUrl: completionProofUrl,
                shopMarkedCompletedAt: new Date().toISOString(),
                completedAt: null,
                updatedAt: new Date().toISOString(),
              }).eq("id", requestItem.id).eq("status", "payment_verified");
              if (completionError) throw completionError;

              setRequest((current) =>
                current?.id === requestItem.id
                  ? { ...current, status: "awaiting_customer_confirmation", completionProofImageUrl: completionProofUrl, shopMarkedCompletedAt: new Date().toISOString(), completedAt: null }
                  : current
              );
              setCompletionProofUrl(null);
              Alert.alert("Sent for Confirmation", "The family will now review your completion proof and confirm the request as done.");

              try {
                await supabase.from("notifications").insert({
                  userId: requestItem.requesterId,
                  type: "funeral_request_completed",
                  title: "Review Your Completion",
                  body: `${requestItem.shopName || "The shop"} marked your request as delivered and attached a completion proof. Review it and confirm the request as done.`,
                  data: { requestId: requestItem.id, shopId: user.uid },
                  read: false,
                });
              } catch (notificationError) {
                console.warn("Failed to create notification:", notificationError);
              }
            } catch (error: any) {
              Alert.alert("Error", error?.message || "Failed to mark the request as completed.");
            } finally {
              setUpdatingRequestId(null);
            }
          },
        },
      ]);
    },
    [showConfirmation, completionProofUrl]
  );

  const openProductReview = useCallback(async (requestItem: Parameters<typeof getServiceProductForReview>[0]) => {
    const product = await getServiceProductForReview(requestItem);
    if (!product || !navigation.isFocused()) return false;
    navigation.navigate("ProductView", { product, reviewOnly: true });
    return true;
  }, [navigation]);

  const confirmRequestDone = useCallback(
    async (requestItem: FuneralServiceRequest) => {
      const user = auth.currentUser;
      if (!user || updatingRequestId) return;

      showConfirmation("Complete service", "Confirm this request has been fully delivered and completed?", [
        { text: "Not Yet", style: "cancel" },
        {
          text: "Complete service",
          onPress: async () => {
            hapticMedium();
            setUpdatingRequestId(requestItem.id);
            try {
              const completed = await completeFuneralServiceRequest(requestItem.id, user.uid);

              setRequest((current) =>
                current?.id === requestItem.id
                  ? { ...current, status: "completed", completedAt: completed.completedAt }
                  : current
              );
              if (!await openProductReview(completed)) {
                scrollViewRef.current?.scrollTo({ y: 0, animated: true });
              }
            } catch (error: any) {
              Alert.alert("Error", error?.message || "Failed to confirm this request as done.");
            } finally {
              setUpdatingRequestId(null);
            }
          },
        },
      ]);
    },
    [openProductReview, showConfirmation, updatingRequestId]
  );

  const statusMeta = getStatusMeta(request.status, request.paymentOption, requesterView);
  const normalizedRequestStatus = String(request.status || '').toLowerCase();
  const openPayment = () => navigation.navigate("ServiceRequestPayment", { requestId: request.id });
  const paymentActionLabel = request.cashBookingStatus === "reserved" ? "Cash booking details" : "Complete payment";
  const isPaidXenditSale =
    ["payment_verified", "awaiting_customer_confirmation", "completed"].includes(normalizedRequestStatus) ||
    Boolean(request.paymentVerifiedAt) ||
    Boolean(request.providerPaymentCompletedAt);
  const canWithdrawShopSale =
    !requesterView &&
    request.shopId === auth.currentUser?.uid &&
    (request.paymentProvider === "xendit" || Boolean(request.providerPaymentCompletedAt) || Boolean(request.providerCheckoutId)) &&
    isPaidXenditSale &&
    (request.payoutStatus == null || ((request.payoutStatus === "failed" || request.payoutStatus === "pending") && !request.payoutId));
  const hasFamilyPaymentRecord =
    Boolean(
      request.paymentSubmittedAt ||
        request.paymentVerifiedAt ||
        Number(request.paymentAmount) > 0 ||
        request.paymentPayerName ||
        request.paymentProofImageUrl
    ) &&
    ["payment_submitted", "paid_waiting_for_split", "payment_verified", "awaiting_customer_confirmation", "completed"].includes(
      normalizedRequestStatus
    );
  const shopHasFamilyPayment = !requesterView && hasFamilyPaymentRecord;
  const paymentSectionVisible =
    ["awaiting_payment", "payment_submitted", "paid_waiting_for_split", "payment_verified", "awaiting_customer_confirmation", "completed"].includes(
      normalizedRequestStatus
    ) && (normalizedRequestStatus === "awaiting_payment" || hasPaymentSetup(request) || Number(request.remainingBalance) > 0);
  const currentStatusMessage = requesterView ? statusMeta.message : statusMeta.shopMessage;
  const totalOrderPrice =
    Number(request.productFullPrice ?? request.productPrice ?? request.paymentAmount) || 0;
  const initialPaymentType = formatPaymentType(request);
  const timelineEvents: { label: string; value: string }[] = [
    { label: "Request submitted", value: formatTimestamp(request.createdAt) },
  ];
  if (request.acceptedAt) timelineEvents.push({ label: "Accepted by shop", value: formatTimestamp(request.acceptedAt) });
  if (request.paymentSubmittedAt) {
    timelineEvents.push({
      label: `Payment submitted · ${initialPaymentType}`,
      value: `Amount: ${formatCurrency(request.paymentAmount)} · Total: ${formatCurrency(request.paymentAmount)} of ${formatCurrency(totalOrderPrice)} · ${formatTimestamp(request.paymentSubmittedAt)}`,
    });
  }
  if (request.paymentVerifiedAt) {
    timelineEvents.push({
      label: `Payment verified · ${initialPaymentType}`,
      value: `Shop received ${formatCurrency(request.paymentAmount)} · Total received: ${formatCurrency(request.paymentAmount)} of ${formatCurrency(totalOrderPrice)} · ${formatTimestamp(request.paymentVerifiedAt)}`,
    });
  }
  if (request.shopMarkedCompletedAt) timelineEvents.push({ label: "Marked delivered", value: formatTimestamp(request.shopMarkedCompletedAt) });
  if (request.completedAt) timelineEvents.push({ label: "Request completed", value: formatTimestamp(request.completedAt) });
  if (request.declinedAt) timelineEvents.push({ label: "Request declined", value: formatTimestamp(request.declinedAt) });
  if (request.cancelledAt) timelineEvents.push({ label: "Request cancelled", value: formatTimestamp(request.cancelledAt) });
  const checklistCompletedCount = SHOP_PREPARATION_ITEMS.filter(
    (item) => shopChecklist[item.key]
  ).length;
  const checklistLocked = ["completed", "declined_by_shop", "cancelled_by_requester"].includes(
    normalizedRequestStatus
  );
  const requestClosed = ["completed", "declined_by_shop", "cancelled_by_requester"].includes(
    normalizedRequestStatus
  );
  const shopFamilyContactReady = Boolean(request.familyCoordinatorName && request.contactNumber);
  const shopScheduleReady = Boolean(request.wakeStartDate && request.wakeEndDate && request.burialTime);
  const contactPhone = requesterView ? request.shopContactNumber : request.contactNumber;
  const contactUserId = String(requesterView ? request.shopId : request.requesterId || "").trim();
  const contactName = requesterView ? request.shopName || "Funeral shop" : request.familyCoordinatorName || "Family coordinator";
  let stickyAction: {
    context: string;
    label: string;
    helper: string;
    icon: IoniconName;
    disabled?: boolean;
    onPress: () => void;
  } | null = null;

  if (requesterView && !isRequestOwner) {
    stickyAction = null;
  } else if (isRequestOwner) {
    if (normalizedRequestStatus === "pending_shop_acceptance") {
      stickyAction = null;
    } else if (normalizedRequestStatus === "accepted_by_shop") {
      stickyAction = {
        context: "Next update",
        label: "Payment setup in progress",
        helper: "The shop is preparing its payment instructions.",
        icon: "hourglass-outline",
        disabled: true,
        onPress: () => undefined,
      };
    } else if (normalizedRequestStatus === "awaiting_payment") {
      stickyAction = {
        context: "Next action",
        label: paymentActionLabel,
        helper: request.cashBookingStatus === "reserved" ? "See how to pay at the funeral shop." : "Choose a payment method for your booking.",
        icon: "wallet-outline",
        onPress: openPayment,
      };
    } else if (normalizedRequestStatus === "payment_submitted") {
      stickyAction = {
        context: "Payment status",
        label: "Waiting for verification",
        helper: "The shop is reviewing your submitted receipt.",
        icon: "receipt-outline",
        disabled: true,
        onPress: () => undefined,
      };
    } else if (normalizedRequestStatus === "paid_waiting_for_split") {
      stickyAction = {
        context: "Payment status",
        label: "Payment confirmed",
        helper: "Payment confirmed. Preparing your service.",
        icon: "wallet-outline",
        disabled: true,
        onPress: () => undefined,
      };
    } else if (normalizedRequestStatus === "commission_failed") {
      stickyAction = {
        context: "Payment status",
        label: "Payout review required",
        helper: "Administrator is reviewing the payout.",
        icon: "warning-outline",
        disabled: true,
        onPress: () => undefined,
      };
    } else if (normalizedRequestStatus === "payment_verified") {
      stickyAction = {
        context: "Next update",
        label: "Service is being prepared",
        helper: "The shop will upload delivery proof when ready.",
        icon: "construct-outline",
        disabled: true,
        onPress: () => undefined,
      };
    } else if (normalizedRequestStatus === "awaiting_customer_confirmation") {
      stickyAction = {
        context: "Next action",
        label: "Complete service",
        helper: "Review the delivery proof before confirming.",
        icon: "checkmark-done-outline",
        disabled: updatingRequestId === request.id,
        onPress: () => void confirmRequestDone(request),
      };
    }
  } else if (normalizedRequestStatus === "pending_shop_acceptance") {
    stickyAction = {
      context: "Next action",
      label: "Accept this request",
      helper: "Confirm availability before accepting.",
      icon: "checkmark-circle-outline",
      onPress: () => void updateRequestStatus(request, "accepted_by_shop"),
    };
  } else if (normalizedRequestStatus === "awaiting_payment") {
    stickyAction = {
      context: "Next update",
      label: "Waiting for family payment",
      helper: "You will be notified when proof is submitted.",
      icon: "hourglass-outline",
      disabled: true,
      onPress: () => undefined,
    };
  } else if (normalizedRequestStatus === "payment_submitted") {
    stickyAction = {
      context: "Next action",
      label: "Review payment proof",
      helper: "Check the account and reference before verifying.",
      icon: "shield-checkmark-outline",
      onPress: () => scrollToSection(paymentSectionY.current),
    };
  } else if (normalizedRequestStatus === "paid_waiting_for_split") {
    stickyAction = {
      context: "Payment status",
      label: "Shop share available",
      helper: "Withdraw your 70% share from the payment details when you are ready.",
      icon: "wallet-outline",
      disabled: true,
      onPress: () => undefined,
    };
  } else if (normalizedRequestStatus === "commission_failed") {
    stickyAction = {
      context: "Payment status",
      label: "Payout review required",
      helper: "Administrator will review the shop payout.",
      icon: "warning-outline",
      disabled: true,
      onPress: () => undefined,
    };
  } else if (normalizedRequestStatus === "payment_verified") {
    stickyAction = {
      context: "Next action",
      label: "Add delivery proof",
      helper: "Attach a clear photo before marking delivered.",
      icon: "camera-outline",
      onPress: () => scrollToSection(actionSectionY.current),
    };
  } else if (normalizedRequestStatus === "awaiting_customer_confirmation") {
    stickyAction = {
      context: "Next update",
      label: "Waiting for family confirmation",
      helper: "The family has your delivery proof.",
      icon: "hourglass-outline",
      disabled: true,
      onPress: () => undefined,
    };
  }
  const stickyActionBusy =
    updatingRequestId === request.id || submittingPayment || uploadingCompletionProof;
  const requestDisplayImage = isCustomCasketRequest(request)
    ? (request.referencePhotoUrl || request.productImageUrl)
    : request.productImageUrl;

  const handleRequestBack = () => {
    if (navigation.canGoBack?.()) {
      navigation.goBack();
      return;
    }

    if (route.name === "NotificationServiceRequestDetails") {
      navigation.replace("Notifications");
    } else if (requesterView) {
      navigation.navigate("MyServiceRequests");
    } else if (route.params?.origin === "ShopPayments") {
      navigation.navigate("ShopPayments", { section: "payments" });
    } else {
      navigation.navigate("ServiceRequestsInbox");
    }
  };

  return (
    <View style={styles.screen}>
      <SafeAreaView edges={["top", "left", "right"]} style={styles.requestHeaderSafeArea}>
        <View style={styles.requestHeaderBar}>
          <AppBackButton onPress={handleRequestBack} />
          <View style={styles.requestHeaderHeading}>
            <Text style={styles.requestHeaderTitle} numberOfLines={1}>Request Details</Text>
          </View>
        </View>
      </SafeAreaView>

      <SafeAreaView edges={["bottom"]} style={styles.screenBody}>
      <ScrollView
        ref={scrollViewRef}
        style={styles.requestScroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <Text style={styles.requestIdText}>Request #{request.id.slice(0, 8).toUpperCase()}</Text>
            {isRequestOwner && normalizedRequestStatus === "pending_shop_acceptance" ? (
              <TouchableOpacity
                style={styles.heroEditButton}
                onPress={() => navigation.navigate("EditServiceRequest", { request })}
                accessibilityRole="button"
                accessibilityLabel="Edit service request"
              >
                <Ionicons name="create-outline" size={16} color="#315f50" />
                <Text style={styles.heroEditButtonText}>Edit request</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          <View style={styles.heroMainRow}>
            {requestDisplayImage ? (
              <TouchableOpacity
                activeOpacity={0.9}
                onPress={() => setPhotoViewerUrl(requestDisplayImage!)}
              >
                <Image source={{ uri: requestDisplayImage }} style={styles.heroImage} resizeMode="cover" />
              </TouchableOpacity>
            ) : (
              <View style={[styles.heroImage, styles.heroImageFallback]}>
                <Ionicons name="cube-outline" size={28} color="#c7d3ce" />
              </View>
            )}
            <View style={styles.heroCopy}>
              <Text style={styles.heroTitle}>
                {request.requestType === "custom_casket" ? "Custom Casket Request" : request.productName}
              </Text>
              <Text style={styles.heroSubtitle}>
                {`${request.variationName || "Service request"}${totalOrderPrice > 0 ? ` · ${formatCurrency(totalOrderPrice)}` : ""}`}
              </Text>
            </View>
          </View>

          <View style={styles.heroDivider} />
          <View style={styles.heroStatusRow}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <View style={[styles.statusBadge, { backgroundColor: statusMeta.background }]}>
                <Ionicons name={statusMeta.icon} size={14} color={statusMeta.text} />
                <Text style={[styles.statusBadgeText, { color: statusMeta.text }]}>{statusMeta.label}</Text>
              </View>
              {request.paymentOption === "downpayment" &&
              request.paymentVerifiedAt &&
              normalizedRequestStatus !== "payment_verified" ? (
                <View style={[styles.statusBadge, { backgroundColor: "#e7f5ec" }]}>
                  <Ionicons name="shield-checkmark-outline" size={14} color="#166534" />
                  <Text style={[styles.statusBadgeText, { color: "#166534" }]}>Downpayment Confirmed</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.heroStatusMessage}>{currentStatusMessage}</Text>
          </View>
        </View>

        {requesterView ? <RequestProgressStepper status={request.status} /> : null}

        <DetailCard
          icon="cube-outline"
          title="Service options"
          subtitle="Variation, amount, and design information"
          defaultOpen={isCustomCasketRequest(request) && !requesterView && normalizedRequestStatus === "pending_shop_acceptance"}
        >
          {request.variationName ? (
            <InfoRow icon="options-outline" label="Selected variation" value={request.variationName} />
          ) : null}
          {request.packageItems?.length ? (
            <InfoRow icon="gift-outline" label="Package inclusions" value={request.packageItems.join(", ")} />
          ) : null}
          {isCustomCasketRequest(request) && !requesterView && normalizedRequestStatus === "pending_shop_acceptance" ? (
            <View style={styles.customPriceEditor}>
              <Text style={styles.customPriceLabel}>Price upon acceptance</Text>
              <View style={styles.customPriceInputRow}>
                <Text style={styles.customPriceCurrency}>₱</Text>
                <TextInput
                  value={customPrice}
                  onChangeText={setCustomPrice}
                  placeholder="Enter price"
                  placeholderTextColor="#8a9791"
                  keyboardType="decimal-pad"
                  style={styles.customPriceInput}
                  editable={!updatingRequestId}
                  accessibilityLabel="Custom casket price"
                />
              </View>
              <Text style={styles.customPriceHint}>Saved only when accepted</Text>
            </View>
          ) : null}
          <InfoRow
            icon="cash-outline"
            label="Total service price"
            value={totalOrderPrice > 0 ? formatCurrency(totalOrderPrice) : request.productPrice || "Not set"}
          />
          {request.customDesignNotes ? (
            <InfoRow icon="create-outline" label="Custom design specifications" value={request.customDesignNotes} />
          ) : null}
          {request.referencePhotoUrl ? (
            <View style={styles.attachmentSection}>
              <View style={styles.attachmentLabelRow}>
                <Ionicons name="image-outline" size={17} color="#7c8a84" />
                <Text style={styles.attachmentLabel}>Design reference photo</Text>
              </View>
              <PhotoFrame
                uri={request.referencePhotoUrl}
                ratio={photoRatios[request.referencePhotoUrl]}
                fallbackHeight={190}
                wrapperStyle={styles.embeddedPhoto}
                onPress={() => setPhotoViewerUrl(request.referencePhotoUrl!)}
              />
              <Text style={styles.attachmentHint}>Tap the photo to view it full screen.</Text>
            </View>
          ) : null}
        </DetailCard>

        <DetailCard
          icon={requesterView ? "storefront-outline" : "people-outline"}
          title={requesterView ? "Shop contact" : "Family contact"}
          subtitle={requesterView ? "Contact the provider handling this request" : "Contact the family coordinator"}
        >
          <View style={styles.contactIdentityRow}>
            {requesterView ? (
              contactProfile?.photoURL ? (
                <Image source={{ uri: contactProfile.photoURL }} style={styles.contactIdentityAvatar} />
              ) : (
                <View style={styles.contactIdentityFallback}>
                  <Ionicons name="storefront-outline" size={22} color="#315f50" />
                </View>
              )
            ) : (
              <Image source={getProfileImageSource(contactProfile?.photoURL, contactProfile?.gender)} style={styles.contactIdentityAvatar} />
            )}
            <View style={styles.contactIdentityCopy}>
              <Text style={styles.contactIdentityName} numberOfLines={1}>{contactProfile?.name || contactName}</Text>
              <Text style={styles.contactIdentityCaption}>{requesterView ? "Service provider" : "Family coordinator"}</Text>
            </View>
          </View>
          <InfoRow
            icon={requesterView ? "business-outline" : "person-outline"}
            label={requesterView ? "Shop" : "Family coordinator"}
            value={requesterView ? request.shopName || "Not available" : request.familyCoordinatorName || "Not provided"}
            emphasize
          />
          <InfoRow
            icon="call-outline"
            label="Contact number"
            value={(requesterView ? request.shopContactNumber : request.contactNumber) || "Not available"}
          />
          <InfoRow
            icon="location-outline"
            label={requesterView ? "Shop address" : "Wake venue"}
            value={(requesterView ? request.shopAddress : request.wakeAddress) || "Not available"}
          />
          <View style={styles.contactActionRow}>
            <TouchableOpacity
              style={[styles.contactActionButton, !contactPhone ? styles.buttonDisabled : null]}
              onPress={() => void openPhoneLink("call", contactPhone)}
              disabled={!contactPhone}
            >
              <Ionicons name="call-outline" size={17} color="#22312d" />
              <Text style={styles.contactActionButtonText}>{requesterView ? "Call shop" : "Call family"}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.contactActionButton, !contactUserId ? styles.buttonDisabled : null]}
              onPress={openContactChat}
              disabled={!contactUserId}
            >
              <Ionicons name="chatbubble-ellipses-outline" size={17} color="#22312d" />
              <Text style={styles.contactActionButtonText}>{requesterView ? "Chat with shop" : "Chat with family"}</Text>
            </TouchableOpacity>
          </View>
        </DetailCard>

        <DetailCard
          icon="heart-outline"
          title="Deceased information"
          subtitle="Personal and memorial details provided by the family"
        >
          {request.memorialPhotoUrl ? (
            <PhotoFrame
              uri={request.memorialPhotoUrl}
              ratio={photoRatios[request.memorialPhotoUrl]}
              fallbackHeight={220}
              wrapperStyle={styles.embeddedPhoto}
              onPress={() => setPhotoViewerUrl(request.memorialPhotoUrl!)}
            />
          ) : null}
          <InfoRow icon="person-outline" label="Full name" value={request.deceasedFullName || "Not provided"} emphasize />
          {request.deceasedDateOfBirth ? (
            <InfoRow icon="calendar-outline" label="Date of birth" value={formatTimestamp(request.deceasedDateOfBirth)} />
          ) : null}
          {request.deceasedDateOfPassing ? (
            <InfoRow icon="flower-outline" label="Date of passing" value={formatTimestamp(request.deceasedDateOfPassing)} />
          ) : null}
          <InfoRow icon="hourglass-outline" label="Age at time of passing" value={request.deceasedAge ?? "Not provided"} />
          {request.tributeMessage ? (
            <View style={styles.tributeBox}>
              <Ionicons name="chatbox-ellipses-outline" size={18} color="#846a4f" />
              <View style={styles.tributeCopy}>
                <Text style={styles.infoRowLabel}>Tribute message</Text>
                <Text style={styles.tributeText}>{request.tributeMessage}</Text>
              </View>
            </View>
          ) : null}
        </DetailCard>

        <DetailCard
          icon="calendar-outline"
          title="Wake & burial schedule"
          subtitle="Review the dates and service locations carefully"
        >
          <InfoRow icon="location-outline" label="Wake venue" value={request.wakeAddress || "Not provided"} />
          <InfoRow icon="business-outline" label="Church / chapel" value={request.churchName || "Not provided"} />
          <InfoRow icon="location-outline" label="Cemetery" value={request.cemeteryName || "Not provided"} />
          <View style={styles.datePairRow}>
            <View style={styles.datePairItem}>
              <Text style={styles.datePairLabel}>WAKE START</Text>
              <Text style={styles.datePairValue}>{formatServiceDate(request.wakeStartDate)}</Text>
            </View>
            <View style={styles.datePairDivider} />
            <View style={styles.datePairItem}>
              <Text style={styles.datePairLabel}>WAKE END</Text>
              <Text style={styles.datePairValue}>{formatServiceDate(request.wakeEndDate)}</Text>
            </View>
          </View>
          <InfoRow
            icon="time-outline"
            label="Burial"
            value={
              request.wakeEndDate && request.burialTime
                ? formatServiceDate(request.wakeEndDate) + " at " + formatServiceTime(request.burialTime)
                : "Not provided"
            }
          />
          <InfoRow icon="navigate-outline" label="Pickup address" value={request.pickupAddress || "Not provided"} />
        </DetailCard>

        <View>
          <DeathCertificateRequestCard
            serviceRequestId={request.id}
            requesterView={requesterView}
            ownerView={isRequestOwner}
          />
        </View>

        {paymentSectionVisible ? (
          <View
            style={styles.detailCard}
            onLayout={(event) => {
              paymentSectionY.current = event.nativeEvent.layout.y;
              if (focusPaymentOnOpen && !paymentFocusHandledRef.current) {
                paymentFocusHandledRef.current = true;
                requestAnimationFrame(() => scrollToSection(paymentSectionY.current));
              }
            }}
          >
            <TouchableOpacity
              style={[styles.detailCardHeader, paymentExpanded ? styles.detailCardHeaderOpen : null]}
              onPress={() => setPaymentExpanded((current) => !current)}
              accessibilityRole="button"
              accessibilityLabel={paymentExpanded ? "Hide payment details" : "Show payment details"}
              accessibilityState={{ expanded: paymentExpanded }}
            >
              <View style={styles.detailCardIcon}>
                <Ionicons name="wallet-outline" size={19} color="#846a4f" />
              </View>
              <View style={styles.detailCardHeading}>
                <Text style={styles.detailCardTitle}>{requesterView ? "Payment details" : "Family payment"}</Text>
                <Text style={styles.detailCardSubtitle} numberOfLines={2}>
                  {`${initialPaymentType} · Total: ${formatCurrency(totalOrderPrice)}${
                    request.paymentOption === "downpayment" && Number(request.paymentAmount) > 0
                      ? ` · Downpayment: ${formatCurrency(request.paymentAmount)}`
                      : ""
                  }`}
                </Text>
              </View>
              <Ionicons name={paymentExpanded ? "chevron-up" : "chevron-down"} size={19} color="#6f7b76" />
            </TouchableOpacity>

            {paymentExpanded ? (
              <View style={styles.detailCardBody}>
                <InfoRow
                  icon="pricetag-outline"
                  label="Total service price"
                  value={formatCurrency(totalOrderPrice)}
                  emphasize
                />
                <InfoRow icon="receipt-outline" label={SERVICE_VAT_LABEL} value={formatServiceVat(request.serviceVatAmount)} />
                <InfoRow
                  icon="card-outline"
                  label="Payment type"
                  value={initialPaymentType}
                />
                {request.paymentOption === "downpayment" ? (
                  <InfoRow
                    icon="wallet-outline"
                    label={normalizedRequestStatus === "awaiting_payment" ? "Downpayment due" : "Downpayment received"}
                    value={formatCurrency(request.downpaymentAmountSnapshot || request.paymentAmount)}
                  />
                ) : Number(request.paymentAmount) > 0 ? (
                  <InfoRow
                    icon="wallet-outline"
                    label={normalizedRequestStatus === "awaiting_payment" ? "Amount due" : "Amount received"}
                    value={formatCurrency(request.paymentAmount)}
                  />
                ) : null}

                {isRequestOwner && normalizedRequestStatus === "awaiting_payment" ? (
                  <TouchableOpacity accessibilityRole="button" style={styles.stickyActionButton} onPress={openPayment}>
                    <Ionicons name="wallet-outline" size={18} color="#ffffff" />
                    <Text style={styles.stickyActionButtonText}>{paymentActionLabel}</Text>
                  </TouchableOpacity>
                ) : null}

                {hasFamilyPaymentRecord ? (
                  <>
                    {(request.paymentPayerName || request.familyCoordinatorName) ? (
                      <InfoRow
                        icon="person-outline"
                        label="Sender"
                        value={request.paymentPayerName || request.familyCoordinatorName || "—"}
                      />
                    ) : null}
                    {request.paymentGcashName ? (
                      <InfoRow icon="wallet-outline" label="Account name" value={request.paymentGcashName} />
                    ) : null}
                    {request.paymentGcashNumber ? (
                      <InfoRow icon="call-outline" label="Account number" value={request.paymentGcashNumber} />
                    ) : null}
                    <InfoRow
                      icon="document-text-outline"
                      label="Reference number"
                      value={request.paymentReferenceNumber || `#PAY-${request.id.slice(0, 8).toUpperCase()}`}
                    />
                  </>
                ) : null}

                {!requesterView && request.paymentProvider === "xendit" && isPaidXenditSale ? (
                  <InfoRow
                    icon="swap-horizontal-outline"
                    label="Shop share (70%)"
                    value={
                      request.payoutStatus === "succeeded"
                        ? `₱${Number(request.payoutAmount || request.shopNetAmount || 0).toLocaleString()} sent${request.payoutCompletedAt ? ` on ${formatTimestamp(request.payoutCompletedAt)}` : ""}`
                        : request.payoutStatus === "failed"
                        ? `Withdrawal of ₱${Number(request.payoutAmount || request.shopNetAmount || 0).toLocaleString()} failed (${request.payoutFailureCode || "Contact admin"})`
                        : request.payoutStatus === "pending"
                        ? `₱${Number(request.payoutAmount || request.shopNetAmount || 0).toLocaleString()} processing`
                        : `${formatCurrency(request.shopNetAmount || 0)} available to withdraw`
                    }
                  />
                ) : null}

                {canWithdrawShopSale ? (
                  <View style={{ marginTop: 10 }}>
                    <TouchableOpacity
                      style={[styles.acceptButton, withdrawingPayout ? styles.buttonDisabled : null, { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }]}
                      onPress={confirmShopWithdrawal}
                      disabled={withdrawingPayout}
                      accessibilityRole="button"
                      accessibilityLabel={`Withdraw ${formatCurrency(request.shopNetAmount || 0)} from this sale`}
                    >
                      {withdrawingPayout ? <ActivityIndicator size="small" color="#ffffff" /> : <Ionicons name="wallet-outline" size={19} color="#ffffff" />}
                      <Text style={styles.acceptButtonText}>
                        {withdrawingPayout ? "Requesting withdrawal..." : `Withdraw ${formatCurrency(request.shopNetAmount || 0)}`}
                      </Text>
                    </TouchableOpacity>
                    <Text style={styles.payoutWithdrawalHint}>Withdraw only your 70% share from this sale.</Text>
                  </View>
                ) : null}

                {(request.paymentSubmittedAt || request.paymentVerifiedAt || request.payoutCompletedAt) ? (
                  <View style={styles.timelineList}>
                    {request.paymentSubmittedAt ? (
                      <TimelineItem
                        label={`${request.paymentOption === "downpayment" ? "Downpayment" : "Payment"} submitted · ${initialPaymentType}`}
                        value={`Amount: ${formatCurrency(request.downpaymentAmountSnapshot || request.paymentAmount)} · Total: ${formatCurrency(request.downpaymentAmountSnapshot || request.paymentAmount)} of ${formatCurrency(totalOrderPrice)} · ${formatTimestamp(request.paymentSubmittedAt)}`}
                        active
                        last={!request.paymentVerifiedAt && !request.payoutCompletedAt}
                      />
                    ) : null}
                    {request.paymentVerifiedAt ? (
                      <TimelineItem
                        label={`${request.paymentOption === "downpayment" ? "Downpayment" : "Payment"} verified · ${initialPaymentType}`}
                        value={`Shop received ${formatCurrency(request.downpaymentAmountSnapshot || request.paymentAmount)} · Total received: ${formatCurrency(request.downpaymentAmountSnapshot || request.paymentAmount)} of ${formatCurrency(totalOrderPrice)} · ${formatTimestamp(request.paymentVerifiedAt)}`}
                        active
                        last={!request.payoutCompletedAt}
                      />
                    ) : null}
                    {request.payoutCompletedAt ? (
                      <TimelineItem
                        label="Shop withdrawal (70%) sent"
                        value={`Shop received ₱${Number(request.payoutAmount || 0).toLocaleString()} payout · ${formatTimestamp(request.payoutCompletedAt)}`}
                        active
                        last
                      />
                    ) : null}
                  </View>
                ) : null}

                {requesterView && request.paymentProofImageUrl ? (
                  <>
                    <Text style={styles.detailLabel}>Submitted Proof</Text>
                    <PhotoFrame
                      uri={request.paymentProofImageUrl}
                      ratio={photoRatios[request.paymentProofImageUrl]}
                      fallbackHeight={190}
                      onPress={() => setPhotoViewerUrl(request.paymentProofImageUrl!)}
                    />
                  </>
                ) : null}

                {requesterView && request.completionProofImageUrl ? (
                  <>
                    <Text style={styles.detailLabel}>Completion Proof</Text>
                    <PhotoFrame
                      uri={request.completionProofImageUrl}
                      ratio={photoRatios[request.completionProofImageUrl]}
                      fallbackHeight={190}
                      onPress={() => setPhotoViewerUrl(request.completionProofImageUrl!)}
                    />
                  </>
                ) : null}

                {hasFamilyPaymentRecord ? (
                  <TouchableOpacity
                    activeOpacity={0.88}
                    style={styles.viewFamilyReceiptButton}
                    onPress={() => navigation.navigate("ShopPaymentReceipt", { request, requesterView })}
                    accessibilityRole="button"
                    accessibilityLabel="View payment receipt"
                  >
                    <Ionicons name="receipt-outline" size={19} color="#ffffff" />
                    <Text style={styles.viewFamilyReceiptButtonText}>View payment receipt</Text>
                    <Ionicons name="arrow-forward" size={17} color="#ffffff" />
                  </TouchableOpacity>
                ) : null}

                {shopHasFamilyPayment && normalizedRequestStatus === "payment_submitted" ? (
                  <View style={styles.actionStack}>
                    <TouchableOpacity
                      style={[styles.acceptButton, updatingRequestId === request.id ? styles.buttonDisabled : null]}
                      onPress={() => void verifyPayment(request)}
                      disabled={updatingRequestId === request.id}
                    >
                      <Text style={styles.acceptButtonText}>{updatingRequestId === request.id ? "Updating..." : "Verify Payment"}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.declineButton, updatingRequestId === request.id ? styles.buttonDisabled : null]}
                      onPress={() => void openRejectReason(request)}
                      disabled={updatingRequestId === request.id}
                    >
                      <Text style={styles.declineButtonText}>Reject Payment</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}

                {!requesterView && String(request.status || "").toLowerCase() === "awaiting_payment" && request.paymentRejectionReason ? (
                  <InfoRow
                    icon="alert-circle-outline"
                    label="Last rejection reason"
                    value={request.paymentRejectionReason}
                  />
                ) : null}

                {!requesterView && request.shopId === auth.currentUser?.uid && request.cashBookingStatus ? (
                  <ShopCashServiceBooking
                    key={request.id}
                    requestId={request.id}
                    status={request.cashBookingStatus}
                    onRecorded={async () => {
                      const { data } = await supabase.from("funeral_service_requests").select("*").eq("id", request.id).maybeSingle();
                      if (data) setRequest(data as FuneralServiceRequest);
                    }}
                  />
                ) : null}

                {isRequestOwner || (!requesterView && request.shopId === auth.currentUser?.uid) ? (
                  <RemainingBalancePaymentCard request={request} isShop={!requesterView} />
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}

        <DetailCard
          icon="time-outline"
          title="Activity history"
          subtitle="Past request updates with their recorded date and time"
        >
          <View style={styles.timelineList}>
            {timelineEvents.map((event, index) => (
              <TimelineItem
                key={event.label}
                label={event.label}
                value={event.value}
                active
                last={index === timelineEvents.length - 1}
              />
            ))}
          </View>
        </DetailCard>

        {requestClosed ? <Text style={styles.requestSectionTitle}>Request outcome</Text> : null}

        <View
          onLayout={(event) => {
            actionSectionY.current = event.nativeEvent.layout.y;
          }}
        >
        {requesterView ? (
          <>

            {isRequestOwner && String(request.status || "").toLowerCase() === "awaiting_customer_confirmation" ? (
              <View style={styles.actionStack}>
                <TouchableOpacity
                  style={[styles.acceptButton, updatingRequestId === request.id ? styles.buttonDisabled : null]}
                  onPress={() => void confirmRequestDone(request)}
                  disabled={updatingRequestId === request.id}
                >
                  <Text style={styles.acceptButtonText}>{updatingRequestId === request.id ? "Confirming..." : "Complete service"}</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {isRequestOwner && normalizedRequestStatus === "completed" && hasCatalogReviewTarget(request) ? (
              <TouchableOpacity
                style={styles.acceptButton}
                accessibilityRole="button"
                onPress={async () => {
                  if (!await openProductReview(request) && navigation.isFocused()) {
                    Alert.alert("Review unavailable", "This product is currently unavailable for review.");
                  }
                }}
              >
                <Text style={styles.acceptButtonText}>Review product</Text>
              </TouchableOpacity>
            ) : null}

            {isRequestOwner && isCancellable(request.status) ? (
              <TouchableOpacity
                style={[styles.declineButton, updatingRequestId === request.id ? styles.buttonDisabled : null]}
                onPress={cancelRequesterRequest}
                disabled={updatingRequestId === request.id}
              >
                <Text style={styles.declineButtonText}>{updatingRequestId === request.id ? "Cancelling..." : "Cancel Request"}</Text>
              </TouchableOpacity>
            ) : null}
          </>
        ) : String(request.status || "").toLowerCase() === "pending_shop_acceptance" ? (
          <View style={styles.actionStack}>
            <View style={styles.customPriceEditor}>
              <Text style={styles.customPriceLabel}>{SERVICE_VAT_LABEL}</Text>
              <View style={styles.customPriceInputRow}>
                <Text style={styles.customPriceCurrency}>₱</Text>
                <TextInput
                  accessibilityLabel={`${SERVICE_VAT_LABEL} in pesos`}
                  accessibilityHint={SERVICE_VAT_HELP}
                  keyboardType="decimal-pad"
                  value={vatDraft?.requestId === request.id ? vatDraft.value : ""}
                  onChangeText={value => setVatDraft({ requestId: request.id, value })}
                  editable={updatingRequestId !== request.id}
                  style={styles.customPriceInput}
                />
              </View>
              <Text style={styles.customPriceHint}>{SERVICE_VAT_HELP}</Text>
            </View>
            <TouchableOpacity
              style={[styles.acceptButton, updatingRequestId === request.id ? styles.buttonDisabled : null]}
              onPress={() => void updateRequestStatus(request, "accepted_by_shop")}
              disabled={updatingRequestId === request.id}
            >
              <Text style={styles.acceptButtonText}>{updatingRequestId === request.id ? "Updating..." : "Accept Request"}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.declineButton, updatingRequestId === request.id ? styles.buttonDisabled : null]}
              onPress={() => void updateRequestStatus(request, "declined_by_shop")}
              disabled={updatingRequestId === request.id}
            >
              <Text style={styles.declineButtonText}>Decline Request</Text>
            </TouchableOpacity>
          </View>
        ) : String(request.status || "").toLowerCase() === "accepted_by_shop" ? (
          <View style={styles.readonlyStatusCard}>
            <Text style={styles.readonlyStatusTitle}>Payout Account Setup Required</Text>
            <Text style={styles.readonlyStatusText}>
              The shop must save and enable a payout account before customer checkout can open.
            </Text>
          </View>
        ) : String(request.status || "").toLowerCase() === "payment_verified" ? (
          <View style={styles.actionStack}>
            <Text style={styles.paymentNote}>
              Payment confirmed. Attach a completion proof photo, then mark the request as delivered. The family will review the proof and confirm the request as done.
            </Text>
            {completionProofUrl ? (
              <>
                <PhotoFrame
                  uri={completionProofUrl}
                  fallbackHeight={190}
                  onPress={() => setPhotoViewerUrl(completionProofUrl)}
                />
                <TouchableOpacity
                  style={styles.removeProofButton}
                  onPress={() => setCompletionProofUrl(null)}
                  disabled={uploadingCompletionProof}
                >
                  <Text style={styles.removeProofButtonText}>Remove Proof</Text>
                </TouchableOpacity>
              </>
            ) : (
              <TouchableOpacity
                style={styles.uploadProofButton}
                onPress={() => void pickCompletionProof()}
                disabled={uploadingCompletionProof}
              >
                {uploadingCompletionProof ? <ActivityIndicator size="small" color="#7f6653" /> : <Ionicons name="cloud-upload-outline" size={21} color="#7f6653" />}
                <Text style={styles.uploadProofButtonText}>{uploadingCompletionProof ? "Uploading..." : "Attach Completion Proof"}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[styles.acceptButton, updatingRequestId === request.id ? styles.buttonDisabled : null]}
              onPress={() => void markCompleted(request)}
              disabled={updatingRequestId === request.id}
            >
              <Text style={styles.acceptButtonText}>{updatingRequestId === request.id ? "Updating..." : "Mark as Completed"}</Text>
            </TouchableOpacity>
          </View>
        ) : String(request.status || "").toLowerCase() === "awaiting_customer_confirmation" ? (
          <View style={styles.actionStack}>
            {request.completionProofImageUrl ? (
              <>
                <Text style={styles.detailLabel}>Attached Completion Proof</Text>
                <PhotoFrame
                  uri={request.completionProofImageUrl}
                  ratio={photoRatios[request.completionProofImageUrl]}
                  fallbackHeight={190}
                  onPress={() => setPhotoViewerUrl(request.completionProofImageUrl!)}
                />
              </>
            ) : null}
          </View>
        ) : null}
        </View>
      </ScrollView>

      {stickyAction && !stickyAction.disabled ? (
        <View style={styles.stickyActionContainer}>
          <View style={styles.stickyActionSummary}>
            <View style={styles.stickyActionIcon}>
              <Ionicons name={stickyAction.icon} size={20} color="#2f6b55" />
            </View>
            <View style={styles.stickyActionCopy}>
              <Text style={styles.stickyActionContext}>{stickyAction.context}</Text>
              <Text style={styles.stickyActionHelper}>{stickyAction.helper}</Text>
            </View>
          </View>
          <TouchableOpacity
            activeOpacity={0.85}
            style={[
              styles.stickyActionButton,
              stickyAction.disabled || stickyActionBusy ? styles.stickyActionButtonDisabled : null,
            ]}
            onPress={() => {
              hapticMedium();
              stickyAction?.onPress();
            }}
            disabled={stickyAction.disabled || stickyActionBusy}
            accessibilityRole="button"
            accessibilityState={{ disabled: Boolean(stickyAction.disabled || stickyActionBusy) }}
            accessibilityLabel={stickyAction.label}
          >
            {stickyActionBusy ? <ActivityIndicator size="small" color="#ffffff" /> : null}
            <Text style={styles.stickyActionButtonText}>
              {stickyActionBusy ? "Updating..." : stickyAction.label}
            </Text>
            {!stickyAction.disabled && !stickyActionBusy ? (
              <Ionicons name="arrow-forward" size={18} color="#ffffff" />
            ) : null}
          </TouchableOpacity>
        </View>
      ) : null}

      <Modal
        visible={Boolean(paymentSuccessRequest)}
        animationType="slide"
        presentationStyle="fullScreen"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setPaymentSuccessRequest(null)}
      >
        {paymentSuccessRequest ? (
          <View style={styles.paymentSuccessScreen}>
            <StatusBar barStyle="light-content" />
            <ScrollView
              style={styles.paymentSuccessScroll}
              contentContainerStyle={styles.paymentSuccessContent}
              showsVerticalScrollIndicator={false}
              bounces={false}
            >
              <View style={[styles.paymentSuccessHero, { paddingTop: Math.max(40, insets.top + 28) }]}>
                <TouchableOpacity
                  style={[styles.paymentSuccessCloseButton, { top: Math.max(16, insets.top + 8) }]}
                  onPress={() => setPaymentSuccessRequest(null)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Close payment success"
                >
                  <Ionicons name="close" size={24} color="#ffffff" />
                </TouchableOpacity>
                <View style={styles.paymentSuccessBadge}>
                  <Ionicons name="checkmark" size={34} color="#10201b" style={styles.paymentSuccessCheck} />
                </View>
                <Text style={styles.paymentSuccessTitle}>Payment Successful</Text>
                <Text style={styles.paymentSuccessMessage}>
                  Thank you for your payment. Your proof was sent to {paymentSuccessRequest.shopName} and is now being reviewed.
                </Text>
              </View>

              <View style={[styles.paymentSuccessBody, { paddingBottom: Math.max(24, insets.bottom + 16) }]}>
                <Text style={styles.paymentSuccessSectionTitle}>Order Details</Text>
                <View style={styles.paymentSuccessDetails}>
                  <View style={styles.paymentSuccessDetailRow}>
                    <Text style={styles.paymentSuccessDetailLabel}>Order Date</Text>
                    <Text style={styles.paymentSuccessDetailValue}>
                      {formatTimestamp(paymentSuccessRequest.paymentSubmittedAt)}
                    </Text>
                  </View>
                  <View style={styles.paymentSuccessDetailRow}>
                    <Text style={styles.paymentSuccessDetailLabel}>Order ID</Text>
                    <Text style={styles.paymentSuccessDetailValue}>#{paymentSuccessRequest.id.slice(0, 10).toUpperCase()}</Text>
                  </View>
                  <View style={styles.paymentSuccessDetailRow}>
                    <Text style={styles.paymentSuccessDetailLabel}>Service Address</Text>
                    <Text style={styles.paymentSuccessDetailValue}>{paymentSuccessRequest.wakeAddress}</Text>
                  </View>
                </View>

                <View style={styles.paymentSuccessDivider} />

                <View style={styles.paymentSuccessItemRow}>
                  {paymentSuccessRequest.productImageUrl ? (
                    <Image source={{ uri: paymentSuccessRequest.productImageUrl }} style={styles.paymentSuccessItemImage} resizeMode="cover" />
                  ) : (
                    <View style={[styles.paymentSuccessItemImage, styles.paymentSuccessItemFallback]}>
                      <Ionicons name="cube-outline" size={25} color="#7a847f" />
                    </View>
                  )}
                  <View style={styles.paymentSuccessItemCopy}>
                    <Text style={styles.paymentSuccessItemName}>{paymentSuccessRequest.productName}</Text>
                    <Text style={styles.paymentSuccessItemMeta}>{paymentSuccessRequest.variationName || "Funeral service"}</Text>
                    <Text style={styles.paymentSuccessItemMeta}>{paymentSuccessRequest.shopName}</Text>
                  </View>
                  <Text style={styles.paymentSuccessItemAmount}>
                    {Number(paymentSuccessRequest.paymentAmount) > 0
                      ? `₱${Number(paymentSuccessRequest.paymentAmount).toLocaleString("en-PH")}`
                      : "—"}
                  </Text>
                </View>

                <View style={styles.paymentSuccessDivider} />

                <View style={styles.paymentSuccessTotalRow}>
                  <Text style={styles.paymentSuccessTotalLabel}>Order Total</Text>
                  <Text style={styles.paymentSuccessTotalValue}>
                    {Number(paymentSuccessRequest.paymentAmount) > 0
                      ? `₱${Number(paymentSuccessRequest.paymentAmount).toLocaleString("en-PH")}`
                      : "—"}
                  </Text>
                </View>

                <TouchableOpacity
                  style={styles.paymentSuccessTrackButton}
                  activeOpacity={0.88}
                  onPress={() => setPaymentSuccessRequest(null)}
                  accessibilityRole="button"
                  accessibilityLabel="Track your order"
                >
                  <Ionicons name="location-outline" size={19} color="#315f50" />
                  <Text style={styles.paymentSuccessTrackText}>Track your order</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        ) : null}
      </Modal>

      <Modal visible={rejectReasonVisible} transparent animationType="fade" onRequestClose={closeRejectReason}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={closeRejectReason}>
          <TouchableOpacity activeOpacity={1} style={styles.modalCard}>
            {rejectReasonRequest ? (
              <ScrollView showsVerticalScrollIndicator={false}>
                <Text style={styles.modalTitle}>Reject Payment</Text>
                <Text style={styles.modalSubtitle}>
                  The family will be asked to review and resubmit. Optionally tell them why their proof was not accepted.
                </Text>

                <Text style={styles.detailLabel}>Reason *</Text>
                <TextInput
                  style={[styles.paymentSetupInput, styles.paymentSetupReasonInput]}
                  value={rejectReasonText}
                  onChangeText={setRejectReasonText}
                  placeholder="e.g. Blurry screenshot, wrong reference number"
                  placeholderTextColor="#9aa39d"
                  multiline
                />

                <View style={styles.actionStack}>
                  <TouchableOpacity
                    style={[styles.declineButton, rejectingPayment ? styles.buttonDisabled : null]}
                    onPress={() => void confirmRejectPayment()}
                    disabled={rejectingPayment}
                  >
                    <Text style={styles.declineButtonText}>{rejectingPayment ? "Rejecting..." : "Reject Payment"}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.closeButton} onPress={closeRejectReason} disabled={rejectingPayment}>
                    <Text style={styles.closeButtonText}>Cancel</Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            ) : null}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>


      <Modal visible={Boolean(photoViewerUrl)} transparent animationType="fade" onRequestClose={() => setPhotoViewerUrl(null)}>
        <View style={styles.photoViewerOverlay}>
          <TouchableOpacity style={styles.photoViewerClose} onPress={() => setPhotoViewerUrl(null)}>
            <Ionicons name="close" size={26} color="#ffffff" />
          </TouchableOpacity>
          {photoViewerUrl ? (
            <Image source={{ uri: photoViewerUrl }} style={styles.photoViewerImage} resizeMode="contain" />
          ) : null}
        </View>
      </Modal>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#f3f5f7",
  },
  screenBody: {
    flex: 1,
    backgroundColor: "#f3f5f7",
  },
  requestScroll: {
    flex: 1,
  },
  requestHeaderSafeArea: {
    backgroundColor: "#f8f6f2",
  },
  requestHeaderBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#d9d6cd",
    gap: 12,
  },
  requestHeaderHeading: {
    flex: 1,
  },
  requestHeaderTitle: {
    color: "#22312d",
    fontSize: 20,
    fontWeight: "900",
    marginTop: 3,
  },
  content: {
    padding: 16,
    paddingBottom: 44,
    gap: 14,
  },
  heroCard: {
    overflow: "hidden",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#d8e0e8",
    backgroundColor: "#ffffff",
    padding: 16,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  requestIdText: {
    color: "#69788b",
    fontSize: 11,
    fontWeight: "800",
  },
  heroEditButton: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: "#bfcac5",
    borderRadius: 5,
    backgroundColor: "#ffffff",
  },
  heroEditButtonText: {
    color: "#315f50",
    fontSize: 12,
    fontWeight: "800",
  },
  heroMainRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginTop: 18,
  },
  heroImage: {
    width: 76,
    height: 82,
    borderRadius: 10,
    backgroundColor: "#eef1ec",
  },
  heroImageFallback: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#d8e0e8",
  },
  heroCopy: {
    flex: 1,
  },
  heroTitle: {
    color: "#22312d",
    fontSize: 21,
    lineHeight: 28,
    fontWeight: "900",
    marginTop: 4,
  },
  heroSubtitle: {
    color: "#69788b",
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
    marginTop: 4,
  },
  heroDivider: {
    height: 1,
    backgroundColor: "#d8e0e8",
    marginVertical: 17,
  },
  heroStatusRow: {
    alignItems: "flex-start",
    gap: 9,
  },
  heroStatusMessage: {
    color: "#52615c",
    fontSize: 13,
    lineHeight: 19,
  },
  progressCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#dedbd3",
    backgroundColor: "#ffffff",
    paddingHorizontal: 14,
    paddingTop: 15,
    paddingBottom: 14,
  },
  progressHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  progressTitle: {
    color: "#22312d",
    fontSize: 16,
    fontWeight: "900",
    marginTop: 2,
  },
  progressCountBadge: {
    borderRadius: 8,
    backgroundColor: "#edf4f1",
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  progressCountText: {
    color: "#2f6b55",
    fontSize: 9,
    fontWeight: "900",
  },
  progressStages: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginTop: 17,
  },
  progressStage: {
    flex: 1,
    alignItems: "center",
    position: "relative",
  },
  progressConnector: {
    position: "absolute",
    top: 14,
    left: "50%",
    width: "100%",
    height: 2,
    backgroundColor: "#e1e5e3",
  },
  progressConnectorActive: {
    backgroundColor: "#4b806b",
  },
  progressNode: {
    zIndex: 1,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: "#dde2df",
    backgroundColor: "#f5f7f6",
    alignItems: "center",
    justifyContent: "center",
  },
  progressNodeComplete: {
    borderColor: "#2f6b55",
    backgroundColor: "#2f6b55",
  },
  progressNodeCurrent: {
    borderColor: "#8a6d4e",
    backgroundColor: "#8a6d4e",
  },
  progressNodeStopped: {
    borderColor: "#a84d48",
    backgroundColor: "#a84d48",
  },
  progressStageLabel: {
    color: "#949d99",
    fontSize: 8,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 6,
  },
  progressStageLabelActive: {
    color: "#35443f",
  },
  progressStoppedNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    borderRadius: 12,
    backgroundColor: "#fff1f0",
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 12,
  },
  progressStoppedText: {
    flex: 1,
    color: "#84423d",
    fontSize: 11,
    lineHeight: 16,
  },
  shopOwnerBrief: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#cfd9d4",
    backgroundColor: "#ffffff",
    padding: 16,
  },
  shopOwnerBriefHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },
  shopOwnerBriefIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: "#315f50",
    alignItems: "center",
    justifyContent: "center",
  },
  shopOwnerBriefHeading: {
    flex: 1,
  },
  shopOwnerBriefTitle: {
    color: "#22312d",
    fontSize: 17,
    fontWeight: "900",
    marginTop: 3,
  },
  shopOwnerPriority: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: "#d8e0e8",
    paddingTop: 12,
    marginTop: 14,
  },
  shopOwnerPriorityIcon: {
    width: 24,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  shopOwnerPriorityCopy: {
    flex: 1,
  },
  shopOwnerPriorityLabel: {
    color: "#5d766c",
    fontSize: 9,
    fontWeight: "900",
  },
  shopOwnerPriorityTitle: {
    color: "#224c3c",
    fontSize: 14,
    fontWeight: "900",
    marginTop: 2,
  },
  shopOwnerPriorityText: {
    color: "#63756e",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 3,
  },
  shopOwnerReadinessRow: {
    flexDirection: "row",
    gap: 7,
    marginTop: 12,
  },
  shopOwnerReadinessItem: {
    flex: 1,
    minWidth: 0,
    borderTopWidth: 1,
    borderColor: "#d8e0e8",
    paddingHorizontal: 8,
    paddingVertical: 10,
  },
  shopOwnerReadinessIcon: {
    width: 29,
    height: 29,
    borderRadius: 10,
    backgroundColor: "#f5e9dd",
    alignItems: "center",
    justifyContent: "center",
  },
  shopOwnerReadinessIconReady: {
    backgroundColor: "#e1f1e7",
  },
  shopOwnerReadinessLabel: {
    color: "#7a8580",
    fontSize: 8,
    fontWeight: "800",
    marginTop: 8,
  },
  shopOwnerReadinessValue: {
    color: "#8a6d4e",
    fontSize: 11,
    fontWeight: "900",
    marginTop: 2,
  },
  shopOwnerReadinessValueReady: {
    color: "#256047",
  },
  requestSectionIntro: {
    paddingHorizontal: 4,
    paddingTop: 2,
  },
  requestSectionTitle: {
    color: "#22312d",
    fontSize: 18,
    fontWeight: "900",
    marginTop: 3,
  },
  requestSectionText: {
    color: "#6e7b76",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 3,
  },
  detailCard: {
    borderBottomWidth: 1,
    borderBottomColor: "#d8e0e8",
    paddingVertical: 14,
  },
  detailCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    paddingVertical: 2,
  },
  detailCardHeaderOpen: {
    paddingBottom: 13,
    borderBottomWidth: 1,
    borderBottomColor: "#efede7",
  },
  detailCardIcon: {
    width: 24,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  detailCardHeading: {
    flex: 1,
  },
  detailCardTitle: {
    color: "#22312d",
    fontSize: 16,
    fontWeight: "900",
  },
  detailCardSubtitle: {
    color: "#7a8580",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 2,
  },
  detailCardBody: {
    paddingTop: 6,
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingVertical: 10,
    gap: 10,
  },
  infoRowIcon: {
    width: 22,
    marginTop: 3,
    textAlign: "center",
  },
  infoRowCopy: {
    flex: 1,
  },
  infoRowLabel: {
    color: "#7a8580",
    fontSize: 10,
    fontWeight: "900",
  },
  infoRowValue: {
    color: "#33413d",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 3,
  },
  infoRowValueStrong: {
    color: "#1d2d28",
    fontSize: 15,
    fontWeight: "800",
  },
  customPriceEditor: {
    borderTopWidth: 1,
    borderTopColor: "#efede7",
    marginTop: 3,
    paddingTop: 13,
    paddingBottom: 10,
  },
  customPriceLabel: {
    color: "#52615c",
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 7,
  },
  customPriceInputRow: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: "#b9c9c1",
    borderRadius: 10,
    backgroundColor: "#ffffff",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
  },
  customPriceCurrency: {
    color: "#2f6b55",
    fontSize: 18,
    fontWeight: "900",
    marginRight: 7,
  },
  customPriceInput: {
    flex: 1,
    color: "#22312d",
    fontSize: 16,
    fontWeight: "700",
    paddingVertical: 8,
  },
  customPriceHint: {
    color: "#7a8580",
    fontSize: 11,
    marginTop: 6,
  },
  attachmentSection: {
    borderTopWidth: 1,
    borderTopColor: "#efede7",
    paddingTop: 13,
    marginTop: 3,
  },
  attachmentLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 10,
  },
  attachmentLabel: {
    color: "#52615c",
    fontSize: 12,
    fontWeight: "900",
  },
  attachmentHint: {
    color: "#88918d",
    fontSize: 11,
    textAlign: "center",
    marginTop: -7,
  },
  embeddedPhoto: {
    marginBottom: 10,
  },
  tributeBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    borderRadius: 16,
    backgroundColor: "#faf5ee",
    padding: 13,
    marginTop: 5,
  },
  tributeCopy: {
    flex: 1,
  },
  tributeText: {
    color: "#4d463d",
    fontSize: 14,
    lineHeight: 21,
    fontStyle: "italic",
    marginTop: 4,
  },
  datePairRow: {
    flexDirection: "row",
    alignItems: "stretch",
    borderRadius: 16,
    backgroundColor: "#f4f7f5",
    paddingVertical: 13,
    paddingHorizontal: 10,
    marginVertical: 5,
  },
  datePairItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
  },
  datePairDivider: {
    width: 1,
    backgroundColor: "#d9e0dc",
  },
  datePairLabel: {
    color: "#7b8782",
    fontSize: 9,
    fontWeight: "900",
  },
  datePairValue: {
    color: "#24332f",
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 4,
  },
  checklistProgressRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 12,
    marginBottom: 7,
  },
  checklistProgressText: {
    color: "#4c5c56",
    fontSize: 12,
    fontWeight: "800",
  },
  checklistProgressPercent: {
    color: "#2f6b55",
    fontSize: 12,
    fontWeight: "900",
  },
  checklistProgressTrack: {
    height: 7,
    borderRadius: 999,
    backgroundColor: "#e6ece9",
    overflow: "hidden",
  },
  checklistProgressFill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: "#3c7b61",
  },
  checklistLoadingRow: {
    minHeight: 84,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
  },
  checklistLoadingText: {
    color: "#71807a",
    fontSize: 12,
    fontWeight: "700",
  },
  checklistItems: {
    gap: 8,
    marginTop: 14,
  },
  checklistItem: {
    minHeight: 68,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 11,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#e2e5e2",
    backgroundColor: "#fbfcfb",
    padding: 11,
  },
  checklistItemChecked: {
    borderColor: "#cce0d6",
    backgroundColor: "#f0f8f4",
  },
  checklistItemLocked: {
    opacity: 0.66,
  },
  checklistCheckbox: {
    width: 32,
    height: 32,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: "#d4dbd7",
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  checklistCheckboxChecked: {
    borderColor: "#2f6b55",
    backgroundColor: "#2f6b55",
  },
  checklistItemCopy: {
    flex: 1,
  },
  checklistItemLabel: {
    color: "#33423d",
    fontSize: 13,
    fontWeight: "900",
  },
  checklistItemLabelChecked: {
    color: "#245541",
  },
  checklistItemDescription: {
    color: "#7b8782",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 3,
  },
  checklistErrorCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#f0c9c5",
    backgroundColor: "#fff3f1",
    padding: 10,
    marginTop: 12,
  },
  checklistErrorCopy: {
    flex: 1,
  },
  checklistErrorTitle: {
    color: "#873f3a",
    fontSize: 11,
    fontWeight: "900",
  },
  checklistErrorText: {
    color: "#9a5c56",
    fontSize: 10,
    lineHeight: 14,
    marginTop: 2,
  },
  checklistRetryButton: {
    borderRadius: 10,
    backgroundColor: "#ffffff",
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  checklistRetryText: {
    color: "#873f3a",
    fontSize: 10,
    fontWeight: "900",
  },
  checklistPrivacyNote: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 12,
  },
  checklistPrivacyText: {
    color: "#77847f",
    fontSize: 10,
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 5,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: "900",
  },
  photoFrame: {
    width: "100%",
    borderRadius: 16,
    backgroundColor: "#f0ede5",
    borderWidth: 1,
    borderColor: "#e6e3da",
    marginBottom: 14,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  photoFrameNatural: {
    height: undefined,
  },
  photoFrameWhite: {
    backgroundColor: "#ffffff",
  },
  photoImage: {
    width: "100%",
  },
  photoViewerOverlay: {
    flex: 1,
    backgroundColor: "rgba(12, 10, 8, 0.94)",
    justifyContent: "center",
    alignItems: "center",
  },
  photoViewerClose: {
    position: "absolute",
    top: 54,
    right: 20,
    zIndex: 2,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(255, 255, 255, 0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  photoViewerImage: {
    width: "100%",
    height: "100%",
  },
  detailSectionTitle: {
    color: "#22312d",
    fontSize: 15,
    fontWeight: "900",
    marginTop: 18,
    marginBottom: 2,
  },
  detailLabel: {
    color: "#53615d",
    fontSize: 12,
    fontWeight: "900",
    marginTop: 10,
    marginBottom: 4,
  },
  detailValue: {
    color: "#22312d",
    fontSize: 14,
    lineHeight: 20,
  },
  actionStack: {
    gap: 10,
    marginTop: 18,
  },
  contactActionRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 16,
  },
  contactIdentityRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingBottom: 13,
    marginBottom: 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#e6e3da",
  },
  contactIdentityAvatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: "#e8efe9" },
  contactIdentityFallback: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: "#e8efe9" },
  contactIdentityCopy: { flex: 1, minWidth: 0 },
  contactIdentityName: { color: "#22312d", fontSize: 14, fontWeight: "900" },
  contactIdentityCaption: { color: "#77827d", fontSize: 11, marginTop: 3 },
  contactActionButton: {
    flex: 1,
    minHeight: 42,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#d9d6cd",
    backgroundColor: "#fbfaf7",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  contactActionButtonText: {
    color: "#22312d",
    fontSize: 13,
    fontWeight: "900",
  },
  acceptButton: {
    minHeight: 48,
    borderRadius: 16,
    backgroundColor: "#22312d",
    alignItems: "center",
    justifyContent: "center",
  },
  acceptButtonText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "900",
  },
  declineButton: {
    minHeight: 48,
    borderRadius: 16,
    backgroundColor: "#fee2e2",
    borderWidth: 1,
    borderColor: "#fecaca",
    alignItems: "center",
    justifyContent: "center",
  },
  declineButtonText: {
    color: "#991b1b",
    fontSize: 14,
    fontWeight: "900",
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  readonlyStatusCard: {
    marginTop: 18,
    borderRadius: 16,
    backgroundColor: "#ece9e3",
    padding: 14,
  },
  readonlyStatusTitle: {
    color: "#22312d",
    fontSize: 14,
    fontWeight: "900",
  },
  readonlyStatusText: {
    color: "#62706b",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4,
  },
  readReceiptCard: {
    marginTop: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#d9d6cd",
    backgroundColor: "#fbfaf7",
    padding: 14,
    flexDirection: "row",
    alignItems: "flex-start",
  },
  readReceiptIcon: {
    fontSize: 20,
    marginRight: 10,
    marginTop: 1,
  },
  readReceiptTextWrap: {
    flex: 1,
  },
  readReceiptTitle: {
    color: "#22312d",
    fontSize: 14,
    fontWeight: "900",
  },
  readReceiptSubtitle: {
    color: "#62706b",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 3,
  },
  closeButton: {
    minHeight: 46,
    borderRadius: 16,
    backgroundColor: "#ece9e3",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 14,
  },
  closeButtonText: {
    color: "#62706b",
    fontSize: 14,
    fontWeight: "900",
  },
  paymentSection: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#d6e2dc",
    backgroundColor: "#ffffff",
    padding: 16,
  },
  paymentHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    paddingBottom: 15,
    marginBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#edf1ef",
  },
  paymentHeaderIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: "#e7f3ed",
    alignItems: "center",
    justifyContent: "center",
  },
  paymentHeaderCopy: {
    flex: 1,
  },
  familyPaymentHeaderChevron: {
    width: 30,
    height: 30,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#edf3f0",
  },
  paymentTitle: {
    color: "#22312d",
    fontSize: 17,
    fontWeight: "900",
  },
  paymentSubtitle: {
    color: "#74817c",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 3,
  },
  paymentAmountBadge: {
    alignItems: "flex-end",
    borderRadius: 12,
    backgroundColor: "#eff7f3",
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  paymentAmountCaption: {
    color: "#668174",
    fontSize: 8,
    fontWeight: "900",
  },
  paymentAmountText: {
    color: "#62706b",
    fontSize: 14,
    marginTop: 8,
  },
  paymentAmountStrong: {
    color: "#22312d",
    fontWeight: "900",
  },
  paymentNote: {
    color: "#62706b",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 12,
  },
  familyPaymentCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#d8e4de",
    backgroundColor: "#f8fbf9",
    overflow: "hidden",
    marginTop: 4,
  },
  familyPaymentToggle: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  familyPaymentToggleIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#e3f1ea",
  },
  familyPaymentToggleCopy: {
    flex: 1,
    minWidth: 0,
  },
  familyPaymentToggleTitle: {
    color: "#244b3d",
    fontSize: 13,
    fontWeight: "900",
  },
  familyPaymentToggleText: {
    color: "#728079",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 3,
  },
  familyPaymentDetails: {
    borderTopWidth: 1,
    borderTopColor: "#dce7e1",
    padding: 12,
    backgroundColor: "#ffffff",
  },
  familyReceiptSection: {
    borderTopWidth: 1,
    borderTopColor: "#e1e8e4",
    marginTop: 12,
    paddingTop: 6,
  },
  familyReceiptHeader: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 9,
  },
  familyReceiptIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#e6f2ec",
  },
  familyReceiptIconMissing: {
    backgroundColor: "#fff0ee",
  },
  familyReceiptCopy: {
    flex: 1,
    minWidth: 0,
  },
  familyReceiptTitle: {
    color: "#22312d",
    fontSize: 14,
    fontWeight: "900",
  },
  familyReceiptSubtitle: {
    color: "#74817c",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 2,
  },
  familyReceiptChevron: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f1f3f2",
  },
  familyReceiptBody: {
    borderRadius: 15,
    backgroundColor: "#f7f8f7",
    padding: 10,
    marginTop: 4,
    marginBottom: 4,
  },
  familyReceiptHint: {
    color: "#7d8580",
    fontSize: 11,
    textAlign: "center",
    marginTop: 7,
  },
  familyPaymentSafetyNote: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    borderRadius: 14,
    backgroundColor: "#eaf5ef",
    padding: 11,
    marginBottom: 5,
  },
  familyPaymentSafetyText: {
    flex: 1,
    color: "#3d6757",
    fontSize: 11,
    lineHeight: 16,
  },
  viewFamilyReceiptButton: {
    minHeight: 50,
    borderRadius: 15,
    backgroundColor: "#22312d",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 10,
    paddingHorizontal: 14,
  },
  viewFamilyReceiptButtonDisabled: {
    opacity: 0.48,
  },
  viewFamilyReceiptButtonText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "900",
  },
  familyPaymentProofLabel: {
    color: "#806b55",
    fontSize: 10,
    fontWeight: "900",
    marginTop: 14,
    marginBottom: 8,
  },
  familyPaymentMissingProof: {
    minHeight: 60,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#efceca",
    backgroundColor: "#fff7f6",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 12,
  },
  familyPaymentMissingProofText: {
    color: "#91463f",
    fontSize: 12,
    fontWeight: "800",
  },
  rejectReasonCard: {
    marginTop: 12,
    borderRadius: 14,
    backgroundColor: "#fef3c7",
    borderWidth: 1,
    borderColor: "#fde68a",
    padding: 12,
  },
  rejectReasonTitle: {
    color: "#86654a",
    fontSize: 13,
    fontWeight: "900",
  },
  rejectReasonText: {
    color: "#5c4a35",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4,
  },
  timelineList: {
    paddingTop: 10,
  },
  timelineItem: {
    minHeight: 56,
    flexDirection: "row",
  },
  timelineRail: {
    width: 26,
    alignItems: "center",
  },
  timelineDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#8c9994",
    alignItems: "center",
    justifyContent: "center",
  },
  timelineDotActive: {
    backgroundColor: "#2f6b55",
  },
  timelineLine: {
    flex: 1,
    width: 2,
    backgroundColor: "#dce5e1",
  },
  timelineCopy: {
    flex: 1,
    paddingLeft: 8,
    paddingBottom: 14,
  },
  timelineLabel: {
    color: "#263631",
    fontSize: 13,
    fontWeight: "900",
  },
  timelineValue: {
    color: "#7b8782",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 3,
  },
  paymentSetupClearButton: {
    minHeight: 42,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  paymentSetupClearButtonText: {
    color: "#991b1b",
    fontSize: 13,
    fontWeight: "900",
  },
  paymentSetupInput: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#d2d7d1",
    backgroundColor: "#fcfcfb",
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: "#22312d",
    fontSize: 14,
    marginTop: 6,
  },
  paymentSetupReasonInput: {
    minHeight: 96,
    textAlignVertical: "top",
  },
  uploadProofButton: {
    minHeight: 52,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#bba995",
    backgroundColor: "#fbfaf7",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 6,
    marginBottom: 14,
  },
  uploadProofButtonText: {
    color: "#7f6653",
    fontSize: 13,
    fontWeight: "900",
  },
  removeProofButton: {
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -8,
    marginBottom: 12,
  },
  removeProofButtonText: {
    color: "#991b1b",
    fontSize: 13,
    fontWeight: "900",
  },
  paymentSuccessScreen: {
    flex: 1,
    backgroundColor: "#101312",
  },
  paymentSuccessScroll: {
    flex: 1,
    backgroundColor: "#101312",
  },
  paymentSuccessContent: {
    flexGrow: 1,
  },
  paymentSuccessHero: {
    position: "relative",
    minHeight: 250,
    paddingHorizontal: 28,
    paddingTop: 40,
    paddingBottom: 32,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#101312",
  },
  paymentSuccessCloseButton: {
    position: "absolute",
    top: 16,
    right: 18,
    zIndex: 2,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(255, 255, 255, 0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  paymentSuccessBadge: {
    width: 58,
    height: 58,
    borderRadius: 12,
    backgroundColor: "#48c978",
    alignItems: "center",
    justifyContent: "center",
    transform: [{ rotate: "45deg" }],
    marginBottom: 26,
  },
  paymentSuccessCheck: {
    transform: [{ rotate: "-45deg" }],
  },
  paymentSuccessTitle: {
    color: "#ffffff",
    fontSize: 24,
    fontWeight: "900",
    textAlign: "center",
  },
  paymentSuccessMessage: {
    maxWidth: 330,
    color: "#aeb5b1",
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 8,
  },
  paymentSuccessBody: {
    flex: 1,
    backgroundColor: "#ffffff",
    paddingHorizontal: 24,
    paddingTop: 25,
    paddingBottom: 24,
  },
  paymentSuccessSectionTitle: {
    color: "#191c1b",
    fontSize: 16,
    fontWeight: "900",
    marginBottom: 16,
  },
  paymentSuccessDetails: {
    gap: 12,
  },
  paymentSuccessDetailRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 18,
  },
  paymentSuccessDetailLabel: {
    flexShrink: 0,
    color: "#686e6b",
    fontSize: 13,
    lineHeight: 19,
  },
  paymentSuccessDetailValue: {
    flex: 1,
    color: "#262a28",
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 19,
    textAlign: "right",
  },
  paymentSuccessDivider: {
    height: 1,
    backgroundColor: "#e5e7e6",
    marginVertical: 21,
  },
  paymentSuccessItemRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  paymentSuccessItemImage: {
    width: 58,
    height: 70,
    borderRadius: 10,
    backgroundColor: "#f1f3f2",
  },
  paymentSuccessItemFallback: {
    alignItems: "center",
    justifyContent: "center",
  },
  paymentSuccessItemCopy: {
    flex: 1,
    paddingHorizontal: 13,
  },
  paymentSuccessItemName: {
    color: "#202422",
    fontSize: 14,
    fontWeight: "800",
    lineHeight: 19,
  },
  paymentSuccessItemMeta: {
    color: "#7d8580",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  paymentSuccessItemAmount: {
    color: "#202422",
    fontSize: 14,
    fontWeight: "800",
    textAlign: "right",
  },
  paymentSuccessTotalRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 28,
  },
  paymentSuccessTotalLabel: {
    color: "#686e6b",
    fontSize: 14,
  },
  paymentSuccessTotalValue: {
    color: "#151817",
    fontSize: 18,
    fontWeight: "900",
  },
  paymentSuccessTrackButton: {
    minHeight: 52,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: "#bf7fd5",
    backgroundColor: "#f8eefa",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: "auto",
  },
  paymentSuccessTrackText: {
    color: "#315f50",
    fontSize: 14,
    fontWeight: "900",
  },
  stickyActionContainer: {
    borderTopWidth: 1,
    borderTopColor: "#d9dfdc",
    backgroundColor: "#ffffff",
    paddingHorizontal: 16,
    paddingTop: 11,
    paddingBottom: 10,
  },
  stickyActionSummary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 9,
  },
  stickyActionIcon: {
    width: 36,
    height: 36,
    borderRadius: 13,
    backgroundColor: "#eaf3ef",
    alignItems: "center",
    justifyContent: "center",
  },
  stickyActionCopy: {
    flex: 1,
  },
  stickyActionContext: {
    color: "#466458",
    fontSize: 11,
    fontWeight: "800",
  },
  stickyActionHelper: {
    color: "#717e79",
    fontSize: 11,
    lineHeight: 15,
    marginTop: 2,
  },
  stickyActionButton: {
    minHeight: 48,
    borderRadius: 15,
    backgroundColor: "#223f36",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 16,
  },
  stickyActionButtonDisabled: {
    backgroundColor: "#85918c",
  },
  stickyActionButtonText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "900",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 12, 10, 0.58)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  modalCard: {
    width: "100%",
    maxWidth: 480,
    maxHeight: "86%",
    borderRadius: 16,
    backgroundColor: "#f8f6f2",
    borderWidth: 1,
    borderColor: "#d9d6cd",
    padding: 18,
  },
  modalTitle: {
    color: "#22312d",
    fontSize: 22,
    fontWeight: "900",
  },
  modalSubtitle: {
    color: "#8b7255",
    fontSize: 13,
    fontWeight: "800",
    marginTop: 4,
    marginBottom: 14,
  },
  payoutStatusContainer: {
    marginTop: 8,
    padding: 12,
    backgroundColor: "#f0fdf4",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#bbf7d0",
  },
  payoutStatusHeader: {
    fontWeight: "700",
    color: "#166534",
    fontSize: 13,
  },
  payoutStatusBody: {
    color: "#15803d",
    fontSize: 12,
    marginTop: 3,
  },
  payoutWithdrawalHint: {
    color: "#65736d",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 8,
    textAlign: "center",
  },
});
