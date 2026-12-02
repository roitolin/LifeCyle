import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import AsyncStorage from '@react-native-async-storage/async-storage';
import { invalidateMobileMarketplace } from "@/utils/marketplaceRefresh";
import ContentSkeleton, { ChartPlotPlaceholder, ContentReveal, MetricPlaceholders, SkeletonBlock } from '@/components/ContentSkeleton';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { LineChart, PieChart, type lineDataItem } from "react-native-gifted-charts";
import { AppBackButton, KeyboardAwareScrollView } from "@/components";
import AnimatedRemoteImage from "@/components/AnimatedRemoteImage";
import AnimatedCountBadge from "@/components/AnimatedCountBadge";
import { supabase } from "@/services/supabaseClient";
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { useIncomingShopRequests } from '@/hooks/useIncomingShopRequests';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import Reanimated, { FadeInDown, FadeOut, ReduceMotion } from 'react-native-reanimated';
import * as ImagePicker from "@/utils/permissionImagePicker";
import { auth, uploadShopImage } from "@/services";
import { formatPhilippinePeso } from "@/utils/funeralCatalog";
import {
  computeSalesOverview,
  formatCompactPeso,
  type SalesOverview,
} from "@/utils/salesAnalytics";
import { hapticSuccess } from "@/utils/haptics";
import { isNewShopRequest, type ShopRequestViewState } from '@/utils/serviceRequestFlow';
import { useConfirmation, useConfirmationDialog } from '@/providers/ConfirmationProvider';

type ShopStatus = "none" | "pending" | "verified" | "live" | "offline" | "rejected";
const incomingNoticeEnter = FadeInDown.duration(280).reduceMotion(ReduceMotion.System);
const incomingNoticeExit = FadeOut.duration(160).reduceMotion(ReduceMotion.System);

const hasShopCenterAccess = (status: ShopStatus) =>
  status === "verified" || status === "live" || status === "offline";
type ProductTab = "all" | "available" | "soldout";
type CenterSection = "overview" | "payments" | "products";
type IoniconName = ComponentProps<typeof Ionicons>["name"];

type ShopInfo = {
  shopName?: string;
  bio?: string | null;
  shopAddress?: string;
  shopPhoneNumber?: string;
  shopImageUrl?: string | null;
  coverImageUrl?: string | null;
  paidUntil?: string | null;
  serviceFeeAmount?: number | string | null;
};

type ShopPayment = {
  id: string;
  status: string;
  amount: number;
  createdAt: string;
  verifiedAt?: string | null;
  expiresAt?: string | null;
  paymentProvider?: string;
};

type ServiceRequest = ShopRequestViewState & {
  id: string;
  requesterId: string;
  shopId: string;
  productId: string;
  productName: string;
  productPrice?: string;
  productImageUrl?: string | null;
  variationName?: string | null;
  requestType?: string;
  customDesignNotes?: string | null;
  deceasedFullName?: string;
  familyCoordinatorName?: string;
  contactNumber?: string;
  wakeStartDate?: string | null;
  wakeEndDate?: string | null;
  burialTime?: string | null;
  status: string;
  createdAt?: string;
  paymentAmount?: number | string | null;
  paymentPayerName?: string | null;
  paymentGcashName?: string | null;
  paymentGcashNumber?: string | null;
  paymentReferenceNumber?: string | null;
  paymentProofImageUrl?: string | null;
  paymentSubmittedAt?: any;
  paymentVerifiedAt?: any;
  paymentRejectionReason?: string | null;
  completedAt?: string | null;
  acceptedAt?: string | null;
  declinedAt?: string | null;
  cancelledAt?: string | null;
};

const isCustomCasketRequest = (request: ServiceRequest) =>
  request.requestType === "custom_casket" || request.productId === "custom_casket_design";

const dedupeServiceRequests = (requests: ServiceRequest[]) => {
  const seen = new Map<string, ServiceRequest>();
  return requests.filter((request) => {
    if (!isCustomCasketRequest(request)) return true;
    const signature = [
      request.requesterId,
      request.shopId,
      request.productId,
      request.deceasedFullName,
      request.contactNumber,
      request.wakeStartDate,
      request.wakeEndDate,
      request.burialTime,
      request.customDesignNotes,
    ].map((value) => String(value || "").trim().toLowerCase()).join("|");
    const previous = seen.get(signature);
    const currentTime = Date.parse(String(request.createdAt || ""));
    const previousTime = previous ? Date.parse(String(previous.createdAt || "")) : NaN;
    if (
      previous &&
      Number.isFinite(currentTime) &&
      Number.isFinite(previousTime) &&
      Math.abs(currentTime - previousTime) <= 2 * 60 * 1000
    ) return false;
    seen.set(signature, request);
    return true;
  });
};

type BusinessInfo = {
  individualRegisteredName?: string;
  businessName?: string;
  generalLocation?: string;
  registeredAddress?: string;
  zipCode?: string;
  tin?: string;
  vatRegistrationStatus?: string;
};

type ProductVariation = {
  name: string;
  imageUrl?: string | null;
};

type ShopProduct = {
  id: string;
  name: string;
  description: string;
  price: string;
  stock?: number;
  imageUrl?: string | null;
  galleryImageUrls?: string[];
  hasVariations?: boolean;
  variations?: ProductVariation[];
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

type ProductCardProps = {
  item: ShopProduct;
  onPress: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onToggle: () => void;
};

type ShopTool = {
  key: string;
  label: string;
  description: string;
  icon: IoniconName;
  badge: number;
  urgent: boolean;
  onPress: () => void;
};

type AnalyticsChartDatum = {
  label: string;
  value: number;
};

type PerformanceChartMetric = "revenue" | "cases";

type AnalyticsAreaChartProps = {
  data: AnalyticsChartDatum[];
  width: number;
  color: string;
  fillColor: string;
  accessibilityTitle: string;
  formatValue?: (value: number) => string;
};

function AnalyticsAreaChart({
  data,
  width,
  color,
  fillColor,
  accessibilityTitle,
  formatValue = (value) => String(Math.round(value)),
}: AnalyticsAreaChartProps) {
  const reducedMotion = useReducedMotion();
  const chartData = useMemo<lineDataItem[]>(
    () => data.map((item) => ({ label: item.label, value: item.value })),
    [data]
  );
  const chartMax = useMemo(() => {
    const highestValue = Math.max(1, ...data.map((item) => item.value));
    if (highestValue <= 4) return 4;
    const roughStep = highestValue / 4;
    const magnitude = 10 ** Math.floor(Math.log10(roughStep));
    return Math.ceil(roughStep / magnitude) * magnitude * 4;
  }, [data]);
  const accessibilitySummary = data
    .map((item) => `${item.label} ${formatValue(item.value)}`)
    .join(", ");

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${accessibilityTitle}. ${accessibilitySummary}`}
      style={styles.giftedChartCanvas}
    >
      <LineChart
        data={chartData}
        width={width}
        height={156}
        maxValue={chartMax}
        noOfSections={4}
        adjustToWidth
        disableScroll
        areaChart
        curved
        curvature={0.2}
        isAnimated={!reducedMotion}
        animateOnDataChange={!reducedMotion}
        animationDuration={650}
        onDataChangeAnimationDuration={500}
        color={color}
        thickness={3}
        dataPointsColor={color}
        dataPointsRadius={3}
        startFillColor={fillColor}
        endFillColor="#ffffff"
        startOpacity={0.28}
        endOpacity={0.02}
        yAxisThickness={0}
        yAxisLabelWidth={44}
        yAxisTextStyle={styles.chartAxisText}
        formatYLabel={(label) => formatValue(Number(label))}
        xAxisThickness={1}
        xAxisColor="#dfe5e1"
        xAxisLabelTextStyle={styles.chartAxisText}
        rulesColor="#e4e9e6"
        rulesType="dashed"
        dashWidth={4}
        dashGap={5}
        initialSpacing={12}
        endSpacing={12}
        pointerConfig={{
          pointerColor: color,
          pointerStripColor: "#aab5b0",
          pointerStripWidth: 1,
          pointerStripUptoDataPoint: true,
          radius: 5,
          activatePointersOnLongPress: true,
          activatePointersDelay: 120,
          pointerVanishDelay: 1200,
          pointerLabelWidth: 116,
          pointerLabelHeight: 54,
          autoAdjustPointerLabelPosition: true,
          pointerLabelComponent: (items: lineDataItem[]) => {
            const selectedPoint = items?.[0];
            const selectedValue = Number(selectedPoint?.value || 0);
            return (
              <View style={styles.chartTooltip}>
                <Text style={styles.chartTooltipLabel}>{selectedPoint?.label || "Month"}</Text>
                <Text style={[styles.chartTooltipValue, { color }]}>{formatValue(selectedValue)}</Text>
              </View>
            );
          },
        }}
      />
    </View>
  );
}

function AnalyticsDonutChart({
  data,
  radius,
  total,
  completionRate,
}: {
  data: { label: string; value: number; color: string }[];
  radius: number;
  total: number;
  completionRate: number;
}) {
  const reducedMotion = useReducedMotion();
  const chartData = useMemo(
    () => data.map((item) => ({
      value: item.value,
      color: item.color,
      tooltipText: `${item.label}: ${item.value}`,
    })),
    [data]
  );

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Request status. ${data.map((item) => `${item.label} ${item.value}`).join(", ")}`}
      style={styles.giftedDonutCanvas}
    >
      <PieChart
        data={chartData}
        radius={radius}
        donut
        innerRadius={Math.round(radius * 0.66)}
        innerCircleColor="#f5f7f4"
        strokeWidth={3}
        strokeColor="#f5f7f4"
        showTooltip
        focusOnPress
        toggleFocusOnPress
        extraRadius={3}
        isAnimated={!reducedMotion}
        animationDuration={650}
        centerLabelComponent={() => (
          <View style={styles.donutCenterLabel}>
            <Text style={styles.donutCenterValue}>{completionRate}%</Text>
            <Text style={styles.donutCenterCaption}>completed</Text>
            <Text style={styles.donutCenterDetail}>{total} requests</Text>
          </View>
        )}
      />
    </View>
  );
}

function getProductState(item: ShopProduct): ProductTab {
  if (!item.active || (item.stock ?? 0) <= 0) return "soldout";
  return "available";
}

function getPrimaryProductImage(item?: ShopProduct | null) {
  if (!item) return null;
  return item.imageUrl || item.galleryImageUrls?.[0] || item.variations?.find((entry) => entry.imageUrl)?.imageUrl || null;
}

function getShopStatusMeta(status: ShopStatus, rejectionReason: string | null) {
  if (status === "live") {
    return {
      label: "Live",
      title: "Storefront is live",
      message: "Your shop is live and visible to families. Manage your storefront and catalog here.",
      background: "#e6f7ff",
      border: "#91caff",
      text: "#0958d9",
      chipText: "#0958d9",
      chipBackground: "#f5fbff",
    };
  }

  if (status === "verified") {
    return {
      label: "Verified",
      title: "Storefront ready",
      message: "Your shop is approved. You can edit the storefront and manage your catalog.",
      background: "#e7f5ec",
      border: "#bfe3cc",
      text: "#1e5b3a",
      chipText: "#1e5b3a",
      chipBackground: "#f7fffa",
    };
  }

  if (status === "offline") {
    return {
      label: "Offline",
      title: "Storefront is offline",
      message: "Your shop is currently hidden from buyers. You can still edit the storefront and manage your catalog.",
      background: "#f0f0f0",
      border: "#d9d9d9",
      text: "#595959",
      chipText: "#595959",
      chipBackground: "#fafafa",
    };
  }

  if (status === "pending") {
    return {
      label: "Pending Review",
      title: "Waiting for approval",
      message: "Your shop profile is under review. You can still look around while you wait.",
      background: "#fff4e5",
      border: "#f2d2a2",
      text: "#9a5417",
      chipText: "#8a4a13",
      chipBackground: "#fffaf3",
    };
  }

  if (status === "rejected") {
    return {
      label: "Needs Changes",
      title: "Profile needs updates",
      message: rejectionReason || "Your last submission needs changes before it can be approved again.",
      background: "#fdecec",
      border: "#f3c2c2",
      text: "#8f2525",
      chipText: "#8f2525",
      chipBackground: "#fff8f8",
    };
  }

  return {
    label: "Setup Needed",
    title: "Finish your storefront setup",
    message: "Complete your shop registration so families can view your storefront and products.",
    background: "#f2ede6",
    border: "#dfd4c6",
    text: "#65584d",
    chipText: "#65584d",
    chipBackground: "#fffdfa",
  };
}

function formatUpdatedAt(value: string) {
  if (!value) return "Recently updated";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "Recently updated";
  return `Updated ${parsed.toLocaleDateString()}`;
}

function formatSubscriptionDate(value?: string | null) {
  if (!value) return "Not set";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "Not set";
  return parsed.toLocaleDateString([], { year: "numeric", month: "short", day: "numeric" });
}

function getDaysRemaining(value?: string | null) {
  if (!value) return 0;
  const target = new Date(value).getTime();
  if (Number.isNaN(target)) return 0;
  return Math.max(0, Math.ceil((target - Date.now()) / (24 * 60 * 60 * 1000)));
}

function getRequestStatusLabel(status?: string) {
  const normalized = String(status || "pending").toLowerCase();
  switch (normalized) {
    case "pending_shop_acceptance": return "Needs Response";
    case "accepted_by_shop": return "Accepted";
    case "paid_waiting_for_split":
    case "payment_verified": return "Payment Confirmed";
    case "commission_failed": return "Payout Review";
    case "awaiting_customer_confirmation": return "Awaiting Family Confirmation";
    case "declined_by_shop": return "Declined";
    case "cancelled_by_requester": return "Cancelled";
    default: return normalized.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
  }
}

function ProductStateBadge({ state }: { state: ProductTab }) {
  const label = state === "available" ? "AVAILABLE" : "SOLD OUT";
  const toneStyle = state === "available" ? styles.stateLive : styles.stateSold;

  return (
    <View style={[styles.stateBadge, toneStyle]}>
      <Text style={styles.stateBadgeText}>{label}</Text>
    </View>
  );
}

function ProductCard({ item, onPress, onEdit, onDelete, onToggle }: ProductCardProps) {
  const productState = getProductState(item);
  const productImage = getPrimaryProductImage(item);

  return (
    <TouchableOpacity activeOpacity={0.92} style={styles.productCard} onPress={onPress}>
      <View style={styles.productSummaryRow}>
        {productImage ? (
          <Image source={{ uri: productImage }} style={styles.productImage} resizeMode="cover" />
        ) : (
          <View style={styles.productImageFallback}>
            <Ionicons name="image-outline" size={24} color="#9aa39d" />
          </View>
        )}

        <View style={styles.productBody}>
          <View style={styles.productTopRow}>
            <Text style={styles.productName} numberOfLines={1}>
              {item.name}
            </Text>
            <ProductStateBadge state={productState} />
          </View>

          <Text style={styles.productPrice}>{formatPhilippinePeso(item.price)}</Text>
          <Text style={styles.productMeta}>
            Stock {item.stock ?? 0}
            {item.hasVariations && item.variations?.length ? ` | ${item.variations.length} variations` : ""}
          </Text>
          <Text style={styles.productDescription} numberOfLines={2}>
            {item.description || "No description yet."}
          </Text>
          <Text style={styles.productUpdatedText}>{formatUpdatedAt(item.updatedAt)}</Text>
        </View>
      </View>

      <View style={styles.productActionRow}>
        <TouchableOpacity style={styles.inlinePrimaryButton} onPress={onEdit}>
          <Ionicons name="create-outline" size={14} color="#ffffff" />
          <Text style={styles.inlinePrimaryButtonText}>Edit</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.inlineToggleButton} onPress={onToggle}>
          <Ionicons name={item.active ? "pause-outline" : "play-outline"} size={14} color="#58645f" />
          <Text style={styles.inlineToggleButtonText}>{item.active ? "Pause" : "Activate"}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`Delete ${item.name}`}
          style={styles.inlineDangerButton}
          onPress={onDelete}
        >
          <Ionicons name="trash-outline" size={16} color="#991b1b" />
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );
}

function DetailRow({ icon, label, value }: { icon: IoniconName; label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <View style={styles.detailIconWrap}>
        <Ionicons name={icon} size={16} color="#7f6653" />
      </View>
      <View style={styles.detailCopy}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={styles.detailValue}>{value}</Text>
      </View>
    </View>
  );
}

export default function FuneralShopCenterScreen({ navigation }: any) {
  const showConfirmation = useConfirmation();
  const { showConfirmation: showModalConfirmation, dialog: modalConfirmation, isOpen: isModalConfirmationOpen, closeDialog: closeModalConfirmation } = useConfirmationDialog(true);
  const insets = useSafeAreaInsets();
  const { width: viewportWidth } = useWindowDimensions();
  const usesSidebarMenu = Platform.OS !== "web" || viewportWidth < 768;
  const analyticsChartWidth = Math.max(190, Math.min(viewportWidth - 88, 700));
  const analyticsDonutRadius = viewportWidth < 360 ? 70 : 80;
  const sidebarWidth = Math.min(Math.max(viewportWidth * 0.88, 280), 360);
  const reduceSidebarMotion = useReducedMotion();
  const [sidebarProgress] = useState(() => new Animated.Value(0));
  const sidebarTranslateX = useMemo(() => sidebarProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [sidebarWidth, 0],
  }), [sidebarProgress, sidebarWidth]);
  const sidebarOpenFrame = useRef<number | null>(null);
  useEffect(() => () => {
    if (sidebarOpenFrame.current !== null) cancelAnimationFrame(sidebarOpenFrame.current);
    sidebarProgress.stopAnimation();
  }, [sidebarProgress]);
  const [dashboardNow] = useState(() => Date.now());

  const [loading, setLoading] = useState(true);
  const [savingShop, setSavingShop] = useState(false);
  const [savingStatus, setSavingStatus] = useState(false);
  const [updatingRequestId, setUpdatingRequestId] = useState<string | null>(null);
  const [uploadingShopImage, setUploadingShopImage] = useState(false);
  const [uploadingShopCover, setUploadingShopCover] = useState(false);

  const [shopStatus, setShopStatus] = useState<ShopStatus>("none");
  const [shopId, setShopId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState<string | null>(null);
  const [shopInfo, setShopInfo] = useState<ShopInfo | null>(null);
  const [businessInfo, setBusinessInfo] = useState<BusinessInfo | null>(null);
  const [products, setProducts] = useState<ShopProduct[]>([]);
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [payment, setPayment] = useState<ShopPayment | null>(null);
  const [analytics, setAnalytics] = useState<SalesOverview | null>(null);

  const [shopNameInput, setShopNameInput] = useState("");
  const [shopBioInput, setShopBioInput] = useState("");
  const [shopAddressInput, setShopAddressInput] = useState("");
  const [shopPhoneInput, setShopPhoneInput] = useState("");
  const [shopImageUrl, setShopImageUrl] = useState<string | null>(null);
  const [coverImageUrl, setCoverImageUrl] = useState<string | null>(null);

  const [paymentSettingsVisible, setPaymentSettingsVisible] = useState(false);
  const [paymentFeeInput, setPaymentFeeInput] = useState("");
  const [savingPayment, setSavingPayment] = useState(false);

  const [productTab, setProductTab] = useState<ProductTab>("all");
  const [centerSection] = useState<CenterSection>("overview");
  const [performanceChartMetric, setPerformanceChartMetric] = useState<PerformanceChartMetric>("revenue");

  // Revenue goal tracker
  const GOAL_STORAGE_KEY = 'shop_monthly_revenue_goal';
  const [goalAmount, setGoalAmount] = useState<number>(0);
  const [goalModalVisible, setGoalModalVisible] = useState(false);
  const [goalInput, setGoalInput] = useState('');
  const [savingGoal, setSavingGoal] = useState(false);

  const [sidebarVisible, setSidebarVisible] = useState(false);
  const [shopDetailsVisible, setShopDetailsVisible] = useState(false);
  const [shopDetailsEditable, setShopDetailsEditable] = useState(false);

  const [rejectPaymentVisible, setRejectPaymentVisible] = useState(false);
  const [rejectPaymentRequest, setRejectPaymentRequest] = useState<ServiceRequest | null>(null);
  const [rejectPaymentText, setRejectPaymentText] = useState("");
  const [rejectingPayment, setRejectingPayment] = useState(false);
  const [receiptRequest, setReceiptRequest] = useState<ServiceRequest | null>(null);

  const hasLoadedShop = useRef(false);
  const { arrivals, handleInsert, dismiss: dismissArrivals } = useIncomingShopRequests(shopId);
  const loadData = useCallback(async (background = false) => {
    if (!background && !hasLoadedShop.current) setLoading(true);
    try {
      let userId = auth.currentUser?.uid || null;

      if (!userId) {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        userId = sessionData.session?.user?.id || null;
      }

      if (!userId) {
        setShopId(null);
        setShopStatus("none");
        setShopInfo(null);
        setBusinessInfo(null);
        setProducts([]);
        setRequests([]);
        setPayment(null);
        setAnalytics(null);
        return;
      }

      setShopId(userId);

      const sixMonthsAgo = new Date();
      sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5);
      sixMonthsAgo.setDate(1);
      sixMonthsAgo.setHours(0, 0, 0, 0);

      const [shopResult, productResult, requestResult, analyticsResult, paymentResult] = await Promise.all([
        supabase
          .from("funeral_shops")
          .select("*")
          .eq("id", userId)
          .maybeSingle(),
        supabase
          .from("funeral_products")
          .select(`
            *,
            funeral_product_variations ( name, imageUrl ),
            funeral_product_images ( imageUrl, displayOrder )
          `)
          .eq("shopId", userId),
        supabase
          .from("funeral_service_requests")
          .select("*")
          .eq("shopId", userId)
          .order("createdAt", { ascending: false })
          .limit(50),
        supabase
          .from("funeral_service_requests")
          .select("id, status, productPrice, paymentAmount, createdAt, paymentVerifiedAt, completedAt, acceptedAt, declinedAt, cancelledAt")
          .eq("shopId", userId)
          .gte("createdAt", sixMonthsAgo.toISOString())
          .limit(2000),
        supabase
          .from("shop_payments")
          .select('id, status, amount, "createdAt", "verifiedAt", "expiresAt", "paymentProvider"')
          .eq("shopId", userId)
          .order("createdAt", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      const { data: shopData, error: shopError } = shopResult;
      if (shopError) throw shopError;

      const currentShopStatus = (shopData?.status || "none") as ShopStatus;

      if (!shopData) {
        navigation.replace("ShopInformation");
        return;
      }

      if (currentShopStatus === "rejected") {
        navigation.replace("ShopInformation", { draft: shopData });
        Alert.alert(
          "Registration Needs Changes",
          shopData.rejectionReason || "Update your shop information and submit it again for admin verification.",
        );
        return;
      }

      if (!hasShopCenterAccess(currentShopStatus)) {
        navigation.replace("ProfileMain");
        Alert.alert(
          "Registration Under Review",
          "Your shop registration must be verified by an administrator before you can access Shop Center.",
        );
        return;
      }

      const nextShopInfo: ShopInfo | null = shopData
        ? {
            shopName: shopData.shopName,
            bio: shopData.bio,
            shopAddress: shopData.shopAddress,
            shopPhoneNumber: shopData.shopPhoneNumber,
            shopImageUrl: shopData.shopImageUrl,
            coverImageUrl: shopData.coverImageUrl,
            paidUntil: shopData.paidUntil,
            serviceFeeAmount: shopData.serviceFeeAmount ?? null,
          }
        : null;

      const nextBusinessInfo: BusinessInfo | null = shopData
        ? {
            individualRegisteredName: shopData.individualRegisteredName,
            businessName: shopData.businessName,
            generalLocation: shopData.generalLocation,
            registeredAddress: shopData.registeredAddress,
            zipCode: shopData.zipCode,
            tin: shopData.tin,
            vatRegistrationStatus: shopData.vatRegistrationStatus ? "VAT Registered" : "Non Registered",
          }
        : null;

      setShopStatus(currentShopStatus);
      setRejectionReason(shopData?.rejectionReason || null);
      setShopInfo(nextShopInfo);
      setBusinessInfo(nextBusinessInfo);

      const { data: productRows, error: productError } = productResult;
      if (productError) throw productError;

      const nextProducts: ShopProduct[] = (productRows || []).map((row: any) => ({
        id: row.id,
        name: row.name,
        description: row.description || "",
        price: String(row.price),
        stock: row.stock,
        imageUrl: row.imageUrl,
        galleryImageUrls: (row.funeral_product_images || [])
          .sort((a: any, b: any) => (a.displayOrder || 0) - (b.displayOrder || 0))
          .map((img: any) => img.imageUrl),
        hasVariations: row.hasVariations,
        variations: (row.funeral_product_variations || []).map((v: any) => ({
          name: v.name,
          imageUrl: v.imageUrl,
        })),
        active: row.active,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      }));
      setProducts(nextProducts);

      const { data: requestRows, error: requestError } = requestResult;
      if (requestError) throw requestError;
      setRequests(dedupeServiceRequests((requestRows || []) as ServiceRequest[]));

      const { data: analyticsRows, error: analyticsError } = analyticsResult;
      if (analyticsError) throw analyticsError;
      setAnalytics(computeSalesOverview((analyticsRows || []) as ServiceRequest[]));

      const { data: paymentData, error: paymentError } = paymentResult;
      if (paymentError) throw paymentError;
      setPayment((paymentData as ShopPayment | null) || null);
      hasLoadedShop.current = true;

      if (!background) {
        setShopNameInput(String(nextShopInfo?.shopName || ""));
        setShopBioInput(String(nextShopInfo?.bio || ""));
        setShopAddressInput(String(nextShopInfo?.shopAddress || ""));
        setShopPhoneInput(String(nextShopInfo?.shopPhoneNumber || ""));
        setShopImageUrl((nextShopInfo?.shopImageUrl as string | null) || null);
        setCoverImageUrl((nextShopInfo?.coverImageUrl as string | null) || null);
      }
    } catch (error) {
      console.error(error);
      if (!background) Alert.alert("Error", "Failed to load shop center.");
    } finally {
      setLoading(false);
    }
  }, [navigation]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData])
  );

  useRealtimeRefresh([
    { table: 'funeral_service_requests', filter: `shopId=eq.${shopId}` },
    { table: 'shop_payments', filter: `shopId=eq.${shopId}` },
  ], () => loadData(true), Boolean(shopId) && !loading, handleInsert);

  const isVerified = hasShopCenterAccess(shopStatus);
  const statusMeta = getShopStatusMeta(shopStatus, rejectionReason);
  const paymentVerified = payment?.status === "verified";
  const subscriptionEnd = shopInfo?.paidUntil || null;
  const renewalPaymentReady = Boolean(
    paymentVerified
      && payment?.verifiedAt
      && subscriptionEnd
      && new Date(payment.verifiedAt).getTime() > new Date(subscriptionEnd).getTime()
  );
  const subscriptionExpired = Boolean(
    paymentVerified && subscriptionEnd && new Date(subscriptionEnd).getTime() <= dashboardNow && !renewalPaymentReady
  );
  const subscriptionActive = Boolean(
    paymentVerified && subscriptionEnd && new Date(subscriptionEnd).getTime() > dashboardNow
  );
  const subscriptionDaysLeft = getDaysRemaining(subscriptionEnd);
  const paymentSubmissions = useMemo(
    () =>
      requests.filter((item) => {
        const status = String(item.status || "").toLowerCase();
        return ["payment_submitted", "payment_verified"].includes(status) || Boolean(item.paymentProofImageUrl);
      }),
    [requests]
  );
  const sortedProducts = useMemo(
    () => [...products].sort((a: any, b: any) => (b.updatedAt || "").localeCompare(a.updatedAt || "")),
    [products]
  );
  const availableProducts = useMemo(() => sortedProducts.filter((item: any) => getProductState(item) === "available"), [sortedProducts]);
  const soldOutProducts = useMemo(() => sortedProducts.filter((item: any) => getProductState(item) === "soldout"), [sortedProducts]);
  const visibleProducts = productTab === "all" ? sortedProducts : productTab === "available" ? availableProducts : soldOutProducts;
  const newRequestCount = useMemo(() => requests.filter(isNewShopRequest).length, [requests]);
  const todoStats = useMemo(
    () => ({
      waitingForFamilyPayment: requests.filter((item) => String(item.status || "").toLowerCase() === "awaiting_payment").length,
      requestsToReview: requests.filter((item) => String(item.status || "").toLowerCase() === "pending_shop_acceptance").length,
      servicesToPrepare: requests.filter((item) => String(item.status || "").toLowerCase() === "payment_verified").length,
      paymentsToVerify: requests.filter((item) => String(item.status || "").toLowerCase() === "payment_submitted").length,
      completed: requests.filter((item) => String(item.status || "").toLowerCase() === "completed").length,
      soldOut: soldOutProducts.length,
    }),
    [requests, soldOutProducts]
  );
  const scheduledRequestCount = useMemo(
    () =>
      requests.filter((item) => {
        const status = String(item.status || "").toLowerCase();
        return Boolean(item.wakeStartDate || item.wakeEndDate) && !["declined_by_shop", "cancelled", "completed"].includes(status);
      }).length,
    [requests]
  );
  const attentionTotal =
    todoStats.requestsToReview + todoStats.paymentsToVerify + todoStats.servicesToPrepare + todoStats.soldOut;
  const shopDisplayName = shopInfo?.shopName || businessInfo?.businessName || "My Shop";
  const shopLocation = shopInfo?.shopAddress || businessInfo?.generalLocation || "Add your storefront location";
  const shopContact = shopInfo?.shopPhoneNumber || "Add your contact number";
  const paymentDraftReady = Number(paymentFeeInput) > 0;

  // Computed: upcoming scheduled services (next 5, sorted by wake start)
  const upcomingServices = useMemo(() => {
    const terminal = new Set(["declined_by_shop", "cancelled", "cancelled_by_requester", "completed"]);
    const now = dashboardNow;
    return requests
      .filter((r) => {
        const status = String(r.status || "").toLowerCase();
        if (terminal.has(status)) return false;
        const wakeDate = r.wakeStartDate ? new Date(r.wakeStartDate).getTime() : null;
        return Boolean(wakeDate && wakeDate >= now - 24 * 60 * 60 * 1000);
      })
      .sort((a, b) => {
        const ta = a.wakeStartDate ? new Date(a.wakeStartDate).getTime() : 0;
        const tb = b.wakeStartDate ? new Date(b.wakeStartDate).getTime() : 0;
        return ta - tb;
      })
      .slice(0, 3);
  }, [dashboardNow, requests]);

  // Computed: recent activity feed (last 6 meaningful events)
  const recentActivity = useMemo(() => {
    type ActivityItem = { id: string; title: string; subtitle: string; time: Date; icon: IoniconName; tint: string };
    const items: ActivityItem[] = [];
    for (const r of requests) {
      const status = String(r.status || "").toLowerCase();
      const name = r.familyCoordinatorName || r.deceasedFullName || "A family";
      const product = r.productName || "service";
      if (status === "pending_shop_acceptance" && r.createdAt) {
        items.push({ id: `${r.id}-req`, title: "New service request", subtitle: `${name} · ${product}`, time: new Date(r.createdAt), icon: "mail-outline", tint: "#d1a23e" });
      } else if (status === "payment_submitted" && r.paymentSubmittedAt) {
        items.push({ id: `${r.id}-pay`, title: "Payment submitted", subtitle: `${name} · ${product}`, time: new Date(r.paymentSubmittedAt), icon: "card-outline", tint: "#3e6f9e" });
      } else if (status === "payment_verified" && r.paymentVerifiedAt) {
        items.push({ id: `${r.id}-ver`, title: "Payment verified", subtitle: `${name} · ${product}`, time: new Date(r.paymentVerifiedAt), icon: "checkmark-circle-outline", tint: "#2f6b55" });
      } else if (status === "completed" && r.completedAt) {
        items.push({ id: `${r.id}-done`, title: "Service completed", subtitle: `${name} · ${product}`, time: new Date(r.completedAt), icon: "ribbon-outline", tint: "#22312d" });
      } else if (status === "declined_by_shop" && r.declinedAt) {
        items.push({ id: `${r.id}-dec`, title: "Request declined", subtitle: `${name} · ${product}`, time: new Date(r.declinedAt), icon: "close-circle-outline", tint: "#a84c48" });
      }
    }
    return items.sort((a, b) => b.time.getTime() - a.time.getTime()).slice(0, 4);
  }, [requests]);

  // Computed: product health summary
  const productHealth = useMemo(() => ({
    total: products.length,
    live: availableProducts.length,
    lowStock: products.filter((p) => p.active && (p.stock ?? 0) > 0 && (p.stock ?? 0) <= 3).length,
    unavailable: soldOutProducts.length,
  }), [products, availableProducts, soldOutProducts]);

  // Computed: today's revenue
  const todayRevenue = useMemo(() => {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    return requests
      .filter((r) => {
        const s = String(r.status || "").toLowerCase();
        if (!["payment_verified", "completed"].includes(s)) return false;
        const ts = r.paymentVerifiedAt || r.completedAt;
        if (!ts) return false;
        return new Date(ts).getTime() >= todayStart.getTime();
      })
      .reduce((sum, r) => sum + (Number(r.paymentAmount) || 0), 0);
  }, [requests]);

  // Monthly goal progress
  const goalProgress = useMemo(() => {
    if (!goalAmount || goalAmount <= 0 || !analytics) return null;
    const pct = Math.min(100, Math.round((analytics.revenueThisMonth / goalAmount) * 100));
    return { pct, current: analytics.revenueThisMonth, target: goalAmount };
  }, [goalAmount, analytics]);
  const revenueTrend = useMemo(() => {
    if (!analytics || analytics.monthlyRevenue.length < 2) return { label: "No prior month", positive: true };
    const current = analytics.monthlyRevenue.at(-1)?.value || 0;
    const previous = analytics.monthlyRevenue.at(-2)?.value || 0;
    if (previous === 0) {
      return {
        label: current > 0 ? "New revenue this month" : "No change from last month",
        positive: true,
      };
    }
    const change = Math.round(((current - previous) / previous) * 100);
    return {
      label: `${change >= 0 ? "+" : ""}${change}% from last month`,
      positive: change >= 0,
    };
  }, [analytics]);

  // Load stored revenue goal on mount
  useEffect(() => {
    AsyncStorage.getItem(GOAL_STORAGE_KEY).then((stored) => {
      const parsed = Number(stored);
      if (stored && Number.isFinite(parsed) && parsed > 0) {
        setGoalAmount(parsed);
      }
    }).catch(() => {});
  }, [GOAL_STORAGE_KEY]);

  const openGoalModal = () => {
    setGoalInput(goalAmount > 0 ? String(goalAmount) : '');
    setGoalModalVisible(true);
  };

  const closeGoalModal = () => {
    setGoalInput('');
    setGoalModalVisible(false);
  };

  const saveGoal = async () => {
    const parsed = Number(goalInput.trim().replace(/[^\d.]/g, ''));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      Alert.alert('Invalid Amount', 'Enter a valid monthly revenue target.');
      return;
    }
    setSavingGoal(true);
    try {
      await AsyncStorage.setItem(GOAL_STORAGE_KEY, String(parsed));
      setGoalAmount(parsed);
      setGoalModalVisible(false);
    } catch {
      Alert.alert('Error', 'Failed to save goal.');
    } finally {
      setSavingGoal(false);
    }
  };

  const clearGoal = () => {
    showModalConfirmation('Clear Goal?', 'The monthly revenue target will be removed.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear', style: 'destructive', onPress: async () => {
          await AsyncStorage.removeItem(GOAL_STORAGE_KEY).catch(() => {});
          setGoalAmount(0);
          setGoalModalVisible(false);
        },
      },
    ]);
  };

  const handleBack = () => {
    if (typeof navigation?.canGoBack === "function" && navigation.canGoBack()) {
      navigation.goBack();
      return;
    }

    navigation.navigate("ProfileMain");
  };

  const openShopSidebar = () => {
    if (sidebarOpenFrame.current !== null) {
      cancelAnimationFrame(sidebarOpenFrame.current);
      sidebarOpenFrame.current = null;
    }
    sidebarProgress.stopAnimation();
    setSidebarVisible(true);
    if (reduceSidebarMotion) {
      sidebarProgress.setValue(1);
      return;
    }
    sidebarOpenFrame.current = requestAnimationFrame(() => {
      sidebarOpenFrame.current = null;
      Animated.timing(sidebarProgress, {
        toValue: 1,
        duration: 260,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: true,
      }).start();
    });
  };

  const closeShopSidebar = (afterClose?: () => void) => {
    if (sidebarOpenFrame.current !== null) {
      cancelAnimationFrame(sidebarOpenFrame.current);
      sidebarOpenFrame.current = null;
    }
    sidebarProgress.stopAnimation();
    const finish = () => {
      setSidebarVisible(false);
      afterClose?.();
    };
    if (reduceSidebarMotion) {
      sidebarProgress.setValue(0);
      finish();
      return;
    }
    Animated.timing(sidebarProgress, {
      toValue: 0,
      duration: 220,
      easing: Easing.bezier(0.4, 0, 0.6, 1),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) finish();
    });
  };

  const runFromShopSidebar = (action: () => void) => {
    closeShopSidebar(action);
  };

  const resetShopDetailsDraft = () => {
    setShopNameInput(String(shopInfo?.shopName || ""));
    setShopBioInput(String(shopInfo?.bio || ""));
    setShopAddressInput(String(shopInfo?.shopAddress || ""));
    setShopPhoneInput(String(shopInfo?.shopPhoneNumber || ""));
    setShopImageUrl(shopInfo?.shopImageUrl || null);
    setCoverImageUrl(shopInfo?.coverImageUrl || null);
  };

  const openVerifiedScreen = (
    routeName: "ServiceRequestsInbox" | "ServiceSchedule" | "ShopMessages" | "ShopPayments" | "ShopCatalog" | "ShopPackages" | "ShopCustomers" | "ShopReports",
    featureName: string,
    params?: Record<string, unknown>
  ) => {
    if (!isVerified) {
      Alert.alert("Shop Approval Required", `Your shop must be approved before you can use ${featureName}.`);
      return;
    }

    navigation.navigate(routeName, params);
  };

  const closeShopDetails = () => {
    resetShopDetailsDraft();
    setShopDetailsVisible(false);
    setShopDetailsEditable(false);
  };

  const openLifeCyclePayments = () => navigation.navigate("LifeCyclePayments");

  const returnToMarketplace = () => {
    setSidebarVisible(false);
    const tabNavigator = navigation?.getParent?.();

    if (typeof tabNavigator?.navigate === "function") {
      tabNavigator.navigate("Home");
      return;
    }

    handleBack();
  };

  const handleGoLive = () => {
    const user = auth.currentUser;
    if (!user || shopStatus === "live" || savingStatus) return;

    if (!paymentVerified) {
      showConfirmation(
        "Payment Required",
        payment?.status === "pending" && payment.paymentProvider === "xendit"
          ? "Complete your online payment before your shop can go live."
          : payment?.status === "pending"
            ? "Your payment is still under admin review."
            : "Pay the LifeCycle registration fee online before going live.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Open Payment", onPress: openLifeCyclePayments },
        ]
      );
      return;
    }

    if (subscriptionExpired) {
      showConfirmation(
        "Subscription Expired",
        "Your subscription expired on " + formatSubscriptionDate(subscriptionEnd) + ". Renew online before going live again.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Renew Online", onPress: openLifeCyclePayments },
        ]
      );
      return;
    }

    const now = new Date();
    const currentEnd = subscriptionEnd ? new Date(subscriptionEnd) : null;
    const nextEnd = currentEnd && currentEnd.getTime() > now.getTime() ? currentEnd : new Date(now);
    if (!currentEnd || currentEnd.getTime() <= now.getTime()) {
      nextEnd.setMonth(nextEnd.getMonth() + 1);
    }
    const paidUntil = nextEnd.toISOString();

    showConfirmation(
      "Go Live?",
      "Buyers will be able to see your shop and products until " + formatSubscriptionDate(paidUntil) + ".",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Go Live",
          onPress: async () => {
            setSavingStatus(true);
            try {
              const { error } = await supabase
                .from("funeral_shops")
                .update({ status: "live", paidUntil, updatedAt: new Date().toISOString() })
                .eq("id", user.uid);
              if (error) throw error;
              setShopStatus("live");
              invalidateMobileMarketplace();
              setShopInfo((current) => ({ ...(current || {}), paidUntil }));
              Alert.alert("Shop is Live", "Your storefront is now visible to buyers.");
            } catch (error: any) {
              Alert.alert("Action Failed", error?.message || "Unable to make your shop live.");
            } finally {
              setSavingStatus(false);
            }
          },
        },
      ]
    );
  };

  const handleGoOffline = () => {
    const user = auth.currentUser;
    if (!user || shopStatus !== "live" || savingStatus) return;

    showConfirmation(
      "Go Offline?",
      "Your shop and products will be hidden from buyers. Your subscription time will continue to run.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Go Offline",
          style: "destructive",
          onPress: async () => {
            setSavingStatus(true);
            try {
              const { error } = await supabase
                .from("funeral_shops")
                .update({ status: "offline", updatedAt: new Date().toISOString() })
                .eq("id", user.uid);
              if (error) throw error;
              setShopStatus("offline");
              invalidateMobileMarketplace();
              Alert.alert("Shop is Offline", "Your storefront is now hidden from buyers.");
            } catch (error: any) {
              Alert.alert("Action Failed", error?.message || "Unable to take your shop offline.");
            } finally {
              setSavingStatus(false);
            }
          },
        },
      ]
    );
  };

  const toggleProductAvailability = (item: ShopProduct) => {
    if (!item.active && (item.stock ?? 0) <= 0) {
      Alert.alert("Stock Required", "Add stock before activating this product.");
      return;
    }

    const nextActive = !item.active;
    showConfirmation(
      nextActive ? "Activate Product?" : "Pause Product?",
      nextActive
        ? item.name + " will be available to buyers while your shop is live."
        : item.name + " will be hidden from buyers until you activate it again.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: nextActive ? "Activate" : "Pause",
          style: nextActive ? "default" : "destructive",
          onPress: async () => {
            try {
              const updatedAt = new Date().toISOString();
              const { error } = await supabase
                .from("funeral_products")
                .update({ active: nextActive, updatedAt })
                .eq("id", item.id);
              if (error) throw error;
              setProducts((current) =>
                current.map((product) =>
                  product.id === item.id ? { ...product, active: nextActive, updatedAt } : product
                )
              );
            } catch (error: any) {
              Alert.alert("Update Failed", error?.message || "Unable to update the product.");
            }
          },
        },
      ]
    );
  };

  const verifyPayment = async (request: ServiceRequest) => {
    const user = auth.currentUser;
    if (!user || updatingRequestId) return;

    setUpdatingRequestId(request.id);
    try {
      const verifiedAt = new Date().toISOString();
      const { error } = await supabase
        .from("funeral_service_requests")
        .update({
          status: "payment_verified",
          paymentVerifiedAt: verifiedAt,
          paymentRejectionReason: null,
          updatedAt: verifiedAt,
        })
        .eq("id", request.id)
        .eq("status", "payment_submitted");
      if (error) throw error;

      setRequests((current) =>
        current.map((entry) =>
          entry.id === request.id
            ? { ...entry, status: "payment_verified", paymentVerifiedAt: verifiedAt, paymentRejectionReason: null }
            : entry
        )
      );

      try {
        await supabase.from("notifications").insert({
          userId: request.requesterId,
          type: "funeral_payment_verified",
          title: "Payment Verified",
          body: `${shopDisplayName} confirmed your payment for "${request.productName || "your request"}".`,
          data: { requestId: request.id, shopId: user.uid },
          read: false,
        });
      } catch (notificationError) {
        console.warn("Failed to create payment notification:", notificationError);
      }

      hapticSuccess();
      Alert.alert("Verified", "Payment verified. You can now prepare the casket and mark the request as completed once delivered.");
    } catch (error: any) {
      Alert.alert("Update Failed", error?.message || "Unable to verify this payment.");
    } finally {
      setUpdatingRequestId(null);
    }
  };

  const openRejectPayment = (request: ServiceRequest) => {
    setRejectPaymentRequest(request);
    setRejectPaymentText("");
    setRejectPaymentVisible(true);
  };

  const closeRejectPayment = () => {
    if (rejectingPayment) return;
    setRejectPaymentVisible(false);
    setRejectPaymentRequest(null);
    setRejectPaymentText("");
  };

  const confirmRejectPayment = async () => {
    const request = rejectPaymentRequest;
    const user = auth.currentUser;
    if (!request || !user || rejectingPayment) return;

    const reason = rejectPaymentText.trim();
    if (!reason) {
      Alert.alert("Reason Required", "Tell the family why the payment could not be verified.");
      return;
    }

    setRejectingPayment(true);
    try {
      const updatedAt = new Date().toISOString();
      const { error } = await supabase
        .from("funeral_service_requests")
        .update({
          status: "awaiting_payment",
          paymentVerifiedAt: null,
          paymentRejectionReason: reason,
          updatedAt,
        })
        .eq("id", request.id)
        .eq("status", "payment_submitted");
      if (error) throw error;

      setRequests((current) =>
        current.map((entry) =>
          entry.id === request.id
            ? {
                ...entry,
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
            : entry
        )
      );
      setRejectPaymentVisible(false);
      setRejectPaymentRequest(null);
      setRejectPaymentText("");
      Alert.alert("Rejected", "The family will be asked to review and resubmit their payment.");

      try {
        await supabase.from("notifications").insert({
          userId: request.requesterId,
          type: "funeral_payment_rejected",
          title: "Payment Needs Review",
          body: reason
            ? `${shopDisplayName} could not verify your payment: ${reason}`
            : `${shopDisplayName} could not verify your payment. Please review and resubmit.`,
          data: { requestId: request.id, shopId: user.uid },
          read: false,
        });
      } catch (notificationError) {
        console.warn("Failed to create rejection notification:", notificationError);
      }
    } catch (error: any) {
      Alert.alert("Update Failed", error?.message || "Unable to reject this payment.");
    } finally {
      setRejectingPayment(false);
    }
  };

  const saveShopDetails = async () => {
    const user = auth.currentUser;
    if (!user) return;


    if (!shopNameInput.trim() || !shopAddressInput.trim() || !shopPhoneInput.trim()) {
      Alert.alert("Missing fields", "Shop name, address, and phone number are required.");
      return;
    }

    setSavingShop(true);
    try {
      const { error } = await supabase
        .from("funeral_shops")
        .update({
          shopName: shopNameInput.trim(),
          bio: shopBioInput.trim() || null,
          shopAddress: shopAddressInput.trim(),
          shopPhoneNumber: shopPhoneInput.trim(),
          shopImageUrl: shopImageUrl || null,
          coverImageUrl: coverImageUrl || null,
          updatedAt: new Date().toISOString(),
        })
        .eq("id", user.uid);
      if (error) throw error;

      setShopInfo((prev) => ({
        ...(prev || {}),
        shopName: shopNameInput.trim(),
        bio: shopBioInput.trim() || null,
        shopAddress: shopAddressInput.trim(),
        shopPhoneNumber: shopPhoneInput.trim(),
        shopImageUrl: shopImageUrl || null,
        coverImageUrl: coverImageUrl || null,
      }));
      setShopDetailsVisible(false);
      setShopDetailsEditable(false);
      Alert.alert("Saved", "Shop details updated.");
    } catch (error: any) {
      Alert.alert("Error", error?.message || "Failed to save shop details.");
    } finally {
      setSavingShop(false);
    }
  };

  const pickAndUploadShopImage = async () => {
    const picker = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      quality: 0.75,
    });
    if (picker.canceled || !picker.assets[0]) return;

    setUploadingShopImage(true);
    try {
      const url = await uploadShopImage(picker.assets[0].uri);
      setShopImageUrl(url);
      const currentUser = auth.currentUser;
      if (currentUser?.uid) {
        await supabase
          .from("funeral_shops")
          .update({ shopImageUrl: url, updatedAt: new Date().toISOString() })
          .eq("id", currentUser.uid);
        setShopInfo((prev) => (prev ? { ...prev, shopImageUrl: url } : prev));
      }
    } catch (error: any) {
      Alert.alert("Upload failed", error?.message || "Failed to upload shop image.");
    } finally {
      setUploadingShopImage(false);
    }
  };

  const pickAndUploadShopCover = async () => {
    const picker = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      quality: 0.75,
    });
    if (picker.canceled || !picker.assets[0]) return;

    setUploadingShopCover(true);
    try {
      const url = await uploadShopImage(picker.assets[0].uri);
      setCoverImageUrl(url);
      const currentUser = auth.currentUser;
      if (currentUser?.uid) {
        await supabase
          .from("funeral_shops")
          .update({ coverImageUrl: url, updatedAt: new Date().toISOString() })
          .eq("id", currentUser.uid);
        setShopInfo((prev) => (prev ? { ...prev, coverImageUrl: url } : prev));
      }
    } catch (error: any) {
      Alert.alert("Upload failed", error?.message || "Failed to upload cover photo.");
    } finally {
      setUploadingShopCover(false);
    }
  };

  const resetPaymentSettingsDraft = () => {
    setPaymentFeeInput(
      shopInfo?.serviceFeeAmount != null && Number(shopInfo.serviceFeeAmount) > 0
        ? String(Number(shopInfo.serviceFeeAmount))
        : "100"
    );
  };

  const closePaymentSettings = () => {
    resetPaymentSettingsDraft();
    setPaymentSettingsVisible(false);
  };

  const savePaymentSettings = async () => {
    const user = auth.currentUser;
    if (!user) return;

    const trimmed = paymentFeeInput.trim().replace(/[^\d.]/g, "");
    const parsedFee = Number(trimmed);
    if (!paymentFeeInput.trim() || !Number.isFinite(parsedFee) || parsedFee <= 0) {
      Alert.alert("Invalid Amount", "Enter a valid service fee amount your requesters must send.");
      return;
    }
    setSavingPayment(true);
    try {
      const { error } = await supabase
        .from("funeral_shops")
        .update({
          serviceFeeAmount: parsedFee,
          updatedAt: new Date().toISOString(),
        })
        .eq("id", user.uid);
      if (error) throw error;

      setShopInfo((prev) => ({
        ...(prev || {}),
        serviceFeeAmount: parsedFee,
      }));
      await loadData();
      setPaymentSettingsVisible(false);
      Alert.alert(
        "Payment Settings Saved",
        "When you accept a service request, customers can pay online. 30% commission goes to LifeCycle admin and 70% goes to your shop account."
      );
    } catch (error: any) {
      Alert.alert("Error", error?.message || "Failed to save payment settings.");
    } finally {
      setSavingPayment(false);
    }
  };

  const openAddProductPage = () => {
    navigation.navigate("ProductEditor");
  };

  const openEditProductPage = (item: ShopProduct) => {
    navigation.navigate("ProductEditor", { productId: item.id });
  };

  const openProductDetailsPage = (item: ShopProduct) => {
    navigation.navigate("ProductDetails", { productId: item.id });
  };

  const removeProduct = (item: ShopProduct) => {
    showConfirmation("Delete Product", `Remove ${item.name}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await supabase.from("funeral_products").delete().eq("id", item.id);
            setProducts(products.filter((entry) => entry.id !== item.id));
            Alert.alert("Deleted", "Product removed.");
          } catch (error: any) {
            Alert.alert("Error", error?.message || "Failed to delete product.");
          }
        },
      },
    ]);
  };

  const shopTools: ShopTool[] = [
    {
      key: "products",
      label: "Product Catalog",
      description: todoStats.soldOut > 0 ? `${todoStats.soldOut} unavailable listings` : `${sortedProducts.length} listings`,
      icon: "cube-outline",
      badge: todoStats.soldOut,
      urgent: todoStats.soldOut > 0,
      onPress: () => openVerifiedScreen("ShopCatalog", "the product catalog"),
    },
    {
      key: "packages",
      label: "Packages",
      description: isVerified ? "Your custom package inclusions" : "Available after approval",
      icon: isVerified ? "gift-outline" : "lock-closed-outline",
      badge: 0,
      urgent: false,
      onPress: () => openVerifiedScreen("ShopPackages", "packages"),
    },
    {
      key: "requests",
      label: "Service Requests",
      description: isVerified
        ? newRequestCount > 0 ? `${newRequestCount} new` : "Open the full inbox"
        : "Available after approval",
      icon: isVerified ? "mail-open-outline" : "lock-closed-outline",
      badge: isVerified ? newRequestCount : 0,
      urgent: isVerified && newRequestCount > 0,
      onPress: () => openVerifiedScreen("ServiceRequestsInbox", "service requests"),
    },
    {
      key: "messages",
      label: "Shop Messages",
      description: isVerified ? "Customer chats and quick replies" : "Available after approval",
      icon: isVerified ? "chatbubbles-outline" : "lock-closed-outline",
      badge: 0,
      urgent: false,
      onPress: () => openVerifiedScreen("ShopMessages", "shop messages"),
    },
    {
      key: "customers",
      label: "Customers",
      description: isVerified ? "Family contacts and request history" : "Available after approval",
      icon: isVerified ? "people-outline" : "lock-closed-outline",
      badge: 0,
      urgent: false,
      onPress: () => openVerifiedScreen("ShopCustomers", "customers"),
    },
    {
      key: "payments",
      label: "Family Payments",
      description: todoStats.paymentsToVerify > 0
        ? `${todoStats.paymentsToVerify} receipts to verify`
        : "Review payment history",
      icon: isVerified ? "wallet-outline" : "lock-closed-outline",
      badge: todoStats.paymentsToVerify,
      urgent: todoStats.paymentsToVerify > 0,
      onPress: () => openVerifiedScreen("ShopPayments", "family payments", { section: "payments" }),
    },
    {
      key: "schedule",
      label: "Service Schedule",
      description: isVerified
        ? scheduledRequestCount > 0
          ? `${scheduledRequestCount} services planned`
          : "Plan services and events"
        : "Available after approval",
      icon: isVerified ? "calendar-clear-outline" : "lock-closed-outline",
      badge: 0,
      urgent: false,
      onPress: () => openVerifiedScreen("ServiceSchedule", "the service schedule"),
    },
    {
      key: "reports",
      label: "Analytics",
      description: isVerified ? "Sales, cases, and inventory health" : "Available after approval",
      icon: isVerified ? "bar-chart-outline" : "lock-closed-outline",
      badge: 0,
      urgent: false,
      onPress: () => openVerifiedScreen("ShopReports", "shop analytics"),
    },
  ];

  const sidebarTool = (key: string) => shopTools.find((entry) => entry.key === key)!;
  const shopSidebarGroups: { label: string; items: ShopTool[] }[] = [
    {
      label: "OPERATIONS",
      items: [sidebarTool("messages"), sidebarTool("requests"), sidebarTool("customers"), sidebarTool("schedule")],
    },
    {
      label: "",
      items: [sidebarTool("reports")],
    },
    {
      label: "PRODUCT",
      items: [sidebarTool("products"), sidebarTool("packages")],
    },
    {
      label: "FINANCE",
      items: [
        {
          key: "withdrawals",
          label: "Withdrawals",
          description: "Withdraw paid service sales to a bank",
          icon: "cash-outline",
          badge: 0,
          urgent: false,
          onPress: () => openVerifiedScreen("ShopPayments", "withdrawals", { section: "withdrawals" }),
        },
        sidebarTool("payments"),
        {
          key: "lifecycle-payments",
          label: "LifeCycle Payments",
          description: "Registration and renewal payments",
          icon: "card-outline",
          badge: 0,
          urgent: false,
          onPress: openLifeCyclePayments,
        },
      ],
    },
    {
      label: "SHOP",
      items: [
        {
          key: "profile-settings",
          label: "Profile & Settings",
          description: "Profile, availability, and business details",
          icon: "settings-outline",
          badge: 0,
          urgent: false,
          onPress: () => navigation.navigate("ShopSettings"),
        },
        {
          key: "help",
          label: "Guides & FAQs",
          description: "Payments, deductions, and shop tools",
          icon: "help-circle-outline",
          badge: 0,
          urgent: false,
          onPress: () => navigation.navigate("ShopHelp"),
        },
        {
          key: "view-storefront",
          label: "View Storefront",
          description: "Preview what families see",
          icon: "eye-outline",
          badge: 0,
          urgent: false,
          onPress: () => navigation.navigate("ShopProducts", {
            shopId: auth.currentUser?.uid,
            shopName: shopDisplayName,
          }),
        },
        {
          key: "marketplace",
          label: "Return to Marketplace",
          description: "Browse funeral products and shops",
          icon: "storefront-outline",
          badge: 0,
          urgent: false,
          onPress: returnToMarketplace,
        },
      ],
    },
  ];

  if (loading) {
    return (
      <SafeAreaView edges={["left", "right"]} style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.heroSection}>
            <View style={[styles.topBar, { paddingTop: Math.max(10, insets.top + 4) }]}>
              <AppBackButton onPress={handleBack} />
              <View style={styles.topBarText}><Text style={styles.topBarTitle}>Shop Center</Text></View>
            </View>
            <ContentSkeleton label="Loading shop profile" style={styles.centerProfilePanel}>
              <View style={styles.centerProfileAvatarWrap}><SkeletonBlock style={styles.centerProfileAvatar} /></View>
              <SkeletonBlock style={{ width: "55%", height: 19, marginTop: 8, alignSelf: "center" }} />
              <SkeletonBlock style={{ width: "70%", marginTop: 8, alignSelf: "center" }} />
            </ContentSkeleton>
          </View>
          <ContentSkeleton label="Loading shop summary" style={styles.quickStatsStrip}>
            <View style={styles.quickStatsHeader}><Text style={styles.quickStatsTitle}>Shop overview</Text></View>
            <MetricPlaceholders gridStyle={styles.quickStatsGrid} tileStyle={styles.quickStatCell} valueFirst />
          </ContentSkeleton>
          <ContentSkeleton label="Loading shop trends" style={styles.analyticsSection}>
            <View style={styles.analyticsChartBlock}><ChartPlotPlaceholder height={168} /></View>
          </ContentSkeleton>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={["left", "right"]} style={styles.screen}>
      <StatusBar hidden={false} style="light" />
      <View style={styles.screenBody}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.heroSection}>
            {coverImageUrl || shopImageUrl ? (
              <AnimatedRemoteImage
                uri={coverImageUrl || shopImageUrl || ""}
                style={styles.heroImage}
                deliveryWidth={1080}
                deliveryHeight={560}
                accessibilityLabel={`${shopDisplayName} cover photo`}
              />
            ) : null}
            <View style={styles.heroOverlay} />

            <View style={[styles.topBar, { paddingTop: Math.max(10, insets.top + 4) }]}>
              <AppBackButton onPress={handleBack} />

              <View style={styles.topBarText}>

                <Text style={styles.topBarTitle}>Shop Center</Text>
                </View>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={usesSidebarMenu ? "Open shop menu" : "Open shop settings"}
                activeOpacity={0.85}
                style={styles.settingsButton}
                onPress={usesSidebarMenu ? openShopSidebar : () => navigation.navigate("ShopSettings")}
              >
                <Ionicons name={usesSidebarMenu ? "menu-outline" : "settings-outline"} size={23} color="#22312d" />
              </TouchableOpacity>
             </View>

            <ContentReveal style={styles.centerProfilePanel} delayMs={0}>
              <View style={styles.centerProfileAvatarWrap}>
                {shopImageUrl ? (
                  <AnimatedRemoteImage
                    uri={shopImageUrl}
                    style={styles.centerProfileAvatar}
                    deliveryWidth={320}
                    deliveryHeight={320}
                    accessibilityLabel={`${shopDisplayName} profile photo`}
                  />
                ) : (
                  <View style={styles.centerProfileAvatarFallback}>
                    <Ionicons name="storefront-outline" size={44} color="#315f50" />
                  </View>
                )}
                <View style={[styles.centerOnlineIndicator, shopStatus !== "live" && styles.centerOfflineIndicator]} />
              </View>
              <Text style={styles.centerProfileName} numberOfLines={1}>{shopDisplayName}</Text>
              <View style={styles.centerProfileMetaRow}>
                <View style={styles.centerProfileMetaItem}>
                  <Ionicons name="location-outline" size={14} color="#64736c" />
                  <Text style={styles.centerProfileMetaText} numberOfLines={1}>{shopLocation}</Text>
                </View>
                <View style={styles.centerProfileDivider} />
                <View style={styles.centerProfileMetaItem}>
                  <Ionicons name="call-outline" size={14} color="#64736c" />
                  <Text style={styles.centerProfileMetaText} numberOfLines={1}>{shopContact}</Text>
                </View>
              </View>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={shopInfo?.bio ? "Edit shop bio" : "Add a shop bio"}
                activeOpacity={0.72}
                style={styles.centerProfileBioButton}
                onPress={() => {
                  resetShopDetailsDraft();
                  setShopDetailsEditable(true);
                  setShopDetailsVisible(true);
                }}
              >
                <Text
                  style={[styles.centerProfileBio, !shopInfo?.bio && styles.centerProfileBioEmpty]}
                  numberOfLines={2}
                >
                  {shopInfo?.bio || "+ Add a bio"}
                </Text>
              </TouchableOpacity>
            </ContentReveal>

          </View>

          <View style={[styles.statusBanner, { backgroundColor: statusMeta.background, borderColor: statusMeta.border }]}>
            <Ionicons name={shopStatus === "live" ? "checkmark-circle-outline" : shopStatus === "verified" ? "shield-checkmark-outline" : shopStatus === "offline" ? "moon-outline" : shopStatus === "rejected" ? "alert-circle-outline" : "time-outline"} size={18} color={statusMeta.text} />
            <View style={styles.statusBannerCopy}>
              <Text style={[styles.statusBannerTitle, { color: statusMeta.text }]}>{statusMeta.title}</Text>
              <Text style={[styles.statusBannerText, { color: statusMeta.text }]}>{statusMeta.message}</Text>
             </View>
          </View>

          {/* ── QUICK STATS STRIP ── */}
          {isVerified ? (
            <ContentReveal style={styles.quickStatsStrip} delayMs={65}>
              <View style={styles.quickStatsHeader}>
                <Text style={styles.quickStatsTitle} accessibilityRole="header">Shop overview</Text>
              </View>
              <View style={styles.quickStatsGrid}>
                <View style={[styles.quickStatCell, styles.quickStatRevenueCell]}>
                  <Text style={[styles.quickStatValue, styles.quickStatRevenue]} numberOfLines={1} adjustsFontSizeToFit>
                    {analytics ? formatCompactPeso(todayRevenue) : '\u2014'}
                  </Text>
                  <Text style={styles.quickStatLabel}>{"Today's revenue"}</Text>
                </View>
                <View style={styles.quickStatCell}>
                  <Text style={styles.quickStatValue}>{analytics?.activeRequests ?? '\u2014'}</Text>
                  <Text style={styles.quickStatLabel}>Active requests</Text>
                </View>
                <View style={styles.quickStatCell}>
                  <Text style={[styles.quickStatValue, attentionTotal > 0 ? styles.quickStatValueUrgent : null]}>
                    {attentionTotal}
                  </Text>
                  <Text style={styles.quickStatLabel}>Need attention</Text>
                </View>
                <View style={styles.quickStatCell}>
                  <Text style={styles.quickStatValue}>{products.length}</Text>
                  <Text style={styles.quickStatLabel}>Products</Text>
                </View>
              </View>
            </ContentReveal>
          ) : null}

          {/* ── SUBSCRIPTION EXPIRY ALERT ── */}
          {isVerified && subscriptionActive && subscriptionDaysLeft <= 7 ? (
            <View style={styles.expiryAlert}>
              <View style={styles.expiryAlertIcon}>
                <Ionicons name="alert-circle-outline" size={18} color="#8f2525" />
              </View>
              <View style={styles.expiryAlertCopy}>
                <Text style={styles.expiryAlertTitle}>
                  Subscription expires in {subscriptionDaysLeft} day{subscriptionDaysLeft === 1 ? '' : 's'}
                </Text>
                <Text style={styles.expiryAlertText}>
                  Renew before {formatSubscriptionDate(subscriptionEnd)} to keep your shop visible.
                </Text>
              </View>
            </View>
          ) : null}

          {/* ── VERIFICATION PROGRESS STEPPER ── */}
          {!isVerified ? (
            <View style={styles.stepperCard}>
              <Text style={styles.stepperTitle}>Shop registration steps</Text>
              <Text style={styles.stepperSubtitle}>
                Complete these steps to start receiving service requests.
              </Text>
              {(() => {
                const s = shopStatus as string;
                const steps = [
                  {
                    label: 'Submit shop profile',
                    done: s !== 'none',
                    desc: 'Fill in storefront and business details',
                  },
                  {
                    label: 'Admin review',
                    done: s === 'verified' || s === 'live' || s === 'offline',
                    desc: 'Wait for admin verification (1\u20132 business days)',
                  },
                  {
                    label: 'Go live',
                    done: s === 'live',
                    desc: 'Your storefront is visible to families',
                  },
                ];
                return steps.map((step, i) => (
                <View key={i} style={styles.stepRow}>
                  <View style={[styles.stepCircle, step.done ? styles.stepCircleDone : null]}>
                    {step.done ? (
                      <Ionicons name="checkmark" size={12} color="#ffffff" />
                    ) : (
                      <Text style={styles.stepNumber}>{i + 1}</Text>
                    )}
                  </View>
                  <View style={styles.stepCopy}>
                    <Text style={[styles.stepLabel, step.done ? styles.stepLabelDone : null]}>
                      {step.label}
                    </Text>
                    <Text style={styles.stepDesc}>{step.desc}</Text>
                  </View>
                </View>
                ));
              })()}
            </View>
          ) : null}

          {!usesSidebarMenu ? <View style={styles.shopToolsSection}>
            <View style={styles.shopToolsHeader}>
              <View style={styles.sectionHeadingBlock}>
                <Text style={styles.shopToolsTitle}>Manage your shop</Text>
                <Text style={styles.shopToolsSubtitle}>Requests, customers, scheduling, catalog, payments, and analytics.</Text>
              </View>
              {attentionTotal > 0 ? (
                <View style={styles.attentionCountBadge}>
                  <Text style={styles.attentionCountBadgeText}>{attentionTotal}</Text>
                </View>
              ) : null}
            </View>

            <View style={styles.shopToolsGrid}>
              {shopTools.map((entry, index) => (
                <View key={entry.key} style={styles.shopToolGroupEntry}>
                  {index === 0 || index === 2 ? (
                    <View style={styles.shopToolGroupHeader}>
                      <Text style={styles.shopToolGroupLabel}>{index === 0 ? "STORE MANAGEMENT" : "OPERATIONS"}</Text>
                      <Text style={styles.shopToolGroupDescription}>
                        {index === 0
                          ? "Keep your product listings accurate and available."
                          : "Cases, customers, payments, schedules, and reporting."}
                      </Text>
                    </View>
                  ) : null}
                  <TouchableOpacity
                    activeOpacity={0.88}
                    accessibilityRole="button"
                    accessibilityLabel={`${entry.label}. ${entry.description}`}
                    style={[styles.shopToolCard, entry.urgent ? styles.shopToolCardUrgent : null]}
                    onPress={entry.onPress}
                  >
                    <View style={styles.shopToolIcon}>
                      <Ionicons name={entry.icon} size={21} color="#42534d" />
                    </View>
                    <View style={styles.shopToolCopy}>
                      <Text style={styles.shopToolLabel}>{entry.label}</Text>
                      <Text style={styles.shopToolDescription} numberOfLines={2}>
                        {entry.description}
                      </Text>
                    </View>
                    <View style={styles.shopToolTrailing}>
                      <AnimatedCountBadge count={entry.badge} max={99} style={styles.shopToolBadge} textStyle={styles.shopToolBadgeText} />
                      <View style={styles.shopToolArrow}>
                        <Ionicons name="chevron-forward" size={16} color="#61706b" />
                      </View>
                    </View>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          </View> : null}

          <View>
          {centerSection === "overview" && (isVerified || attentionTotal > 0) ? (
            <ContentReveal style={styles.actionSection} delayMs={120}>
              <View style={styles.actionSectionHeader}>
                <View style={styles.sectionHeadingBlock}>
                  <Text style={styles.sectionTitle} accessibilityRole="header">Pending work</Text>
                  <Text style={styles.sectionSubtitle}>Requests, payments, services, and stock</Text>
                </View>
                <AnimatedCountBadge count={attentionTotal} style={styles.attentionCountBadge} textStyle={styles.attentionCountBadgeText} />
              </View>

              {attentionTotal === 0 ? (
                <Text style={styles.noPendingWork}>No pending work.</Text>
              ) : null}

              {todoStats.requestsToReview > 0 ? (
                <TouchableOpacity style={styles.attentionRow} accessibilityRole="button" onPress={() => openVerifiedScreen("ServiceRequestsInbox", "the request inbox")}>
                  <View style={styles.attentionRowCopy}>
                    <Text style={styles.attentionRowTitle}>Review new service requests</Text>
                    <Text style={styles.attentionRowText}>Accept or decline requests from families.</Text>
                  </View>
                  <View style={styles.attentionNumber}><Text style={styles.attentionNumberText}>{todoStats.requestsToReview}</Text></View>
                  <Ionicons name="chevron-forward" size={18} color="#89938e" />
                </TouchableOpacity>
              ) : null}

              {todoStats.paymentsToVerify > 0 ? (
                <TouchableOpacity style={styles.attentionRow} accessibilityRole="button" onPress={() => openVerifiedScreen("ShopPayments", "family payments", { section: "payments" })}>
                  <View style={styles.attentionRowCopy}>
                    <Text style={styles.attentionRowTitle}>Verify payment receipts</Text>
                    <Text style={styles.attentionRowText}>Confirm or reject submitted payment proof.</Text>
                  </View>
                  <View style={styles.attentionNumber}><Text style={styles.attentionNumberText}>{todoStats.paymentsToVerify}</Text></View>
                  <Ionicons name="chevron-forward" size={18} color="#89938e" />
                </TouchableOpacity>
              ) : null}

              {todoStats.servicesToPrepare > 0 ? (
                <TouchableOpacity style={styles.attentionRow} accessibilityRole="button" onPress={() => openVerifiedScreen("ServiceSchedule", "the service schedule")}>
                  <View style={styles.attentionRowCopy}>
                    <Text style={styles.attentionRowTitle}>Prepare confirmed services</Text>
                    <Text style={styles.attentionRowText}>Check dates and coordinate the next service steps.</Text>
                  </View>
                  <View style={styles.attentionNumber}><Text style={styles.attentionNumberText}>{todoStats.servicesToPrepare}</Text></View>
                  <Ionicons name="chevron-forward" size={18} color="#89938e" />
                </TouchableOpacity>
              ) : null}

              {todoStats.soldOut > 0 ? (
                <TouchableOpacity
                  style={styles.attentionRow}
                  accessibilityRole="button"
                  onPress={() => {
                    if (!isVerified) {
                      Alert.alert("Shop Approval Required", "Your shop must be approved before you can use the product catalog.");
                      return;
                    }
                    navigation.navigate("ShopCatalog", { initialFilter: "soldout" });
                  }}
                >
                  <View style={styles.attentionRowCopy}>
                    <Text style={styles.attentionRowTitle}>Restock unavailable products</Text>
                    <Text style={styles.attentionRowText}>Update stock before making these listings available.</Text>
                  </View>
                  <View style={styles.attentionNumber}><Text style={styles.attentionNumberText}>{todoStats.soldOut}</Text></View>
                  <Ionicons name="chevron-forward" size={18} color="#89938e" />
                </TouchableOpacity>
              ) : null}

            </ContentReveal>
          ) : null}

          {/* Product health summary */}
          {isVerified && productHealth.total > 0 ? (
            <ContentReveal style={styles.productHealthCard} delayMs={160}>
              <View style={styles.productHealthHeader}>
                <View style={styles.dashboardHeaderIcon}>
                  <Ionicons name="cube-outline" size={18} color="#3e7260" />
                </View>
                <Text style={styles.productHealthTitle}>Product health</Text>
                <TouchableOpacity
                  onPress={() => openVerifiedScreen('ShopCatalog', 'catalog')}
                  style={styles.productHealthLink}
                >
                  <Text style={styles.productHealthLinkText}>View all</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.productHealthRow}>
                <View style={styles.productHealthStat}>
                  <Text style={styles.productHealthStatValue}>{productHealth.total}</Text>
                  <Text style={styles.productHealthStatLabel}>Total</Text>
                </View>
                <View style={styles.productHealthDivider} />
                <View style={styles.productHealthStat}>
                  <Text style={[styles.productHealthStatValue, { color: '#2f6b55' }]}>{productHealth.live}</Text>
                  <Text style={styles.productHealthStatLabel}>Live</Text>
                </View>
                <View style={styles.productHealthDivider} />
                <View style={styles.productHealthStat}>
                  <Text style={[styles.productHealthStatValue, productHealth.lowStock > 0 ? { color: '#c17f1a' } : null]}>
                    {productHealth.lowStock}
                  </Text>
                  <Text style={styles.productHealthStatLabel}>Low stock</Text>
                </View>
                <View style={styles.productHealthDivider} />
                <View style={styles.productHealthStat}>
                  <Text style={[styles.productHealthStatValue, productHealth.unavailable > 0 ? { color: '#a84c48' } : null]}>
                    {productHealth.unavailable}
                  </Text>
                  <Text style={styles.productHealthStatLabel}>Unavailable</Text>
                </View>
              </View>
            </ContentReveal>
          ) : null}

          {/* Upcoming services */}
          {isVerified && upcomingServices.length > 0 ? (
            <ContentReveal style={styles.upcomingSection} delayMs={180}>
              <View style={styles.upcomingSectionHeader}>
                <View style={styles.dashboardCompactHeading}>
                  <View style={styles.dashboardHeaderIcon}>
                    <Ionicons name="calendar-clear-outline" size={18} color="#3e7260" />
                  </View>
                  <Text style={styles.upcomingSectionTitle}>Upcoming services</Text>
                </View>
                <TouchableOpacity onPress={() => openVerifiedScreen('ServiceSchedule', 'schedule')}>
                  <Text style={styles.upcomingSeeAll}>View schedule</Text>
                </TouchableOpacity>
              </View>
              {upcomingServices.map((svc) => {
                const wakeDate = svc.wakeStartDate ? new Date(svc.wakeStartDate) : null;
                const isToday = Boolean(wakeDate && wakeDate.toDateString() === new Date().toDateString());
                const dateLabel = wakeDate
                  ? (isToday ? 'Today' : wakeDate.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }))
                  : 'Date TBD';
                return (
                  <TouchableOpacity
                    key={svc.id}
                    style={styles.upcomingRow}
                    onPress={() => openVerifiedScreen('ServiceRequestsInbox', 'inbox')}
                    activeOpacity={0.82}
                  >
                    <View style={[styles.upcomingDateBadge, isToday ? styles.upcomingDateBadgeToday : null]}>
                      <Text style={[styles.upcomingDateText, isToday ? styles.upcomingDateTextToday : null]}>
                        {dateLabel}
                      </Text>
                    </View>
                    <View style={styles.upcomingRowCopy}>
                      <Text style={styles.upcomingRowTitle} numberOfLines={1}>
                        {svc.deceasedFullName || svc.familyCoordinatorName || 'Service request'}
                      </Text>
                      <Text style={styles.upcomingRowSub} numberOfLines={1}>{svc.productName}</Text>
                    </View>
                    <View style={styles.upcomingStatusPill}>
                      <Text style={styles.upcomingStatusText}>{getRequestStatusLabel(svc.status)}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={15} color="#929c97" />
                  </TouchableOpacity>
                );
              })}
            </ContentReveal>
          ) : null}

          {/* Recent activity feed */}
          {isVerified && recentActivity.length > 0 ? (
            <ContentReveal style={styles.activitySection} delayMs={190}>
              <View style={styles.activityHeader}>
                <View style={styles.dashboardCompactHeading}>
                  <View style={styles.dashboardHeaderIcon}>
                    <Ionicons name="pulse-outline" size={18} color="#3e7260" />
                  </View>
                  <Text style={styles.activityTitle}>Recent activity</Text>
                </View>
                <TouchableOpacity onPress={() => openVerifiedScreen('ServiceRequestsInbox', 'inbox')}>
                  <Text style={styles.activitySeeAll}>View service requests</Text>
                </TouchableOpacity>
              </View>
              {recentActivity.map((item) => (
                <View key={item.id} style={styles.activityRow}>
                  <View style={[styles.activityIcon, { backgroundColor: item.tint + '20' }]}>
                    <Ionicons name={item.icon} size={16} color={item.tint} />
                  </View>
                  <View style={styles.activityCopy}>
                    <Text style={styles.activityRowTitle}>{item.title}</Text>
                    <Text style={styles.activityRowSub} numberOfLines={1}>{item.subtitle}</Text>
                  </View>
                  <Text style={styles.activityTime}>
                    {item.time.toLocaleDateString([], { month: 'short', day: 'numeric' })}
                  </Text>
                </View>
              ))}
            </ContentReveal>
          ) : null}

          {centerSection === "overview" && isVerified && analytics ? (
            <View style={styles.dashboardGroupHeader}>
              <Text style={styles.dashboardGroupEyebrow}>INSIGHTS</Text>
              <Text style={styles.dashboardGroupTitle}>Track progress</Text>
              <Text style={styles.dashboardGroupSubtitle}>Set a target and review the latest business results.</Text>
            </View>
          ) : null}

          {/* Revenue goal tracker */}
          {isVerified && analytics ? (
            <TouchableOpacity style={styles.goalCard} activeOpacity={0.9} onPress={openGoalModal}>
              <View style={styles.goalCardHeader}>
                <View style={styles.goalCardTitleRow}>
                  <View style={styles.dashboardHeaderIcon}>
                    <Ionicons name="flag-outline" size={18} color="#3e7260" />
                  </View>
                  <Text style={styles.goalCardTitle}>Monthly revenue goal</Text>
                </View>
                <Ionicons name="create-outline" size={15} color="#8a948f" />
              </View>
              {goalProgress ? (
                <>
                  <View style={styles.goalTrackRow}>
                    <Text style={styles.goalCurrentAmount}>
                      {formatCompactPeso(goalProgress.current)}
                    </Text>
                    <Text style={styles.goalTargetAmount}> / {formatCompactPeso(goalProgress.target)}</Text>
                    <View style={{ flex: 1 }} />
                    <Text style={[styles.goalPct, goalProgress.pct >= 100 ? styles.goalPctReached : null]}>
                      {goalProgress.pct}%
                    </Text>
                  </View>
                  <View style={styles.goalBar}>
                    <View
                      style={[
                        styles.goalBarFill,
                        { width: `${goalProgress.pct}%` as any },
                        goalProgress.pct >= 100 ? styles.goalBarFillReached : null,
                      ]}
                    />
                  </View>
                  {goalProgress.pct >= 100 ? (
                    <Text style={styles.goalReachedText}>Goal reached this month!</Text>
                  ) : (
                    <Text style={styles.goalRemainingText}>
                      {formatCompactPeso(goalProgress.target - goalProgress.current)} remaining
                    </Text>
                  )}
                </>
              ) : (
                <Text style={styles.goalEmptyText}>Tap to set a monthly revenue target</Text>
              )}
            </TouchableOpacity>
          ) : null}

          {centerSection === "overview" && analytics ? (
            <ContentReveal style={styles.analyticsSection} delayMs={210}>
              <View style={styles.analyticsSectionHeader}>
                <View style={styles.dashboardHeaderLead}>
                  <View style={styles.dashboardHeaderIcon}>
                    <Ionicons name="bar-chart-outline" size={18} color="#3e7260" />
                  </View>
                  <View style={styles.sectionHeadingBlock}>
                    <Text style={styles.sectionTitle}>Performance</Text>
                    <Text style={styles.sectionSubtitle}>Rolling six-month results</Text>
                  </View>
                </View>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Refresh performance" style={styles.refreshButton} onPress={() => void loadData()}>
                  <Ionicons name="refresh-outline" size={16} color="#22312d" />
                </TouchableOpacity>
              </View>

              <View style={styles.analyticsGrid}>
                <View style={[styles.analyticsItem, styles.analyticsItemRightBorder, styles.analyticsItemBottomBorder]}>
                  <Text style={styles.analyticsValue}>{formatPhilippinePeso(analytics.totalRevenue)}</Text>
                  <Text style={styles.analyticsLabel}>Six-month revenue</Text>
                  <Text style={styles.analyticsDetail}>{analytics.totalSales} paid requests</Text>
                </View>
                <View style={[styles.analyticsItem, styles.analyticsItemBottomBorder]}>
                  <Text style={styles.analyticsValue}>{formatPhilippinePeso(analytics.revenueThisMonth)}</Text>
                  <Text style={styles.analyticsLabel}>This month</Text>
                  <Text style={[styles.analyticsDetail, revenueTrend.positive ? styles.analyticsTrendPositive : styles.analyticsTrendNegative]}>{revenueTrend.label}</Text>
                </View>
                <View style={[styles.analyticsItem, styles.analyticsItemRightBorder]}>
                  <Text style={styles.analyticsValue}>{analytics.totalRequests}</Text>
                  <Text style={styles.analyticsLabel}>Requests received</Text>
                  <Text style={styles.analyticsDetail}>{analytics.activeRequests} active</Text>
                </View>
                <View style={[styles.analyticsItem]}>
                  <Text style={styles.analyticsValue}>{analytics.completionRate}%</Text>
                  <Text style={styles.analyticsLabel}>Completion rate</Text>
                  <Text style={styles.analyticsDetail}>{analytics.completedRequests} completed</Text>
                </View>
              </View>

              <View style={styles.analyticsChartBlock}>
                <View style={styles.chartHeadingRow}>
                  <View style={styles.chartHeadingCopy}>
                    <Text style={styles.analyticsChartTitle}>Six-month trend</Text>
                    <Text style={styles.analyticsChartCaption}>
                      {performanceChartMetric === "revenue"
                        ? "Verified and completed payments"
                        : "Arrangement requests received"}
                    </Text>
                  </View>
                  <View style={styles.chartMetricSwitch}>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityState={{ selected: performanceChartMetric === "revenue" }}
                      style={[styles.chartMetricButton, performanceChartMetric === "revenue" ? styles.chartMetricButtonActive : null]}
                      onPress={() => setPerformanceChartMetric("revenue")}
                    >
                      <Text style={[styles.chartMetricButtonText, performanceChartMetric === "revenue" ? styles.chartMetricButtonTextActive : null]}>Revenue</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityState={{ selected: performanceChartMetric === "cases" }}
                      style={[styles.chartMetricButton, performanceChartMetric === "cases" ? styles.chartMetricButtonActive : null]}
                      onPress={() => setPerformanceChartMetric("cases")}
                    >
                      <Text style={[styles.chartMetricButtonText, performanceChartMetric === "cases" ? styles.chartMetricButtonTextActive : null]}>Requests</Text>
                    </TouchableOpacity>
                  </View>
                </View>
                <AnalyticsAreaChart
                  data={performanceChartMetric === "revenue" ? analytics.monthlyRevenue : analytics.monthlyRequests}
                  width={analyticsChartWidth}
                  color={performanceChartMetric === "revenue" ? "#3f7161" : "#446c8a"}
                  fillColor={performanceChartMetric === "revenue" ? "#87b9a7" : "#91b9d6"}
                  accessibilityTitle={performanceChartMetric === "revenue"
                    ? "Monthly revenue for the last six months"
                    : "Monthly case volume for the last six months"}
                  formatValue={performanceChartMetric === "revenue"
                    ? formatCompactPeso
                    : (value) => `${Math.round(value)} cases`}
                />
              </View>

              <View style={styles.analyticsStatusBlock}>
                <View style={styles.chartHeading}>
                  <Text style={styles.analyticsChartTitle}>Request status</Text>
                  <Text style={styles.analyticsChartCaption}>Request status over the last six months</Text>
                </View>
                {analytics.breakdown.length > 0 ? (
                  <View style={styles.statusChartLayout}>
                    <AnalyticsDonutChart
                      data={analytics.breakdown}
                      radius={analyticsDonutRadius}
                      total={analytics.totalRequests}
                      completionRate={analytics.completionRate}
                    />
                    <View style={styles.statusLegend}>
                      {analytics.breakdown.map((item) => {
                        const percentage = analytics.totalRequests > 0
                          ? Math.round((item.value / analytics.totalRequests) * 100)
                          : 0;
                        return (
                          <View key={item.label} style={styles.statusLegendRow}>
                            <View style={[styles.statusLegendDot, { backgroundColor: item.color }]} />
                            <Text style={styles.statusLegendLabel} numberOfLines={1}>{item.label}</Text>
                            <Text style={styles.statusLegendPercent}>{percentage}%</Text>
                            <Text style={styles.statusLegendValue}>{item.value}</Text>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                ) : (
                  <View style={styles.chartEmptyState}>
                    <Ionicons name="pie-chart-outline" size={24} color="#87928d" />
                    <Text style={styles.chartEmptyText}>No requests in this reporting period</Text>
                  </View>
                )}
              </View>

              <View style={styles.operationalSummary}>
                  <View style={styles.operationalMetric}>
                    <Text style={styles.operationalValue}>{analytics.activeRequests}</Text>
                    <Text style={styles.operationalLabel}>Active requests</Text>
                  </View>
                  <View style={styles.operationalDivider} />
                  <View style={styles.operationalMetric}>
                    <Text style={styles.operationalValue}>{analytics.collectionRate}%</Text>
                    <Text style={styles.operationalLabel}>Payment confirmed</Text>
                  </View>
                  <View style={styles.operationalDivider} />
                  <View style={styles.operationalMetric}>
                    <Text style={styles.operationalValue}>{formatPhilippinePeso(analytics.avgOrderValue)}</Text>
                    <Text style={styles.operationalLabel}>Average paid request</Text>
                  </View>
                </View>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Open shop analytics"
                activeOpacity={0.78}
                style={styles.reportsLink}
                onPress={() => openVerifiedScreen("ShopReports", "shop analytics")}
              >
                <View style={styles.reportsLinkCopy}>
                  <Text style={styles.reportsLinkTitle}>View analytics</Text>
                  <Text style={styles.reportsLinkText}>Request volume, status breakdown, and inventory</Text>
                </View>
                <Ionicons name="arrow-forward" size={18} color="#3e7260" />
              </TouchableOpacity>
            </ContentReveal>
          ) : null}

          {centerSection === "payments" ? (
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionHeadingBlock}>
                  <Text style={styles.sectionTitle}>Payments</Text>
                  <Text style={styles.sectionSubtitle}>Review submitted payment proof.</Text>
                  </View>
                <TouchableOpacity style={styles.refreshButton} onPress={() => void loadData()}>
                  <Ionicons name="refresh-outline" size={16} color="#22312d" />
                </TouchableOpacity>
                </View>

              {paymentSubmissions.length === 0 ? (
                <View style={styles.emptyState}>
                  <Ionicons name="cash-outline" size={24} color="#8b938c" />
                  <Text style={styles.emptyStateTitle}>No payments yet</Text>
                  <Text style={styles.emptyStateText}>
                    When a user submits a payment for one of your requests, it will appear here for review and verification.
                  </Text>
                  </View>
              ) : (
                paymentSubmissions.map((item) => {
                  const status = String(item.status || "").toLowerCase();
                  const submitted = status === "payment_submitted";
                  const verified = status === "payment_verified";
                  const rejected = status === "awaiting_payment" && Boolean(item.paymentRejectionReason);

                  return (
                    <View key={item.id} style={styles.paymentCard}>
                      <View style={styles.orderCardTop}>
                        <View style={styles.orderCardTitleBlock}>
                          <Text style={styles.orderProductName} numberOfLines={1}>
                            {item.productName || "Custom Casket"}
                          </Text>
                          </View>
                        <View style={[styles.orderStatusBadge, verified ? styles.orderStatusDone : submitted ? styles.paymentStatusPending : styles.orderStatusWaiting]}>
                          <Text style={styles.orderStatusText}>
                            {submitted
                              ? (String((item as any).paymentOption || "").toLowerCase() === "downpayment" ? "Downpayment Submitted" : "Awaiting Verification")
                              : verified
                                ? (String((item as any).paymentOption || "").toLowerCase() === "downpayment" ? "Downpayment Confirmed" : "Payment Confirmed")
                                : rejected
                                  ? "Rejected"
                                  : getRequestStatusLabel(item.status)}
                          </Text>
                          </View>
                        </View>

                      <View style={styles.paymentCompactSummary}>
                        <Text style={styles.paymentCompactAmount}>
                          {Number(item.paymentAmount) > 0
                            ? formatPhilippinePeso(String(item.paymentAmount))
                            : "Amount not provided"}
                        </Text>
                        <Text style={styles.paymentCompactMeta} numberOfLines={1}>
                          {item.paymentPayerName || "Unknown sender"}
                          {item.paymentSubmittedAt
                            ? ` | ${new Date(item.paymentSubmittedAt).toLocaleDateString()}`
                            : ""}
                        </Text>
                        </View>

                      {item.paymentProofImageUrl ? (
                        <TouchableOpacity
                          activeOpacity={0.85}
                          style={styles.receiptCompactButton}
                          onPress={() => setReceiptRequest(item)}
                          accessibilityRole="button"
                          accessibilityLabel={`View payment receipt for ${item.productName || "service request"}`}
                        >
                          <View style={styles.receiptCompactIcon}>
                            <Ionicons name="receipt-outline" size={18} color="#7f6653" />
                            </View>
                          <View style={styles.receiptCompactCopy}>
                            <Text style={styles.receiptCompactTitle}>View receipt</Text>
                            <Text style={styles.receiptCompactCaption}>Payment proof and complete details</Text>
                            </View>
                          <Ionicons name="chevron-forward" size={18} color="#8a948f" />
                        </TouchableOpacity>
                      ) : (
                        <View style={styles.receiptUnavailableRow}>
                          <Ionicons name="image-outline" size={17} color="#8a948f" />
                          <Text style={styles.receiptUnavailableText}>Receipt image unavailable</Text>
                          </View>
                      )}

                      {submitted ? (
                        <View style={styles.orderActionRow}>
                          <TouchableOpacity
                            style={[styles.orderAcceptButton, updatingRequestId === item.id ? styles.heroButtonDisabled : null]}
                            onPress={() => verifyPayment(item)}
                            disabled={updatingRequestId === item.id}
                          >
                            <Text style={styles.orderAcceptButtonText}>
                              {updatingRequestId === item.id ? "Updating..." : "Verify Payment"}
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.orderDeclineButton, updatingRequestId === item.id ? styles.heroButtonDisabled : null]}
                            onPress={() => openRejectPayment(item)}
                            disabled={updatingRequestId === item.id}
                          >
                            <Text style={styles.orderDeclineButtonText}>Reject Payment</Text>
                          </TouchableOpacity>
                          </View>
                      ) : null}
                      </View>
                  );
                })
              )}
             </View>
          ) : null}

          {centerSection === "products" ? (
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeadingBlock}>
                <Text style={styles.sectionTitle}>Browse Products</Text>
                <Text style={styles.sectionSubtitle}>Update stock, availability, and listing details.</Text>
                </View>
              <View style={styles.catalogActions}>
                <TouchableOpacity style={styles.refreshButton} onPress={() => void loadData()}>
                  <Ionicons name="refresh-outline" size={16} color="#22312d" />
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.92}
                  style={[styles.catalogAddButton, !isVerified ? styles.catalogAddButtonDisabled : null]}
                  onPress={openAddProductPage}
                  disabled={!isVerified}
                >
                  <Ionicons name="add" size={16} color={isVerified ? "#22312d" : "#8b938c"} />
                  <Text style={[styles.catalogAddButtonText, !isVerified ? styles.catalogAddButtonTextDisabled : null]}>Add Product</Text>
                </TouchableOpacity>
                </View>
             </View>

            <View style={styles.tabRow}>
              <TouchableOpacity
                style={[styles.tabButton, productTab === "all" ? styles.tabButtonActive : null]}
                onPress={() => setProductTab("all")}
              >
                <Text style={[styles.tabButtonText, productTab === "all" ? styles.tabButtonTextActive : null]}>All ({sortedProducts.length})</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.tabButton, productTab === "available" ? styles.tabButtonActive : null]}
                onPress={() => setProductTab("available")}
              >
                <Text style={[styles.tabButtonText, productTab === "available" ? styles.tabButtonTextActive : null]}>Available ({availableProducts.length})</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.tabButton, productTab === "soldout" ? styles.tabButtonActive : null]}
                onPress={() => setProductTab("soldout")}
              >
                <Text style={[styles.tabButtonText, productTab === "soldout" ? styles.tabButtonTextActive : null]}>
                  Sold Out ({soldOutProducts.length})
                </Text>
              </TouchableOpacity>
             </View>

            {visibleProducts.length === 0 ? (
              <View style={styles.emptyState}>
                <Ionicons name="albums-outline" size={22} color="#8b938c" />
                <Text style={styles.emptyStateTitle}>Nothing in this tab yet</Text>
                <Text style={styles.emptyStateText}>Add a product or switch tabs to review the rest of your catalog.</Text>
                </View>
            ) : (
              visibleProducts.map((item: any) => (
                <ProductCard
                  key={item.id}
                  item={item}
                  onPress={() => openProductDetailsPage(item)}
                  onEdit={() => openEditProductPage(item)}
                  onToggle={() => toggleProductAvailability(item)}
                  onDelete={() => removeProduct(item)}
                />
              ))
            )}
          </View>
          ) : null}
          </View>
        </ScrollView>
      </View>

      {isVerified && arrivals ? (
        <Reanimated.View
          entering={incomingNoticeEnter}
          exiting={incomingNoticeExit}
          style={[styles.incomingNotice, { bottom: Math.max(12, insets.bottom + 8) }]}
        >
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.incomingNoticeButton}
            activeOpacity={0.78}
            onPress={() => {
              dismissArrivals();
              openVerifiedScreen("ServiceRequestsInbox", "service requests");
            }}
          >
            <Ionicons name="mail-unread-outline" size={22} color="#315e4f" />
            <Text style={styles.incomingNoticeTitle} accessibilityLiveRegion="polite">
              {arrivals.ids.length === 1 ? "New service request" : `${arrivals.ids.length} new service requests`}
            </Text>
            <Text style={styles.incomingNoticeAction}>View</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Dismiss new request alert" onPress={dismissArrivals} style={styles.incomingNoticeDismiss}>
            <Ionicons name="close" size={18} color="#315e4f" />
          </TouchableOpacity>
        </Reanimated.View>
      ) : null}

      <Modal
        visible={sidebarVisible}
        transparent
        animationType="none"
        statusBarTranslucent
        onRequestClose={() => closeShopSidebar()}
      >
        <View style={styles.sidebarOverlay}>
          <Animated.View
            pointerEvents="none"
            style={[styles.sidebarBackdrop, { opacity: sidebarProgress }]}
          />
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Close shop menu"
            activeOpacity={1}
            style={styles.sidebarDismissArea}
            onPress={() => closeShopSidebar()}
          />
          <Animated.View
            accessibilityViewIsModal
            style={[
              styles.shopSidebar,
              { width: sidebarWidth, transform: [{ translateX: sidebarTranslateX }] },
            ]}
          >
            <SafeAreaView edges={["top", "bottom", "right"]} style={styles.sidebarSafeArea}>
              <View style={styles.sidebarHeader}>
                <View style={styles.sidebarIdentity}>
                  <View style={styles.sidebarAvatar}>
                    {shopImageUrl ? (
                      <AnimatedRemoteImage uri={shopImageUrl} style={styles.sidebarAvatarImage} deliveryWidth={160} deliveryHeight={160} />
                    ) : (
                      <Ionicons name="storefront-outline" size={23} color="#33443e" />
                    )}
                  </View>
                  <View style={styles.sidebarIdentityCopy}>
                    <Text style={styles.sidebarEyebrow}>SHOP CENTER</Text>
                    <Text style={styles.sidebarShopName} numberOfLines={1}>{shopDisplayName}</Text>
                  </View>
                </View>
              </View>

              <ScrollView contentContainerStyle={styles.sidebarContent} showsVerticalScrollIndicator={false}>
                <View style={styles.sidebarMenuButtonRow}>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="Close shop menu"
                    activeOpacity={0.72}
                    style={styles.sidebarMenuButton}
                    onPress={() => closeShopSidebar()}
                  >
                    <Ionicons name="menu-outline" size={23} color="#42524c" />
                    <Text style={styles.sidebarMenuButtonText}>Menu</Text>
                  </TouchableOpacity>
                </View>
                {shopSidebarGroups.map((group, groupIndex) => (
                  <View key={`${group.label || "primary"}-${groupIndex}`}>
                    {group.label ? (
                      <Text style={[styles.sidebarSectionLabel, groupIndex === 0 && styles.sidebarFirstSectionLabel]}>
                        {group.label}
                      </Text>
                    ) : null}
                    {group.items.map((entry) => (
                      <TouchableOpacity
                        key={entry.key}
                        accessibilityRole="button"
                        accessibilityLabel={`${entry.label}. ${entry.description}`}
                        activeOpacity={0.72}
                        style={styles.sidebarRow}
                        onPress={() => runFromShopSidebar(entry.onPress)}
                      >
                        <View style={styles.sidebarRowIcon}>
                          <Ionicons name={entry.icon} size={21} color="#33443e" />
                        </View>
                        <View style={styles.sidebarRowCopy}>
                          <Text style={styles.sidebarRowLabel}>{entry.label}</Text>
                          <Text style={styles.sidebarRowDescription} numberOfLines={1}>{entry.description}</Text>
                        </View>
                        <AnimatedCountBadge count={entry.badge} max={99} style={styles.sidebarBadge} textStyle={styles.sidebarBadgeText} />
                      </TouchableOpacity>
                    ))}
                  </View>
                ))}
              </ScrollView>
            </SafeAreaView>
          </Animated.View>
        </View>
      </Modal>

      <Modal visible={shopDetailsVisible} transparent animationType="fade" onRequestClose={closeShopDetails}>
        <View style={styles.modalOverlay}>
          <TouchableOpacity style={styles.modalBackdrop} activeOpacity={1} onPress={closeShopDetails} />
          <View style={[styles.modalCard, styles.shopDetailsModalCard]}>
            <KeyboardAwareScrollView
              style={styles.modalScroll}
              contentContainerStyle={styles.modalScrollContent}
              showsVerticalScrollIndicator
              nestedScrollEnabled
              scrollEnabled
              overScrollMode="always"
              keyboardShouldPersistTaps="handled"
            >
              <Text style={styles.modalTitle}>{shopDetailsEditable ? "Shop Profile" : "Shop Details"}</Text>
              <Text style={styles.modalCaption}>
                {shopDetailsEditable
                  ? "Update the storefront image and core business details that customers see first."
                  : "Review your storefront and registered business information."}
              </Text>

              {shopDetailsEditable && isVerified ? (
                <View style={[styles.shopStatusCard, subscriptionExpired ? styles.statusControlExpired : null]}>
                  <View style={styles.statusControlHeader}>
                    <View style={styles.sectionHeadingBlock}>
                      <Text style={styles.shopStatusCardTitle}>Shop Status</Text>
                      <Text style={styles.shopStatusCardDesc}>
                        {subscriptionExpired
                          ? "Your subscription has expired and your storefront is hidden from buyers."
                          : shopStatus === "live"
                            ? "Your shop is online and buyers can browse products and send requests."
                            : paymentVerified
                              ? "Your shop is offline and hidden from buyers. Use Go Live when you are ready."
                              : payment?.status === "pending"
                                ? "Your payment is under review. Status control unlocks after verification."
                                : "A verified registration payment is required to go live."}
                      </Text>
                      </View>
                    <View style={styles.profileStatusBadge}>
                      <View style={[styles.profileStatusDot, shopStatus !== "live" && styles.profileStatusDotOffline]} />
                      <Text style={[styles.profileStatusText, shopStatus !== "live" && styles.profileStatusTextOffline]}>
                        {shopStatus === "live" ? "Live" : statusMeta.label}
                      </Text>
                      </View>
                    </View>

                  {subscriptionActive ? (
                    <View style={styles.subscriptionPill}>
                      <Ionicons name="calendar-outline" size={15} color="#1e5b3a" />
                      <Text style={styles.subscriptionPillText}>
                        Active until {formatSubscriptionDate(subscriptionEnd)} · {subscriptionDaysLeft} day{subscriptionDaysLeft === 1 ? "" : "s"} left
                      </Text>
                      </View>
                  ) : subscriptionExpired ? (
                    <View style={[styles.subscriptionPill, styles.subscriptionPillExpired]}>
                      <Ionicons name="alert-circle-outline" size={15} color="#8f2525" />
                      <Text style={[styles.subscriptionPillText, styles.subscriptionPillTextExpired]}>
                        Expired on {formatSubscriptionDate(subscriptionEnd)}
                      </Text>
                      </View>
                  ) : null}

                  {!paymentVerified || subscriptionExpired ? (
                    <TouchableOpacity
                      style={[styles.statusControlButton, { backgroundColor: "#0f766e", marginBottom: 10 }]}
                      onPress={() => {
                        closeShopDetails();
                        openLifeCyclePayments();
                      }}
                    >
                      <Ionicons name="shield-checkmark-outline" size={18} color="#ffffff" />
                      <Text style={styles.statusControlButtonText}>
                        {payment?.status === "pending" && payment.paymentProvider === "xendit"
                          ? "Continue Online Checkout"
                          : subscriptionExpired ? "Renew Online (GCash, Cards & Maya)" : "Pay Online (GCash, Cards & Maya)"}
                      </Text>
                    </TouchableOpacity>
                  ) : null}

                  <TouchableOpacity
                    style={[
                      styles.statusControlButton,
                      shopStatus === "live" ? styles.statusControlButtonOffline : null,
                      savingStatus ? styles.heroButtonDisabled : null,
                    ]}
                    onPress={shopStatus === "live" ? handleGoOffline : handleGoLive}
                    disabled={savingStatus}
                  >
                    {savingStatus ? <ActivityIndicator size="small" color="#ffffff" /> : (
                      <Ionicons name={shopStatus === "live" ? "moon-outline" : "radio-outline"} size={18} color="#ffffff" />
                    )}
                    <Text style={styles.statusControlButtonText}>
                      {savingStatus ? "Updating..." : subscriptionExpired ? "Renewal Required" : shopStatus === "live" ? "Go Offline" : "Go Live"}
                    </Text>
                  </TouchableOpacity>
                  </View>
              ) : null}

              {shopDetailsEditable ? (
                <>
                  <View style={styles.editPhotoCard}>
                    {coverImageUrl ? (
                      <AnimatedRemoteImage uri={coverImageUrl} style={styles.editCoverPreview} deliveryWidth={900} deliveryHeight={420} />
                    ) : (
                      <View style={styles.editCoverFallback}>
                        <Ionicons name="image-outline" size={30} color="#c2c9c3" />
                        <Text style={styles.editCoverFallbackText}>No cover photo</Text>
                        </View>
                    )}

                    <View style={styles.editAvatarWrap}>
                      {shopImageUrl ? (
                        <AnimatedRemoteImage uri={shopImageUrl} style={styles.editAvatar} deliveryWidth={240} deliveryHeight={240} />
                      ) : (
                        <View style={styles.editAvatarFallback}>
                          <Ionicons name="storefront-outline" size={30} color="#22312d" />
                          </View>
                      )}
                      </View>
                    </View>

                  <View style={styles.editPhotoButtons}>
                    <TouchableOpacity style={styles.modalOutlineButton} onPress={pickAndUploadShopCover} disabled={uploadingShopCover}>
                      {uploadingShopCover ? <ActivityIndicator size="small" color="#7f6653" /> : <Ionicons name="image-outline" size={18} color="#7f6653" />}
                      <Text style={styles.modalOutlineButtonText}>{uploadingShopCover ? "Uploading..." : "Edit Cover Photo"}</Text>
                    </TouchableOpacity>

                    <TouchableOpacity style={styles.modalOutlineButton} onPress={pickAndUploadShopImage} disabled={uploadingShopImage}>
                      {uploadingShopImage ? <ActivityIndicator size="small" color="#7f6653" /> : <Ionicons name="camera-outline" size={18} color="#7f6653" />}
                      <Text style={styles.modalOutlineButtonText}>{uploadingShopImage ? "Uploading..." : "Edit Profile Picture"}</Text>
                    </TouchableOpacity>
                    </View>

                  <Text style={styles.inputLabel}>Shop Name</Text>
                  <TextInput style={styles.input} value={shopNameInput} onChangeText={setShopNameInput} />

                  <Text style={styles.inputLabel}>Shop Bio</Text>
                  <TextInput
                    style={[styles.input, styles.multilineInput]}
                    value={shopBioInput}
                    onChangeText={setShopBioInput}
                    placeholder="Introduce your shop"
                    placeholderTextColor="#9aa39f"
                    multiline
                    maxLength={101}
                    textAlignVertical="top"
                  />
                  <View style={styles.bioMetaRow}>
                    <View style={styles.bioPublicLabel}>
                      <Ionicons name="globe-outline" size={13} color="#6d7873" />
                      <Text style={styles.bioMetaText}>Public</Text>
                    </View>
                    <Text style={styles.bioMetaText}>{shopBioInput.length}/101</Text>
                  </View>

                  <Text style={styles.inputLabel}>Shop Address</Text>
                  <TextInput style={styles.input} value={shopAddressInput} onChangeText={setShopAddressInput} />

                  <Text style={styles.inputLabel}>Phone Number</Text>
                  <TextInput
                    style={styles.input}
                    value={shopPhoneInput}
                    onChangeText={setShopPhoneInput}
                    keyboardType="phone-pad"
                  />

                  <View style={styles.modalActionStack}>
                    <TouchableOpacity style={styles.modalPrimaryButton} onPress={saveShopDetails} disabled={savingShop}>
                      {savingShop ? <ActivityIndicator size="small" color="#fff8f1" /> : null}
                      <Text style={styles.modalPrimaryButtonText}>Save Details</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.modalGhostButton} onPress={closeShopDetails}>
                      <Text style={styles.modalGhostButtonText}>Close</Text>
                    </TouchableOpacity>
                    </View>
                </>
              ) : (
                <>
                  <View style={styles.readOnlyDetailsSection}>
                    <Text style={styles.readOnlySectionTitle}>Storefront Information</Text>
                    <DetailRow icon="storefront-outline" label="Shop Name" value={shopInfo?.shopName || "Not provided"} />
                    <DetailRow icon="document-text-outline" label="Shop Bio" value={shopInfo?.bio || "Not provided"} />
                    <DetailRow icon="location-outline" label="Shop Address" value={shopInfo?.shopAddress || "Not provided"} />
                    <DetailRow icon="call-outline" label="Phone Number" value={shopInfo?.shopPhoneNumber || "Not provided"} />
                    </View>

                  <View style={styles.readOnlyDetailsSection}>
                    <Text style={styles.readOnlySectionTitle}>Registered Business Information</Text>
                    <DetailRow icon="business-outline" label="Business Name" value={businessInfo?.businessName || "Not provided"} />
                    <DetailRow icon="person-outline" label="Registered Owner" value={businessInfo?.individualRegisteredName || "Not provided"} />
                    <DetailRow icon="map-outline" label="General Location" value={businessInfo?.generalLocation || "Not provided"} />
                    <DetailRow icon="navigate-outline" label="Registered Address" value={businessInfo?.registeredAddress || "Not provided"} />
                    <DetailRow icon="mail-outline" label="ZIP Code" value={businessInfo?.zipCode || "Not provided"} />
                    <DetailRow icon="document-text-outline" label="TIN" value={businessInfo?.tin || "Not provided"} />
                    <DetailRow icon="receipt-outline" label="VAT Status" value={businessInfo?.vatRegistrationStatus || "Not provided"} />
                    </View>

                  <View style={styles.readOnlyActions}>
                    <TouchableOpacity style={styles.modalPrimaryButton} onPress={() => setShopDetailsEditable(true)}>
                      <Ionicons name="create-outline" size={17} color="#ffffff" />
                      <Text style={styles.modalPrimaryButtonText}>Edit Shop Profile</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.modalGhostButton} onPress={closeShopDetails}>
                      <Text style={styles.modalGhostButtonText}>Close</Text>
                    </TouchableOpacity>
                    </View>
                </>
              )}
            </KeyboardAwareScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={paymentSettingsVisible} transparent animationType="fade" onRequestClose={closePaymentSettings}>
        <View style={styles.modalOverlay}>
          <TouchableOpacity style={styles.modalBackdrop} activeOpacity={1} onPress={closePaymentSettings} />
          <View style={[styles.modalCard, styles.shopDetailsModalCard]}>
            <KeyboardAwareScrollView
              style={styles.modalScroll}
              contentContainerStyle={styles.modalScrollContent}
              showsVerticalScrollIndicator
              nestedScrollEnabled
              scrollEnabled
              overScrollMode="always"
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.paymentSettingsHeader}>
                <View style={styles.paymentSettingsHeaderIcon}>
                  <Ionicons name="card-outline" size={22} color="#22312d" />
                </View>
                <View style={styles.paymentSettingsHeaderCopy}>
                  <Text style={styles.modalTitle}>Customer Payments Setup</Text>
                  <Text style={styles.paymentSettingsHeaderCaption}>Set how families pay after you accept a request.</Text>
                </View>
                <TouchableOpacity style={styles.paymentSettingsClose} onPress={closePaymentSettings} accessibilityLabel="Close payment settings">
                  <Ionicons name="close" size={20} color="#53615d" />
                </TouchableOpacity>
              </View>

              <View style={[styles.paymentSetupSummary, paymentDraftReady ? styles.paymentSetupSummaryReady : null]}>
                <View style={[styles.paymentSetupStatusDot, paymentDraftReady ? styles.paymentSetupStatusDotReady : null]} />
                <View style={styles.paymentSetupSummaryCopy}>
                  <Text style={styles.paymentSetupSummaryTitle}>{paymentDraftReady ? "Ready to receive payments" : "Finish payment setup"}</Text>
                  <Text style={styles.paymentSetupSummaryText}>
                    {paymentDraftReady
                      ? "Online checkout and your default amount are ready for customer payments."
                      : "Add a valid customer payment amount before saving."}
                  </Text>
                </View>
              </View>


              <View style={styles.paymentSetupSection}>
                <View style={styles.paymentSetupSectionHeader}>
                  <View style={styles.paymentSetupStep}><Text style={styles.paymentSetupStepText}>1</Text></View>
                  <View style={styles.paymentSetupSectionCopy}>
                    <Text style={styles.paymentSetupSectionTitle}>Default Payment Amount</Text>
                    <Text style={styles.paymentSetupSectionText}>This amount is shown when a service request is accepted.</Text>
                  </View>
                </View>

                <Text style={styles.inputLabel}>Amount Requesters Must Send (₱)</Text>
                <TextInput
                  style={[styles.input, styles.paymentAmountInput]}
                  value={paymentFeeInput}
                  onChangeText={setPaymentFeeInput}
                  placeholder="e.g. 2000"
                  keyboardType="decimal-pad"
                />
              </View>

              <View style={styles.paymentGatewayInfoCard}>
                <Ionicons name="information-circle-outline" size={18} color="#7f6653" />
                <Text style={styles.paymentGatewayInfoText}>
                  Customer payments are split automatically: 30% commission to LifeCycle Admin and 70% directly to your shop.
                </Text>
              </View>

              <View style={styles.modalActionStack}>
                <TouchableOpacity
                  style={[styles.modalPrimaryButton, !paymentDraftReady || savingPayment ? styles.paymentSetupSaveDisabled : null]}
                  onPress={savePaymentSettings}
                  disabled={savingPayment || !paymentDraftReady}
                >
                  {savingPayment ? (
                    <ActivityIndicator size="small" color="#fff8f1" />
                  ) : (
                    <Ionicons name="checkmark-circle-outline" size={18} color="#ffffff" />
                  )}
                  <Text style={styles.modalPrimaryButtonText}>{savingPayment ? "Saving..." : "Save Payment Settings"}</Text>
                </TouchableOpacity>
              </View>
            </KeyboardAwareScrollView>
          </View>
        </View>
      </Modal>

      <Modal
        visible={Boolean(receiptRequest)}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setReceiptRequest(null)}
      >
        <SafeAreaView style={styles.receiptModalSafeArea}>
          <View style={styles.receiptModalHeader}>
            <AppBackButton
              onPress={() => setReceiptRequest(null)}
              accessibilityLabel="Back from payment receipt"
            />
            <View style={styles.receiptModalHeading}>
              <Text style={styles.receiptModalTitle} numberOfLines={1}>
                {receiptRequest?.productName || "Service Request"}
              </Text>
            </View>
          </View>

          <ScrollView
            style={styles.receiptModalScroll}
            contentContainerStyle={styles.receiptModalContent}
            showsVerticalScrollIndicator={false}
          >
            {receiptRequest?.paymentProofImageUrl ? (
              <Image
                source={{ uri: receiptRequest.paymentProofImageUrl }}
                style={styles.receiptModalImage}
                resizeMode="contain"
                accessibilityLabel="Uploaded payment receipt"
              />
            ) : null}

            <View style={styles.receiptInfoCard}>
              <View style={styles.receiptInfoHeader}>
                <View>
                  <Text style={styles.receiptInfoLabel}>AMOUNT PAID</Text>
                  <Text style={styles.receiptInfoAmount}>
                    {Number(receiptRequest?.paymentAmount) > 0
                      ? formatPhilippinePeso(String(receiptRequest?.paymentAmount))
                      : "Not provided"}
                  </Text>
                  </View>
                <View
                  style={[
                    styles.receiptStatusBadge,
                    String(receiptRequest?.status || "").toLowerCase() === "payment_verified"
                      ? styles.receiptStatusVerified
                      : styles.receiptStatusPending,
                  ]}
                >
                  <Text style={styles.receiptStatusText}>
                    {String(receiptRequest?.status || "").toLowerCase() === "payment_verified" ? "Verified" : "For review"}
                  </Text>
                  </View>
                </View>

              <View style={styles.receiptDivider} />
              <View style={styles.receiptDetailLine}>
                <Text style={styles.receiptDetailKey}>Sender</Text>
                <Text style={styles.receiptDetailValue}>{receiptRequest?.paymentPayerName || "Not provided"}</Text>
                </View>
              <View style={styles.receiptDetailLine}>
                <Text style={styles.receiptDetailKey}>GCash name</Text>
                <Text style={styles.receiptDetailValue}>{receiptRequest?.paymentGcashName || "Not provided"}</Text>
                </View>
              <View style={styles.receiptDetailLine}>
                <Text style={styles.receiptDetailKey}>GCash number</Text>
                <Text style={styles.receiptDetailValue}>{receiptRequest?.paymentGcashNumber || "Not provided"}</Text>
                </View>
              <View style={styles.receiptDetailLine}>
                <Text style={styles.receiptDetailKey}>Reference no.</Text>
                <Text style={styles.receiptDetailValue}>{receiptRequest?.paymentReferenceNumber || "Not provided"}</Text>
                </View>
              <View style={styles.receiptDetailLine}>
                <Text style={styles.receiptDetailKey}>Submitted</Text>
                <Text style={styles.receiptDetailValue}>
                  {receiptRequest?.paymentSubmittedAt
                    ? new Date(receiptRequest.paymentSubmittedAt).toLocaleString(undefined, { hour12: true })
                    : "Not provided"}
                </Text>
                </View>
             </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
      <Modal visible={rejectPaymentVisible} transparent animationType="fade" onRequestClose={closeRejectPayment}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={closeRejectPayment}>
          <TouchableOpacity activeOpacity={1} style={styles.modalCard}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.modalTitle}>Reject Payment</Text>
              <Text style={styles.modalCaption}>
                The family will be asked to review and resubmit their payment. Optionally tell them why their proof was
                not accepted.
              </Text>

              <Text style={styles.inputLabel}>Reason *</Text>
              <TextInput
                style={[styles.input, styles.paymentSetupReasonInput]}
                value={rejectPaymentText}
                onChangeText={setRejectPaymentText}
                placeholder="e.g. Blurry screenshot, wrong reference number"
                placeholderTextColor="#9aa39d"
                multiline
              />

              <View style={styles.modalActionStack}>
                <TouchableOpacity
                  style={[styles.modalDangerButton, rejectingPayment ? styles.heroButtonDisabled : null]}
                  onPress={() => void confirmRejectPayment()}
                  disabled={rejectingPayment}
                >
                  <Text style={styles.modalDangerButtonText}>
                    {rejectingPayment ? "Rejecting..." : "Reject Payment"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.modalGhostButton} onPress={closeRejectPayment} disabled={rejectingPayment}>
                  <Text style={styles.modalGhostButtonText}>Cancel</Text>
                </TouchableOpacity>
                </View>
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* ── REVENUE GOAL MODAL ── */}
      <Modal visible={goalModalVisible} transparent animationType="fade" onRequestClose={isModalConfirmationOpen ? closeModalConfirmation : closeGoalModal}>
        <View style={styles.modalOverlay}>
          <TouchableOpacity style={styles.modalBackdrop} activeOpacity={1} onPress={closeGoalModal} />
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Monthly Revenue Goal</Text>
            <Text style={styles.modalCaption}>
              Set a personal target to track your progress each month. Only you can see this.
            </Text>
            <Text style={styles.inputLabel}>Target amount (PHP)</Text>
            <TextInput
              style={[styles.input, styles.paymentAmountInput]}
              value={goalInput}
              onChangeText={setGoalInput}
              placeholder="e.g. 50000"
              placeholderTextColor="#9aa39d"
              keyboardType="decimal-pad"
            />
            <View style={styles.modalActionStack}>
              <TouchableOpacity
                style={[styles.modalPrimaryButton, savingGoal ? styles.heroButtonDisabled : null]}
                onPress={() => void saveGoal()}
                disabled={savingGoal}
              >
                <Text style={styles.modalPrimaryButtonText}>{savingGoal ? 'Saving...' : 'Save Goal'}</Text>
              </TouchableOpacity>
              {goalAmount > 0 ? (
                <TouchableOpacity style={styles.modalDangerButton} onPress={clearGoal}>
                  <Text style={styles.modalDangerButtonText}>Clear Goal</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity style={styles.modalGhostButton} onPress={closeGoalModal}>
                <Text style={styles.modalGhostButtonText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
        {modalConfirmation}
      </Modal>

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  incomingNotice: {
    position: "absolute", left: 16, right: 16, alignSelf: "center", maxWidth: 460,
    zIndex: 4, flexDirection: "row", borderRadius: 14, borderWidth: 1, borderColor: "#a6c7b8",
    backgroundColor: "#edf8f2", elevation: 7, shadowColor: "#17382f", shadowOpacity: 0.18,
    shadowRadius: 10, shadowOffset: { width: 0, height: 4 },
  },
  incomingNoticeButton: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, minHeight: 54, paddingLeft: 14 },
  incomingNoticeTitle: { color: "#223b32", flex: 1, fontSize: 14, fontWeight: "800" },
  incomingNoticeAction: { color: "#315e4f", fontSize: 14, fontWeight: "800" },
  incomingNoticeDismiss: { width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  screen: {
    flex: 1,
    backgroundColor: "#f5f7f4",
  },
  screenBody: {
    flex: 1,
    position: "relative",
  },
  loadingWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    paddingHorizontal: 24,
  },
  loadingText: {
    color: "#77827d",
    fontSize: 14,
    fontWeight: "700",
  },
  content: {
    paddingBottom: 32,
  },
  heroSection: {
    height: 438,
    paddingHorizontal: 12,
    paddingTop: 0,
    backgroundColor: "#24342e",
    overflow: "visible",
  },
  heroImage: {
    ...StyleSheet.absoluteFill,
    opacity: 0.9,
  },
  heroOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(15, 23, 20, 0.34)",
  },
  topBar: {
    zIndex: 2,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255, 255, 255, 0.58)",
    borderWidth: 1,
    borderColor: "rgba(23, 23, 23, 0.08)",
  },
  settingsButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255, 255, 255, 0.58)",
    borderWidth: 1,
    borderColor: "rgba(23, 23, 23, 0.08)",
  },
  topBarText: {
    flex: 1,
  },
  topBarTitle: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "900",
    marginTop: 2,
  },
  statusChip: {
    alignSelf: "flex-start",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  statusChipText: {
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.6,
  },
  profileStatusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 4,
  },
  profileStatusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#20a545",
  },
  profileStatusDotOffline: {
    backgroundColor: "#8e9a94",
  },
  profileStatusText: {
    color: "#16843a",
    fontSize: 12,
    fontWeight: "900",
  },
  profileStatusTextOffline: {
    color: "#6f7b76",
  },
  heroContent: {
    zIndex: 2,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginTop: 18,
  },
  heroAvatarWrap: {
    flexShrink: 0,
    alignSelf: "center",
  },
  heroAvatarImage: {
    width: 76,
    height: 76,
    borderRadius: 22,
    borderWidth: 3,
    borderColor: "rgba(255, 255, 255, 0.68)",
  },
  heroAvatarFallback: {
    width: 76,
    height: 76,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255, 255, 255, 0.44)",
    borderWidth: 1,
    borderColor: "rgba(23, 23, 23, 0.08)",
  },
  heroTextBlock: {
    flex: 1,
    minWidth: 0,
    justifyContent: "center",
  },
  heroTitle: {
    color: "#22312d",
    fontSize: 25,
    lineHeight: 30,
    fontWeight: "900",
    marginTop: 3,
  },
  heroSubtitle: {
    color: "#53615d",
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
  },
  heroMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 10,
  },
  heroMetaText: {
    flexShrink: 1,
    color: "#292524",
    fontSize: 13,
    fontWeight: "700",
  },
  centerProfilePanel: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    minHeight: 214,
    paddingTop: 76,
    paddingHorizontal: 18,
    paddingBottom: 17,
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
  },
  centerProfileAvatarWrap: {
    position: "absolute",
    top: -72,
    width: 144,
    height: 144,
    padding: 5,
    borderRadius: 72,
    backgroundColor: "#ffffff",
    shadowColor: "#17241e",
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 7,
  },
  centerProfileAvatar: { width: "100%", height: "100%", borderRadius: 67 },
  centerProfileAvatarFallback: { flex: 1, alignItems: "center", justifyContent: "center", borderRadius: 67, backgroundColor: "#e8efe9" },
  centerOnlineIndicator: {
    position: "absolute",
    right: 3,
    bottom: 9,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 4,
    borderColor: "#ffffff",
    backgroundColor: "#20a545",
  },
  centerOfflineIndicator: { backgroundColor: "#8e9a94" },
  centerProfileName: { maxWidth: "100%", color: "#111614", fontSize: 27, lineHeight: 32, fontWeight: "900", textAlign: "center" },
  centerProfileMetaRow: { width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "center", flexWrap: "wrap", gap: 8, marginTop: 9 },
  centerProfileMetaItem: { maxWidth: "46%", flexDirection: "row", alignItems: "center", gap: 5 },
  centerProfileMetaText: { flexShrink: 1, color: "#68756f", fontSize: 11, fontWeight: "700" },
  centerProfileDivider: { width: 3, height: 3, borderRadius: 2, backgroundColor: "#b0b9b4", marginHorizontal: 1 },
  centerProfileBioButton: { maxWidth: "88%", minHeight: 28, alignItems: "center", justifyContent: "center", marginTop: 8, paddingHorizontal: 8 },
  centerProfileBio: { color: "#3c4944", fontSize: 13, lineHeight: 18, fontWeight: "600", textAlign: "center" },
  centerProfileBioEmpty: { color: "#315f50", fontWeight: "800" },
  shopStatusCard: {
    marginBottom: 12,
  },
  shopStatusCardTitle: {
    display: "none",
    color: "#22312d",
    fontSize: 18,
    fontWeight: "900",
  },
  shopStatusCardDesc: {
    display: "none",
    color: "#62706b",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4,
  },
  heroButtonDisabled: {
    opacity: 0.48,
  },
  statusBanner: {
    marginHorizontal: 20,
    marginTop: -18,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    shadowColor: "#000000",
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
  statusBannerCopy: {
    flex: 1,
  },
  statusBannerTitle: {
    fontSize: 15,
    fontWeight: "900",
  },
  statusBannerText: {
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4,
  },
  readOnlyDetailsSection: {
    borderWidth: 1,
    borderColor: "#d9d6cd",
    borderRadius: 18,
    backgroundColor: "#ffffff",
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  readOnlySectionTitle: {
    color: "#22312d",
    fontSize: 15,
    fontWeight: "900",
    marginBottom: 4,
  },
  readOnlyActions: {
    gap: 10,
    marginTop: 2,
  },
  shopToolsSection: {
    marginHorizontal: 20,
    marginTop: 16,
  },
  shopToolsHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    marginBottom: 12,
  },
  shopToolsTitle: {
    color: "#22312d",
    fontSize: 20,
    fontWeight: "900",
  },
  shopToolsSubtitle: {
    color: "#62706b",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 3,
  },
  attentionCountBadge: {
    minWidth: 30,
    minHeight: 28,
    borderRadius: 6,
    paddingHorizontal: 8,
    backgroundColor: "#9f2f2f",
    alignItems: "center",
    justifyContent: "center",
  },
  attentionCountBadgeText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "900",
  },
  noPendingWork: {
    borderTopWidth: 1,
    borderTopColor: "#e5eae7",
    paddingTop: 12,
    color: "#62706b",
    fontSize: 13,
  },
  shopToolsGrid: {
    gap: 8,
  },
  shopToolGroupEntry: {
    gap: 9,
  },
  shopToolGroupHeader: {
    paddingHorizontal: 2,
    paddingTop: 7,
  },
  shopToolGroupLabel: {
    color: "#8a745b",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.8,
  },
  shopToolGroupDescription: {
    color: "#7a8580",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 2,
  },
  shopToolCard: {
    minHeight: 76,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#d9d6cd",
    backgroundColor: "#ffffff",
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    shadowColor: "#000000",
    shadowOpacity: 0.05,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 4 },
    elevation: 1,
  },
  shopToolCardActive: {
    backgroundColor: "#22312d",
    borderColor: "#22312d",
  },
  shopToolCardUrgent: {
    borderColor: "#d8a77d",
    backgroundColor: "#fffaf4",
  },
  shopToolIcon: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#e7eee4",
  },
  shopToolIconActive: {
    backgroundColor: "rgba(255, 255, 255, 0.16)",
  },
  shopToolBadge: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    paddingHorizontal: 6,
    backgroundColor: "#a43535",
    alignItems: "center",
    justifyContent: "center",
  },
  shopToolBadgeText: {
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "900",
  },
  shopToolLabel: {
    color: "#22312d",
    fontSize: 14,
    fontWeight: "900",
  },
  shopToolLabelActive: {
    color: "#ffffff",
  },
  shopToolDescription: {
    color: "#6c7772",
    fontSize: 11,
    lineHeight: 15,
    marginTop: 3,
  },
  shopToolDescriptionActive: {
    color: "#d8e2de",
  },
  shopToolArrow: {
    width: 28,
    height: 28,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#edf1ec",
  },
  shopToolArrowActive: {
    backgroundColor: "rgba(255, 255, 255, 0.14)",
  },
  shopToolCopy: {
    flex: 1,
    minWidth: 0,
  },
  shopToolTrailing: {
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  dashboardGroupHeader: {
    marginHorizontal: 20,
    marginTop: 24,
    marginBottom: 4,
  },
  dashboardGroupEyebrow: {
    color: "#668078",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.1,
  },
  dashboardGroupTitle: {
    color: "#22312d",
    fontSize: 21,
    lineHeight: 27,
    fontWeight: "900",
    marginTop: 4,
  },
  dashboardGroupSubtitle: {
    color: "#73807b",
    fontSize: 12,
    lineHeight: 18,
    marginTop: 3,
  },
  actionSection: {
    marginHorizontal: 20,
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 16,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderRadius: 12,
    borderColor: "#d9e1dc",
  },
  actionSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 12,
  },
  dashboardHeaderLead: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  dashboardCompactHeading: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  dashboardHeaderIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#e9f1ed",
  },
  attentionRow: {
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    borderTopWidth: 1,
    borderTopColor: "#e6e1d8",
    paddingVertical: 11,
  },
  attentionNumber: {
    minWidth: 34,
    height: 34,
    borderRadius: 12,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f1dfd5",
  },
  attentionNumberText: {
    color: "#8b3d2f",
    fontSize: 13,
    fontWeight: "900",
  },
  attentionRowCopy: {
    flex: 1,
  },
  attentionRowTitle: {
    color: "#22312d",
    fontSize: 13,
    fontWeight: "900",
  },
  attentionRowText: {
    color: "#6c7772",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 2,
  },
  waitingNote: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    borderRadius: 14,
    backgroundColor: "#f2ece5",
    paddingHorizontal: 12,
    paddingVertical: 11,
    marginTop: 10,
  },
  waitingNoteText: {
    flex: 1,
    color: "#6f5a48",
    fontSize: 11,
    lineHeight: 16,
  },
  completedSummaryText: {
    color: "#62706b",
    fontSize: 11,
    textAlign: "center",
  },
  analyticsSection: {
    marginHorizontal: 20,
    marginTop: 5,
    backgroundColor: "transparent",
    borderTopWidth: 1,
    borderTopColor: "#d8dfdb",
    paddingBottom: 4,
  },
  analyticsSectionHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 0,
    paddingTop: 24,
    paddingBottom: 16,
  },
  analyticsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginHorizontal: 0,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "#dde4e0",
    backgroundColor: "transparent",
  },
  analyticsItem: {
    width: "50%",
    minHeight: 100,
    justifyContent: "center",
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  analyticsItemRightBorder: {
    borderRightWidth: 1,
    borderRightColor: "#e3e7e4",
  },
  analyticsItemBottomBorder: {
    borderBottomWidth: 1,
    borderBottomColor: "#e3e7e4",
  },
  analyticsValue: {
    color: "#22312d",
    fontSize: 20,
    fontWeight: "900",
  },
  analyticsLabel: {
    color: "#62706b",
    fontSize: 11,
    fontWeight: "700",
    marginTop: 4,
  },
  analyticsDetail: {
    color: "#88928e",
    fontSize: 10,
    lineHeight: 14,
    marginTop: 3,
  },
  analyticsTrendPositive: {
    color: "#2f6b55",
  },
  analyticsTrendNegative: {
    color: "#a84c48",
  },
  analyticsChartBlock: {
    marginHorizontal: 0,
    marginTop: 0,
    paddingHorizontal: 0,
    paddingVertical: 20,
    borderBottomWidth: 1,
    borderBottomColor: "#dde4e0",
    backgroundColor: "transparent",
  },
  chartHeading: {
    marginBottom: 12,
  },
  chartHeadingRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 14,
  },
  chartHeadingCopy: {
    flex: 1,
    minWidth: 0,
  },
  chartMetricSwitch: {
    flexDirection: "row",
    padding: 3,
    borderRadius: 10,
    backgroundColor: "#e7ece9",
  },
  chartMetricButton: {
    minHeight: 30,
    justifyContent: "center",
    borderRadius: 8,
    paddingHorizontal: 10,
  },
  chartMetricButtonActive: {
    backgroundColor: "#ffffff",
    shadowColor: "#16241f",
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  chartMetricButtonText: {
    color: "#7a8580",
    fontSize: 10,
    fontWeight: "800",
  },
  chartMetricButtonTextActive: {
    color: "#315f50",
  },
  analyticsChartTitle: {
    color: "#22312d",
    fontSize: 16,
    fontWeight: "900",
  },
  analyticsChartCaption: {
    color: "#78837e",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 3,
  },
  giftedChartCanvas: {
    width: "100%",
    paddingTop: 6,
  },
  chartAxisText: {
    color: "#7c8984",
    fontSize: 9,
    fontWeight: "600",
  },
  chartTooltip: {
    width: 108,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#dce3df",
    backgroundColor: "#ffffff",
    paddingHorizontal: 10,
    paddingVertical: 7,
    shadowColor: "#16241f",
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  chartTooltipLabel: {
    color: "#7c8984",
    fontSize: 9,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  chartTooltipValue: {
    fontSize: 13,
    fontWeight: "900",
    marginTop: 2,
  },
  analyticsStatusBlock: {
    paddingVertical: 20,
    borderBottomWidth: 1,
    borderBottomColor: "#dde4e0",
  },
  giftedDonutCanvas: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 4,
  },
  donutCenterLabel: {
    alignItems: "center",
    justifyContent: "center",
  },
  donutCenterValue: {
    color: "#22312d",
    fontSize: 24,
    fontWeight: "900",
  },
  donutCenterCaption: {
    color: "#53645e",
    fontSize: 10,
    fontWeight: "800",
    marginTop: 1,
  },
  donutCenterDetail: {
    color: "#8a948f",
    fontSize: 9,
    fontWeight: "600",
    marginTop: 2,
  },
  statusChartLayout: {
    flexDirection: "row",
    alignItems: "center",
    gap: 18,
  },
  statusLegend: {
    flex: 1,
    minWidth: 0,
  },
  statusLegendRow: {
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#e1e6e3",
  },
  statusLegendDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    marginRight: 8,
  },
  statusLegendLabel: {
    flex: 1,
    color: "#40504a",
    fontSize: 11,
    fontWeight: "700",
  },
  statusLegendPercent: {
    width: 36,
    textAlign: "right",
    color: "#7a8580",
    fontSize: 10,
  },
  statusLegendValue: {
    width: 28,
    textAlign: "right",
    color: "#22312d",
    fontSize: 11,
    fontWeight: "900",
  },
  chartEmptyState: {
    minHeight: 120,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  chartEmptyText: {
    color: "#78837e",
    fontSize: 12,
  },
  operationalSummary: {
    flexDirection: "row",
    alignItems: "stretch",
    borderBottomWidth: 1,
    borderBottomColor: "#dde4e0",
    paddingVertical: 18,
  },
  operationalMetric: {
    flex: 1,
    alignItems: "center",
    justifyContent: "flex-start",
    paddingHorizontal: 5,
  },
  operationalDivider: {
    width: 1,
    backgroundColor: "#dfe4e1",
  },
  operationalValue: {
    color: "#22312d",
    fontSize: 15,
    fontWeight: "900",
    textAlign: "center",
  },
  operationalLabel: {
    color: "#78837e",
    fontSize: 9,
    lineHeight: 13,
    textAlign: "center",
    marginTop: 4,
  },
  reportsLink: {
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
  },
  reportsLinkCopy: {
    flex: 1,
    minWidth: 0,
  },
  reportsLinkTitle: {
    color: "#315f50",
    fontSize: 13,
    fontWeight: "900",
  },
  reportsLinkText: {
    color: "#7a8580",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 2,
  },
  statusControlExpired: {
  },
  statusControlHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  subscriptionPill: {
    display: "none",
    marginTop: 14,
    borderRadius: 14,
    backgroundColor: "#e7f5ec",
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  subscriptionPillExpired: {
    backgroundColor: "#fdecec",
  },
  subscriptionPillText: {
    flex: 1,
    color: "#1e5b3a",
    fontSize: 12,
    fontWeight: "800",
  },
  subscriptionPillTextExpired: {
    color: "#8f2525",
  },
  statusControlButton: {
    display: "none",
    minHeight: 48,
    borderRadius: 16,
    backgroundColor: "#1e5b3a",
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  statusControlButtonOffline: {
    backgroundColor: "#7c4a35",
  },
  statusControlButtonText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "900",
  },
  orderCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#d9d6cd",
    backgroundColor: "#ffffff",
    padding: 12,
    marginTop: 10,
    flexDirection: "row",
    gap: 12,
  },
  orderImage: {
    width: 66,
    height: 66,
    borderRadius: 15,
  },
  orderImageFallback: {
    width: 66,
    height: 66,
    borderRadius: 15,
    backgroundColor: "#f1ebe4",
    alignItems: "center",
    justifyContent: "center",
  },
  orderCardCopy: {
    flex: 1,
  },
  orderCardTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  orderCardTitleBlock: {
    flex: 1,
  },
  orderProductName: {
    flex: 1,
    color: "#22312d",
    fontSize: 14,
    fontWeight: "900",
  },
  orderPrice: {
    color: "#7f6653",
    fontSize: 13,
    fontWeight: "900",
    marginTop: 5,
  },
  orderStatusBadge: {
    maxWidth: 112,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  orderStatusWaiting: {
    backgroundColor: "#fef3c7",
  },
  orderStatusDone: {
    backgroundColor: "#e7f5ec",
  },
  orderStatusText: {
    color: "#53615d",
    fontSize: 9,
    fontWeight: "900",
  },
  orderMeta: {
    color: "#62706b",
    fontSize: 11,
    marginTop: 5,
  },
  orderDate: {
    color: "#8f9891",
    fontSize: 10,
    fontWeight: "700",
    marginTop: 6,
  },
  requestViewHint: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 3,
    marginTop: 8,
  },
  requestViewHintText: {
    color: "#7f6653",
    fontSize: 11,
    fontWeight: "900",
  },
  orderActionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 10,
  },
  orderAcceptButton: {
    minHeight: 32,
    borderRadius: 10,
    backgroundColor: "#1e5b3a",
    paddingHorizontal: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  orderAcceptButtonText: {
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "900",
  },
  orderDeclineButton: {
    minHeight: 32,
    borderRadius: 10,
    backgroundColor: "#fee2e2",
    borderWidth: 1,
    borderColor: "#fecaca",
    paddingHorizontal: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  orderDeclineButtonText: {
    color: "#991b1b",
    fontSize: 10,
    fontWeight: "900",
  },
  sectionCard: {
    marginHorizontal: 20,
    marginTop: 16,
    borderRadius: 24,
    backgroundColor: "#f8f6f2",
    borderWidth: 1,
    borderColor: "#d9d6cd",
    padding: 16,
    shadowColor: "#000000",
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 14,
  },
  sectionTitle: {
    color: "#22312d",
    fontSize: 20,
    fontWeight: "900",
  },
  sectionSubtitle: {
    color: "#62706b",
    fontSize: 13,
    lineHeight: 20,
    marginTop: 4,
  },
  sectionHeadingBlock: {
    flex: 1,
  },
  catalogActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  refreshButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#ebf1e8",
    borderWidth: 1,
    borderColor: "#cfdacb",
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#f0e6da",
  },
  detailIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: "#e4ece0",
    alignItems: "center",
    justifyContent: "center",
  },
  detailCopy: {
    flex: 1,
  },
  detailLabel: {
    color: "#86654a",
    fontSize: 12,
    fontWeight: "800",
  },
  detailValue: {
    color: "#292524",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 3,
  },
  emptyState: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#d9d6cd",
    backgroundColor: "#fff",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingVertical: 24,
  },
  emptyStateTitle: {
    color: "#22312d",
    fontSize: 17,
    fontWeight: "900",
    marginTop: 10,
  },
  emptyStateText: {
    color: "#62706b",
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 6,
  },
  emptyStateButton: {
    minHeight: 42,
    borderRadius: 14,
    backgroundColor: "#22312d",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    marginTop: 16,
  },
  emptyStateButtonText: {
    color: "#fff8f1",
    fontSize: 13,
    fontWeight: "900",
  },
  productCard: {
    padding: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#d9d6cd",
    backgroundColor: "#fff",
    marginTop: 12,
  },
  productSummaryRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  productImage: {
    width: 88,
    height: 88,
    borderRadius: 16,
  },
  productImageFallback: {
    width: 88,
    height: 88,
    borderRadius: 16,
    backgroundColor: "#ebf1e8",
    alignItems: "center",
    justifyContent: "center",
  },
  productBody: {
    flex: 1,
  },
  productTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  productName: {
    flex: 1,
    color: "#22312d",
    fontSize: 16,
    fontWeight: "900",
  },
  productPrice: {
    color: "#9a7c5d",
    fontSize: 16,
    fontWeight: "900",
    marginTop: 8,
  },
  productMeta: {
    color: "#62706b",
    fontSize: 12,
    fontWeight: "800",
    marginTop: 4,
  },
  productDescription: {
    color: "#62706b",
    fontSize: 12,
    lineHeight: 18,
    marginTop: 6,
  },
  productActionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 12,
  },
  inlinePrimaryButton: {
    flex: 1,
    minHeight: 38,
    borderRadius: 13,
    backgroundColor: "#22312d",
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  inlinePrimaryButtonText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "900",
  },
  inlineToggleButton: {
    flex: 1,
    minHeight: 38,
    borderRadius: 13,
    backgroundColor: "#f1ebe4",
    borderWidth: 1,
    borderColor: "#dfd1c2",
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  inlineToggleButtonText: {
    color: "#7f6653",
    fontSize: 11,
    fontWeight: "900",
  },
  inlineDangerButton: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: "#fee2e2",
    borderWidth: 1,
    borderColor: "#fecaca",
    alignItems: "center",
    justifyContent: "center",
  },
  productUpdatedText: {
    color: "#8f9891",
    fontSize: 11,
    fontWeight: "700",
    marginTop: 10,
  },
  stateBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  stateLive: {
    backgroundColor: "#fef08a",
  },
  stateSold: {
    backgroundColor: "#fde5e5",
  },
  stateBadgeText: {
    color: "#22312d",
    fontSize: 10,
    fontWeight: "900",
  },
  catalogAddButton: {
    minHeight: 40,
    borderRadius: 14,
    backgroundColor: "#d6e2d2",
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "#c3d0bf",
  },
  catalogAddButtonDisabled: {
    backgroundColor: "#ece9e3",
    borderColor: "#e7e5e4",
  },
  catalogAddButtonText: {
    color: "#22312d",
    fontSize: 13,
    fontWeight: "900",
  },
  catalogAddButtonTextDisabled: {
    color: "#8b938c",
  },
  tabRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 6,
  },
  tabButton: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d9d6cd",
    backgroundColor: "#fff",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  tabButtonActive: {
    backgroundColor: "#22312d",
    borderColor: "#22312d",
  },
  tabButtonText: {
    color: "#62706b",
    fontSize: 12,
    fontWeight: "900",
  },
  tabButtonTextActive: {
    color: "#ffffff",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(16, 10, 8, 0.58)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
  },
  modalCard: {
    width: "100%",
    maxWidth: 460,
    maxHeight: "84%",
    borderRadius: 24,
    backgroundColor: "#f8f6f2",
    borderWidth: 1,
    borderColor: "#d9d6cd",
    padding: 18,
  },
  shopDetailsModalCard: {
    height: "84%",
  },
  sidebarOverlay: {
    flex: 1,
    backgroundColor: "transparent",
  },
  sidebarBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(20, 27, 24, 0.48)",
  },
  sidebarDismissArea: {
    ...StyleSheet.absoluteFill,
  },
  shopSidebar: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    height: "100%",
    backgroundColor: "#ffffff",
    borderLeftWidth: 1,
    borderLeftColor: "#dfe4e1",
    shadowColor: "#000000",
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: { width: -5, height: 0 },
    elevation: 18,
  },
  sidebarSafeArea: {
    flex: 1,
  },
  sidebarHeader: {
    minHeight: 82,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#e7ebe8",
  },
  sidebarIdentity: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    minWidth: 0,
  },
  sidebarAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#e4ece1",
    overflow: "hidden",
  },
  sidebarAvatarImage: {
    width: "100%",
    height: "100%",
  },
  sidebarIdentityCopy: {
    flex: 1,
    minWidth: 0,
  },
  sidebarEyebrow: {
    color: "#7f6653",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.7,
  },
  sidebarShopName: {
    color: "#22312d",
    fontSize: 17,
    fontWeight: "900",
    marginTop: 3,
  },
  sidebarMenuButton: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingVertical: 6,
  },
  sidebarMenuButtonText: {
    color: "#42524c",
    fontSize: 14,
    fontWeight: "800",
  },
  sidebarMenuButtonRow: {
    alignItems: "flex-start",
    paddingHorizontal: 18,
    paddingTop: 12,
  },
  sidebarContent: {
    paddingBottom: 28,
  },
  sidebarFirstSectionLabel: {
    paddingTop: 8,
  },
  sidebarSectionLabel: {
    color: "#7e8984",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.5,
    paddingHorizontal: 18,
    paddingTop: 20,
    paddingBottom: 7,
  },
  sidebarRow: {
    minHeight: 66,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: "#edf0ee",
  },
  sidebarRowIcon: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  sidebarRowCopy: {
    flex: 1,
    minWidth: 0,
  },
  sidebarRowLabel: {
    color: "#22312d",
    fontSize: 15,
    fontWeight: "800",
  },
  sidebarRowDescription: {
    color: "#77817d",
    fontSize: 11,
    lineHeight: 15,
    marginTop: 2,
  },
  sidebarBadge: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#9f2f2f",
  },
  sidebarBadgeText: {
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "900",
  },
  modalScroll: {
    flex: 1,
  },
  modalScrollContent: {
    flexGrow: 1,
    paddingBottom: 96,
  },
  modalTitle: {
    color: "#22312d",
    fontSize: 22,
    fontWeight: "900",
  },
  modalCaption: {
    color: "#62706b",
    fontSize: 13,
    lineHeight: 20,
    marginTop: 6,
    marginBottom: 14,
  },
  inputLabel: {
    color: "#53615d",
    fontSize: 12,
    fontWeight: "900",
    marginBottom: 6,
    marginTop: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: "#d9d6cd",
    borderRadius: 16,
    backgroundColor: "#fbfaf7",
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: "#22312d",
  },
  multilineInput: {
    minHeight: 104,
    textAlignVertical: "top",
  },
  bioMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 7,
    marginBottom: 5,
    paddingHorizontal: 2,
  },
  bioPublicLabel: { flexDirection: "row", alignItems: "center", gap: 4 },
  bioMetaText: { color: "#6d7873", fontSize: 11, fontWeight: "600" },
  editPhotoCard: {
    borderRadius: 18,
    overflow: "hidden",
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#e6e3da",
  },
  editCoverPreview: {
    width: "100%",
    height: 184,
  },
  editCoverFallback: {
    width: "100%",
    height: 184,
    backgroundColor: "#eef1ec",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  editCoverFallbackText: {
    color: "#a6afa9",
    fontSize: 12,
    fontWeight: "600",
  },
  editAvatarWrap: {
    alignSelf: "center",
    marginTop: -56,
    width: 116,
    height: 116,
    borderRadius: 58,
    backgroundColor: "#f8f6f2",
    borderWidth: 3,
    borderColor: "#ffffff",
    shadowColor: "#000000",
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
    overflow: "hidden",
  },
  editAvatar: {
    width: 110,
    height: 110,
    borderRadius: 55,
  },
  editAvatarFallback: {
    width: 110,
    height: 110,
    borderRadius: 55,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#ebf1e8",
  },
  editPhotoButtons: {
    gap: 10,
    marginBottom: 6,
  },
  modalOutlineButton: {
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#d9d6cd",
    backgroundColor: "#fbfaf7",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 10,
  },
  modalOutlineButtonText: {
    color: "#8b7255",
    fontSize: 13,
    fontWeight: "900",
  },
  modalActionStack: {
    gap: 10,
    marginTop: 16,
  },
  modalPrimaryButton: {
    minHeight: 48,
    borderRadius: 16,
    backgroundColor: "#22312d",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  modalPrimaryButtonText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "900",
  },
  modalDangerButton: {
    minHeight: 48,
    borderRadius: 16,
    backgroundColor: "#fee2e2",
    borderWidth: 1,
    borderColor: "#efc4c4",
    alignItems: "center",
    justifyContent: "center",
  },
  modalDangerButtonText: {
    color: "#912929",
    fontSize: 14,
    fontWeight: "900",
  },
  modalGhostButton: {
    minHeight: 46,
    borderRadius: 16,
    backgroundColor: "#ece9e3",
    alignItems: "center",
    justifyContent: "center",
  },
  modalGhostButtonText: {
    color: "#62706b",
    fontSize: 14,
    fontWeight: "900",
  },
  paymentSettingsHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#e6e3da",
  },
  paymentSettingsHeaderIcon: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#dfe8db",
  },
  paymentSettingsHeaderCopy: {
    flex: 1,
  },
  paymentSettingsHeaderCaption: {
    color: "#6b7671",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  paymentSettingsClose: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#ece9e3",
  },
  paymentSetupSummary: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#f2d2a2",
    backgroundColor: "#fffaf3",
    padding: 13,
    marginTop: 16,
  },
  paymentSetupSummaryReady: {
    borderColor: "#bfe3cc",
    backgroundColor: "#f4fbf6",
  },
  paymentSetupStatusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#e7ad59",
    marginTop: 4,
  },
  paymentSetupStatusDotReady: {
    backgroundColor: "#48a868",
  },
  paymentSetupSummaryCopy: {
    flex: 1,
  },
  paymentSetupSummaryTitle: {
    color: "#22312d",
    fontSize: 13,
    fontWeight: "900",
  },
  paymentSetupSummaryText: {
    color: "#62706b",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
  },
  paymentSetupSection: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#d9d6cd",
    backgroundColor: "#ffffff",
    padding: 14,
    marginTop: 14,
  },
  paymentSetupSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 12,
  },
  paymentSetupStep: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#22312d",
  },
  paymentSetupStepText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "900",
  },
  paymentSetupSectionCopy: {
    flex: 1,
  },
  paymentSetupSectionTitle: {
    color: "#22312d",
    fontSize: 14,
    fontWeight: "900",
  },
  paymentSetupSectionText: {
    color: "#77827d",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 2,
  },
  paymentAmountInput: {
    minHeight: 54,
    backgroundColor: "#f7f9f6",
    fontSize: 18,
    fontWeight: "800",
  },
  paymentSetupSaveDisabled: {
    opacity: 0.5,
  },
  paymentGatewayInfoCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 14,
    backgroundColor: "#f1ebe4",
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginTop: 10,
  },
  paymentGatewayInfoText: {
    flex: 1,
    color: "#62706b",
    fontSize: 12,
    lineHeight: 18,
  },
  paymentCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#d9d6cd",
    backgroundColor: "#ffffff",
    padding: 14,
    marginTop: 10,
  },
  paymentStatusPending: {
    backgroundColor: "#fef3c7",
  },
  paymentCompactSummary: {
    marginTop: 8,
  },
  paymentCompactAmount: {
    color: "#22312d",
    fontSize: 17,
    fontWeight: "900",
  },
  paymentCompactMeta: {
    color: "#7b8782",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 3,
  },
  receiptCompactButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 11,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "#ded9ce",
    backgroundColor: "#faf8f3",
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  receiptCompactIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eee7de",
  },
  receiptCompactCopy: {
    flex: 1,
  },
  receiptCompactTitle: {
    color: "#33433e",
    fontSize: 13,
    fontWeight: "900",
  },
  receiptCompactCaption: {
    color: "#7b8782",
    fontSize: 10,
    fontWeight: "600",
    marginTop: 1,
  },
  receiptUnavailableRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 10,
    borderRadius: 12,
    backgroundColor: "#f1efea",
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  receiptUnavailableText: {
    color: "#8a948f",
    fontSize: 11,
    fontWeight: "800",
  },
  paymentDetails: {
    borderRadius: 14,
    backgroundColor: "#f4f1ea",
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 10,
  },
  paymentDetailRow: {
    color: "#62706b",
    fontSize: 12,
    lineHeight: 19,
  },
  paymentDetailLabel: {
    color: "#53615d",
    fontWeight: "900",
  },
  receiptPreviewButton: {
    marginTop: 10,
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#e6e3da",
    backgroundColor: "#22312d",
  },
  receiptPreviewFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    backgroundColor: "#22312d",
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  receiptPreviewFooterText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "900",
  },
  receiptModalSafeArea: {
    flex: 1,
    backgroundColor: "#eef1ec",
  },
  receiptModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#f8f6f2",
    borderBottomWidth: 1,
    borderBottomColor: "#d9d6cd",
  },
  receiptModalHeading: {
    flex: 1,
  },
  receiptModalTitle: {
    color: "#22312d",
    fontSize: 20,
    fontWeight: "900",
    marginTop: 3,
  },
  receiptModalClose: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eef1ec",
    borderWidth: 1,
    borderColor: "#d9d6cd",
  },
  receiptModalScroll: {
    flex: 1,
  },
  receiptModalContent: {
    padding: 16,
    paddingBottom: 36,
  },
  receiptModalImage: {
    width: "100%",
    height: 460,
    borderRadius: 18,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#d9d6cd",
  },
  receiptInfoCard: {
    marginTop: 16,
    borderRadius: 18,
    backgroundColor: "#ffffff",
    padding: 16,
  },
  receiptInfoHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  receiptInfoLabel: {
    color: "#7b8782",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.8,
  },
  receiptInfoAmount: {
    color: "#1f2e2a",
    fontSize: 24,
    fontWeight: "900",
    marginTop: 3,
  },
  receiptStatusBadge: {
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  receiptStatusVerified: {
    backgroundColor: "#dff3e6",
  },
  receiptStatusPending: {
    backgroundColor: "#fef3c7",
  },
  receiptStatusText: {
    color: "#33433e",
    fontSize: 11,
    fontWeight: "900",
  },
  receiptDivider: {
    height: 1,
    backgroundColor: "#ece9e3",
    marginVertical: 14,
  },
  receiptDetailLine: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 18,
    paddingVertical: 6,
  },
  receiptDetailKey: {
    color: "#7b8782",
    fontSize: 12,
    fontWeight: "700",
  },
  receiptDetailValue: {
    flex: 1,
    color: "#33433e",
    fontSize: 12,
    fontWeight: "800",
    textAlign: "right",
  },
  paymentProofImage: {
    width: "100%",
    height: 190,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#e6e3da",
  },
  paymentProofFallback: {
    minHeight: 96,
    borderRadius: 16,
    backgroundColor: "#ece9e3",
    borderWidth: 1,
    borderColor: "#e6e3da",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 10,
  },
  paymentProofFallbackText: {
    color: "#8a948f",
    fontSize: 12,
    fontWeight: "800",
  },
  verifiedNoteRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    borderRadius: 14,
    backgroundColor: "#e7f5ec",
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 10,
  },
  verifiedNoteText: {
    flex: 1,
    color: "#1e5b3a",
    fontSize: 12,
    fontWeight: "800",
    lineHeight: 18,
  },
  rejectReasonCard: {
    marginTop: 10,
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
  // â”€â”€â”€ Dashboard Widget Styles â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  quickStatsStrip: {
    marginHorizontal: 20,
    marginTop: 16,
    gap: 8,
  },
  quickStatsHeader: { paddingVertical: 2 },
  quickStatsTitle: { color: '#22312d', fontSize: 17, fontWeight: '800' },
  quickStatsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  quickStatCell: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 82,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#d9e1dc',
    backgroundColor: '#ffffff',
  },
  quickStatRevenueCell: { borderTopColor: '#2f6b55', borderTopWidth: 3 },
  quickStatValue: { color: '#22312d', fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  quickStatRevenue: { color: '#2f6b55' },
  quickStatValueUrgent: { color: '#9f2f2f' },
  quickStatLabel: { color: '#62706b', fontSize: 11, fontWeight: '700', marginTop: 3 },
  expiryAlert: {
    marginHorizontal: 20,
    marginTop: 7,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#f3c2c2',
    backgroundColor: '#fdecec',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  expiryAlertIcon: { marginTop: 1 },
  expiryAlertCopy: { flex: 1 },
  expiryAlertTitle: { color: '#8f2525', fontSize: 13, fontWeight: '900' },
  expiryAlertText: { color: '#8f2525', fontSize: 11, lineHeight: 16, marginTop: 2 },
  stepperCard: {
    marginHorizontal: 20,
    marginTop: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#d9d6cd',
    backgroundColor: '#ffffff',
    padding: 16,
    shadowColor: '#000000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  stepperTitle: { color: '#22312d', fontSize: 16, fontWeight: '900', marginBottom: 2 },
  stepperSubtitle: { color: '#62706b', fontSize: 12, lineHeight: 18, marginBottom: 14 },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#f0ece5',
  },
  stepCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#e7eee4',
    borderWidth: 1,
    borderColor: '#c8d5c3',
  },
  stepCircleDone: { backgroundColor: '#22312d', borderColor: '#22312d' },
  stepNumber: { color: '#53615d', fontSize: 11, fontWeight: '900' },
  stepCopy: { flex: 1 },
  stepLabel: { color: '#4a5b56', fontSize: 13, fontWeight: '800' },
  stepLabelDone: { color: '#22312d' },
  stepDesc: { color: '#7a8580', fontSize: 11, lineHeight: 16, marginTop: 2 },
  productHealthCard: {
    marginHorizontal: 20,
    marginTop: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#d8dfdb',
    backgroundColor: 'transparent',
    paddingHorizontal: 0,
    paddingVertical: 20,
  },
  productHealthHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  productHealthTitle: { flex: 1, color: '#22312d', fontSize: 15, fontWeight: '900' },
  productHealthLink: { paddingHorizontal: 8, paddingVertical: 4 },
  productHealthLinkText: { color: '#3e7260', fontSize: 12, fontWeight: '900' },
  productHealthRow: { flexDirection: 'row', alignItems: 'center' },
  productHealthStat: { flex: 1, alignItems: 'center', paddingVertical: 6 },
  productHealthDivider: { width: 1, height: 40, backgroundColor: '#e4e9e6' },
  productHealthStatValue: { color: '#22312d', fontSize: 20, fontWeight: '900' },
  productHealthStatLabel: { color: '#7a8580', fontSize: 10, fontWeight: '700', marginTop: 3 },
  upcomingSection: {
    marginHorizontal: 20,
    marginTop: 0,
    borderBottomWidth: 1,
    borderBottomColor: '#d8dfdb',
    backgroundColor: 'transparent',
    paddingHorizontal: 0,
    paddingTop: 20,
    paddingBottom: 12,
  },
  upcomingSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  upcomingSectionTitle: { color: '#22312d', fontSize: 15, fontWeight: '900' },
  upcomingSeeAll: { color: '#3e7260', fontSize: 12, fontWeight: '900' },
  upcomingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#f0ece5',
  },
  upcomingDateBadge: {
    minWidth: 60,
    borderRadius: 10,
    backgroundColor: '#edf1ec',
    paddingHorizontal: 8,
    paddingVertical: 5,
    alignItems: 'center',
  },
  upcomingDateBadgeToday: { backgroundColor: '#22312d' },
  upcomingDateText: { color: '#42534d', fontSize: 10, fontWeight: '900', textAlign: 'center' },
  upcomingDateTextToday: { color: '#ffffff' },
  upcomingRowCopy: { flex: 1, minWidth: 0 },
  upcomingRowTitle: { color: '#22312d', fontSize: 13, fontWeight: '800' },
  upcomingRowSub: { color: '#7a8580', fontSize: 11, marginTop: 2 },
  upcomingStatusPill: {
    borderRadius: 999,
    backgroundColor: '#f0ece5',
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  upcomingStatusText: { color: '#6c7772', fontSize: 9, fontWeight: '900' },
  goalCard: {
    marginHorizontal: 20,
    marginTop: 16,
    borderRadius: 20,
    borderWidth: 0,
    backgroundColor: '#e8f0ec',
    padding: 16,
  },
  goalCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  goalCardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  goalCardTitle: { color: '#22312d', fontSize: 15, fontWeight: '900' },
  goalTrackRow: { flexDirection: 'row', alignItems: 'baseline', marginBottom: 8 },
  goalCurrentAmount: { color: '#22312d', fontSize: 18, fontWeight: '900' },
  goalTargetAmount: { color: '#7a8580', fontSize: 13, fontWeight: '700' },
  goalPct: { color: '#3e7260', fontSize: 16, fontWeight: '900' },
  goalPctReached: { color: '#1e5b3a' },
  goalBar: {
    height: 7,
    borderRadius: 999,
    backgroundColor: '#e7eee4',
    overflow: 'hidden',
    marginBottom: 6,
  },
  goalBarFill: { height: '100%', borderRadius: 999, backgroundColor: '#3e7260' },
  goalBarFillReached: { backgroundColor: '#1e5b3a' },
  goalReachedText: { color: '#1e5b3a', fontSize: 11, fontWeight: '800' },
  goalRemainingText: { color: '#7a8580', fontSize: 11, fontWeight: '700' },
  goalEmptyText: { color: '#9aa39d', fontSize: 12, fontWeight: '700', marginTop: 4 },
  activitySection: {
    marginHorizontal: 20,
    marginTop: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#d8dfdb',
    backgroundColor: 'transparent',
    paddingHorizontal: 0,
    paddingTop: 20,
    paddingBottom: 12,
  },
  activityHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  activityTitle: { color: '#22312d', fontSize: 15, fontWeight: '900' },
  activitySeeAll: { color: '#3e7260', fontSize: 12, fontWeight: '900' },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    borderTopWidth: 1,
    borderTopColor: '#f0ece5',
  },
  activityIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityCopy: { flex: 1, minWidth: 0 },
  activityRowTitle: { color: '#22312d', fontSize: 13, fontWeight: '800' },
  activityRowSub: { color: '#7a8580', fontSize: 11, marginTop: 2 },
  activityTime: { color: '#9aa39d', fontSize: 10, fontWeight: '700' },
  paymentSetupReasonInput: {
    minHeight: 96,
    textAlignVertical: "top",
  },
});

