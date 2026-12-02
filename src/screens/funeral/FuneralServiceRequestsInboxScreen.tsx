import { useCallback, useMemo, useRef, useState } from "react";
import ContentSkeleton, { SkeletonBlock, contentFade } from '@/components/ContentSkeleton';
import AnimatedCountBadge from '@/components/AnimatedCountBadge';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Reanimated, { FadeInDown, ReduceMotion } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "@/services/supabaseClient";
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { useIncomingShopRequests } from '@/hooks/useIncomingShopRequests';
import { useAuth } from '@/context/AuthContext';
import { auth } from "@/services";
import { formatServiceDate, formatServiceTime } from "@/utils/serviceRequestSchedule";
import { isNewShopRequest, type ShopRequestViewState } from '@/utils/serviceRequestFlow';

const RequestCard = Reanimated.createAnimatedComponent(TouchableOpacity);
const incomingRequestEnter = FadeInDown.duration(320).reduceMotion(ReduceMotion.System);

type FuneralServiceRequest = ShopRequestViewState & {
  id: string;
  requesterId: string;
  shopId: string;
  shopName: string;
  productId: string;
  productName: string;
  productPrice?: string;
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
  paymentOption?: "pending" | "full" | "downpayment" | null;
  remainingBalance?: number | string | null;
  paymentAmount?: number | string | null;
  paymentPayerName?: string | null;
  paymentGcashNumber?: string | null;
  paymentReferenceNumber?: string | null;
  paymentProofImageUrl?: string | null;
  paymentSubmittedAt?: any;
  paymentVerifiedAt?: any;
  paymentRejectionReason?: string | null;
  completedAt?: any;
  createdAt?: any;
  acceptedAt?: any;
  declinedAt?: any;
};

const getStatusMeta = (status: string, paymentOption?: string | null) => {
  const normalized = String(status || "").toLowerCase();
  const isDownpayment = String(paymentOption || "").toLowerCase() === "downpayment";
  if (normalized === "accepted_by_shop") {
    return { label: "Accepted", background: "#e7f5ec", text: "#166534" };
  }
  if (normalized === "awaiting_payment") {
    return { label: "Awaiting Payment", background: "#e0eefa", text: "#1c4f7e" };
  }
  if (normalized === "payment_submitted") {
    return {
      label: isDownpayment ? "Downpayment Submitted" : "Payment Submitted",
      background: "#e0eefa",
      text: "#1c4f7e",
    };
  }
  if (normalized === "paid_waiting_for_split") {
    return { label: isDownpayment ? "Downpayment Confirmed" : "Payment Confirmed", background: "#e7f5ec", text: "#166534" };
  }
  if (normalized === "commission_failed") {
    return { label: "Payout Review", background: "#fde8e8", text: "#991b1b" };
  }
  if (normalized === "payment_verified") {
    return {
      label: isDownpayment ? "Downpayment Confirmed" : "Payment Confirmed",
      background: "#e7f5ec",
      text: "#166534",
    };
  }
  if (normalized === "awaiting_customer_confirmation") {
    return { label: "Awaiting Family Confirmation", background: "#fef3c7", text: "#86654a" };
  }
  if (normalized === "completed") {
    return { label: "Completed", background: "#14532d", text: "#ffffff" };
  }
  if (normalized === "declined_by_shop") {
    return { label: "Declined", background: "#fde8e8", text: "#991b1b" };
  }
  if (normalized === "cancelled" || normalized === "cancelled_by_requester") {
    return { label: "Cancelled", background: "#eef1ec", text: "#4c5b57" };
  }
  return { label: normalized === "pending_shop_acceptance" ? "Needs Response" : "Waiting", background: "#fef3c7", text: "#86654a" };
};

const formatTimestamp = (value: any) => {
  const date = value?.toDate ? value.toDate() : value ? new Date(value) : null;
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "Just now";
  return date.toLocaleString(undefined, { hour12: true });
};

const isCustomCasketRequest = (request: FuneralServiceRequest) =>
  request.requestType === "custom_casket" || request.productId === "custom_casket_design";

const dedupeServiceRequests = (requests: FuneralServiceRequest[]) => {
  const seen = new Map<string, FuneralServiceRequest>();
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

export default function FuneralServiceRequestsInboxScreen() {
  const navigation = useNavigation<any>();
  const { user: account } = useAuth();
  const accountId = account?.id;
  const [loading, setLoading] = useState(true);
  const [requests, setRequests] = useState<FuneralServiceRequest[]>([]);
  const hasLoadedRequests = useRef(false);
  const requestLoad = useRef(0);
  const { arrivals, handleInsert } = useIncomingShopRequests(accountId);

  const loadRequests = useCallback(async (background = false) => {
    const user = auth.currentUser;
    if (!user) return;

    const revision = ++requestLoad.current;
    if (!background && !hasLoadedRequests.current) setLoading(true);
    try {
      const { data: rows, error } = await supabase
        .from("funeral_service_requests")
        .select("*")
        .eq("shopId", user.uid)
        .order("createdAt", { ascending: false });

      if (revision !== requestLoad.current) return;
      if (error) throw error;
      const nextRequests = dedupeServiceRequests((rows || []) as FuneralServiceRequest[]);
      setRequests(nextRequests);
      hasLoadedRequests.current = true;
    } catch (error: any) {
      if (!background) Alert.alert("Error", error?.message || "Failed to load service requests.");
    } finally {
      if (revision === requestLoad.current) setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadRequests();
    }, [loadRequests])
  );

  useRealtimeRefresh(
    [{ table: 'funeral_service_requests', filter: `shopId=eq.${accountId}` }],
    () => loadRequests(true),
    Boolean(accountId) && !loading,
    handleInsert,
  );

  const newRequestCount = useMemo(() => requests.filter(isNewShopRequest).length, [requests]);

  const openDetails = useCallback(
    (item: FuneralServiceRequest) => {
      navigation.navigate("ServiceRequestDetails", { request: item });
    },
    [navigation]
  );

  return (
    <SafeAreaView style={styles.screen} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.headerCard}>
          <View style={styles.requestTextBlock}>
            <Text style={styles.headerTitle}>Incoming requests</Text>
            <Text style={styles.headerSubtitle}>Review incoming requests and respond so families know your next step.</Text>
          </View>
          <AnimatedCountBadge
            count={newRequestCount}
            label={`${newRequestCount} new service requests`}
            prefix="New"
            style={styles.pendingPill}
            textStyle={styles.pendingPillValue}
            prefixStyle={styles.pendingPillLabel}
          />
        </View>

        <TouchableOpacity style={styles.refreshButton} onPress={() => void loadRequests()}>
          <Ionicons name="refresh-outline" size={16} color="#22312d" />
          <Text style={styles.refreshButtonText}>Refresh Requests</Text>
        </TouchableOpacity>

        {loading ? (
          <View style={styles.loadingWrap}>
            <ContentSkeleton label="Loading incoming requests" style={{ alignSelf: "stretch" }}>
              {[0, 1].map(index => (
                <View key={index} style={styles.requestCard}>
                  <View style={styles.requestTopRow}>
                    <View style={styles.requestTextBlock}>
                      <SkeletonBlock style={{ width: "86%", height: 14, marginBottom: 6 }} />
                      <SkeletonBlock style={{ width: "65%" }} />
                    </View>
                    <SkeletonBlock style={{ width: "27%", height: 18, borderRadius: 12 }} />
                  </View>
                  <SkeletonBlock style={{ width: "66%", marginTop: 8 }} />
                  <SkeletonBlock style={{ width: "48%", marginTop: 6 }} />
                </View>
              ))}
            </ContentSkeleton>
          </View>
        ) : requests.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="mail-open-outline" size={28} color="#8b938c" />
            <Text style={styles.emptyTitle}>No service requests yet</Text>
            <Text style={styles.emptyText}>When a family sends a request, it will appear here for review.</Text>
          </View>
        ) : (
          requests.map((item) => {
            const statusMeta = getStatusMeta(item.status, item.paymentOption);
            const isNew = isNewShopRequest(item);
            const justArrived = isNew && arrivals?.ids.includes(item.id);
            const showDownpaymentBadge =
              String(item.paymentOption || "").toLowerCase() === "downpayment" &&
              Boolean(item.paymentVerifiedAt) &&
              !["paid_waiting_for_split", "payment_verified"].includes(String(item.status || "").toLowerCase());

            return (
              <RequestCard
                entering={justArrived ? incomingRequestEnter : contentFade}
                key={item.id}
                style={[styles.requestCard, justArrived && styles.incomingRequestCard]}
                activeOpacity={0.92}
                onPress={() => openDetails(item)}
              >
                <View style={styles.requestTopRow}>
                  <View style={styles.requestTextBlock}>
                    <Text style={styles.requestName}>{item.deceasedFullName}</Text>
                    <Text style={styles.requestProduct}>{item.productName}</Text>
                  </View>
                  <View style={{ alignItems: "flex-end", gap: 6 }}>
                    {isNew ? (
                      <View style={[styles.statusBadge, styles.newBadge]}>
                        <Text style={[styles.statusBadgeText, styles.newBadgeText]}>New</Text>
                      </View>
                    ) : null}
                    <View style={[styles.statusBadge, { backgroundColor: statusMeta.background }]}>
                      <Text style={[styles.statusBadgeText, { color: statusMeta.text }]}>{statusMeta.label}</Text>
                    </View>
                    {showDownpaymentBadge ? (
                      <View style={[styles.statusBadge, { backgroundColor: "#e7f5ec" }]}>
                        <Text style={[styles.statusBadgeText, { color: "#166534" }]}>Downpayment Confirmed</Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                <Text style={styles.requestMeta}>Coordinator: {item.familyCoordinatorName}</Text>
                <Text style={styles.requestMeta}>Contact: {item.contactNumber}</Text>
                {item.packageItems?.length ? (
                  <Text style={styles.requestMeta}>Packages: {item.packageItems.join(", ")}</Text>
                ) : null}
                {item.churchName ? <Text style={styles.requestMeta}>Church / Chapel: {item.churchName}</Text> : null}
                {item.cemeteryName ? <Text style={styles.requestMeta}>Cemetery: {item.cemeteryName}</Text> : null}
                {item.wakeStartDate && item.wakeEndDate ? (
                  <Text style={styles.requestMeta}>
                    Wake: {formatServiceDate(item.wakeStartDate)} to {formatServiceDate(item.wakeEndDate)}
                  </Text>
                ) : null}
                {item.wakeEndDate && item.burialTime ? (
                  <Text style={styles.requestMeta}>Burial: {formatServiceDate(item.wakeEndDate)} at {formatServiceTime(item.burialTime)}</Text>
                ) : null}
                <Text style={styles.requestMeta}>Sent: {formatTimestamp(item.createdAt)}</Text>

                <View style={styles.viewDetailsRow}>
                  <Text style={styles.viewDetailsText}>View Details</Text>
                  <Ionicons name="chevron-forward" size={16} color="#8b7255" />
                </View>
              </RequestCard>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#eef1ec",
  },
  content: {
    padding: 18,
    paddingBottom: 32,
    gap: 14,
  },
  headerCard: {
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#d9d6cd",
    backgroundColor: "#f8f6f2",
    padding: 18,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  headerTitle: {
    color: "#22312d",
    fontSize: 24,
    fontWeight: "900",
    marginTop: 4,
  },
  headerSubtitle: {
    color: "#62706b",
    fontSize: 13,
    lineHeight: 20,
    marginTop: 8,
    maxWidth: 240,
  },
  pendingPill: {
    minWidth: 82,
    borderRadius: 20,
    backgroundColor: "#22312d",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  incomingRequestCard: { backgroundColor: "#f0faf4", borderColor: "#79a592" },
  pendingPillLabel: {
    color: "#d2d7d1",
    fontSize: 11,
    fontWeight: "700",
  },
  pendingPillValue: {
    color: "#ffffff",
    fontSize: 26,
    fontWeight: "900",
  },
  refreshButton: {
    minHeight: 42,
    borderRadius: 14,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#d9d6cd",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  refreshButtonText: {
    color: "#22312d",
    fontSize: 13,
    fontWeight: "900",
  },
  loadingWrap: {
    alignItems: "center",
    paddingVertical: 12,
  },
  loadingText: {
    color: "#62706b",
    fontSize: 13,
    marginTop: 10,
  },
  emptyCard: {
    borderRadius: 24,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#d9d6cd",
    alignItems: "center",
    paddingHorizontal: 22,
    paddingVertical: 30,
  },
  emptyTitle: {
    color: "#22312d",
    fontSize: 18,
    fontWeight: "900",
    marginTop: 12,
  },
  emptyText: {
    color: "#62706b",
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 6,
  },
  requestCard: {
    borderRadius: 20,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#d9d6cd",
    padding: 16,
  },
  requestTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
  },
  requestTextBlock: {
    flex: 1,
  },
  requestName: {
    color: "#22312d",
    fontSize: 17,
    fontWeight: "900",
  },
  requestProduct: {
    color: "#8b7255",
    fontSize: 13,
    fontWeight: "800",
    marginTop: 4,
  },
  requestMeta: {
    color: "#62706b",
    fontSize: 13,
    marginTop: 8,
  },
  statusBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: "900",
  },
  newBadge: {
    backgroundColor: '#2e5d4e',
  },
  newBadgeText: {
    color: '#fff',
  },
  viewDetailsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#eef1ec",
  },
  viewDetailsText: {
    color: "#8b7255",
    fontSize: 13,
    fontWeight: "900",
  },
});
