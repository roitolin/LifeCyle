import type { AppNotification } from "@/utils/supabaseNotifications";

export type AttentionNotification = Pick<AppNotification, "id" | "type" | "title" | "data">;
export type AttentionEvent = AttentionNotification & Pick<AppNotification, "read" | "createdAt">;
export type AttentionArea = "Funeral" | "Orders" | "Payments" | "PayoutAccounts" | "Users" | "Moderation" | "Feedback" | "MyServiceRequests" | "UserPayments";

const CUSTOMER_ATTENTION = {
  funeral_payment_ready: "UserPayments",
  funeral_payment_updated: "UserPayments",
  funeral_payment_rejected: "UserPayments",
  request_accepted: "UserPayments",
  funeral_request_completed: "MyServiceRequests",
} as const;

const ADMIN_ATTENTION = {
  shop_pending: "Funeral",
  shop_application_submitted: "Funeral",
  withdrawal_account_submitted: "PayoutAccounts",
  abuse_report: "Moderation",
  feedback_new: "Feedback",
  request_pending: "Orders",
  service_request_created: "Orders",
  funeral_request_pending: "Orders",
  funeral_payment_submitted: "Orders",
  shop_payment_submitted: "Payments",
  admin_payout_failed: "Payments",
} as const;

export function attentionTypes(admin: boolean) {
  return Object.keys(admin ? ADMIN_ATTENTION : CUSTOMER_ATTENTION);
}

export function paymentSection(item: AttentionNotification) {
  const type = item.type.toLowerCase();
  if (type === "shop_payment_account_registered" || /payment_(settings|setup)/.test(type)) return "setup";
  if (type.startsWith("shop_payment_") || type === "admin_shop_payment_received") return "submissions";
  if (/^admin_(payment|payout|commission)/.test(type) && !type.includes("payout_account")) return "commissions";
  return null;
}

export function attentionArea(item: AttentionNotification, admin: boolean): AttentionArea | null {
  const type = item.type.toLowerCase();
  const areas: Partial<Record<string, AttentionArea>> = admin ? ADMIN_ATTENTION : CUSTOMER_ATTENTION;
  return Object.prototype.hasOwnProperty.call(areas, type) ? areas[type] ?? null : null;
}

function target(item: AttentionNotification, keys: string[]) {
  return keys.map(key => item.data?.[key]).find((value): value is string => typeof value === "string" && Boolean(value));
}

export const requestTarget = (item: AttentionNotification) => target(item, ["requestId", "serviceRequestId"]);

export function attentionTarget(item: AttentionNotification, area: AttentionArea) {
  switch (area) {
    case "Funeral": return target(item, ["shopId"]);
    case "PayoutAccounts": return target(item, ["payoutAccountId"]);
    case "Moderation": return target(item, ["reportId"]);
    case "Feedback": return target(item, ["feedbackId"]);
    case "Users": return target(item, ["userId"]);
    case "Payments": return paymentSection(item) === "submissions" ? target(item, ["paymentId", "shopPaymentId"]) : undefined;
    default: return requestTarget(item);
  }
}

export type PaymentState = {
  status?: string | null;
  cashBookingStatus?: string | null;
  paymentVerifiedAt?: string | null;
  providerPaymentCompletedAt?: string | null;
};

export function isInitialPaymentDue(payment: PaymentState) {
  return (payment.status === "awaiting_payment" || payment.status === "accepted_by_shop")
    && payment.cashBookingStatus !== "reserved" && !isPaymentSettled(payment);
}

export function isPaymentSettled(payment: PaymentState) {
  return Boolean(payment.paymentVerifiedAt || payment.providerPaymentCompletedAt) || payment.cashBookingStatus === "collected"
    || payment.status === "payment_verified" || payment.status === "paid_waiting_for_split"
    || payment.status === "awaiting_customer_confirmation" || payment.status === "completed";
}

export const attentionRecordColumns = {
  funeral_service_requests: "id,status,cashBookingStatus,paymentVerifiedAt,providerPaymentCompletedAt,payoutStatus",
  funeral_shops: "id,status",
  funeral_shop_payout_accounts: "id,verifiedByAdmin",
  abuse_reports: "id,status",
  shop_payments: "id,status,paymentProvider",
} as const;

export type AttentionTable = keyof typeof attentionRecordColumns;
export type AttentionRecordState = PaymentState & {
  id: string;
  payoutStatus?: string | null;
  paymentProvider?: string | null;
  verifiedByAdmin?: boolean | null;
};

export function attentionRecordRef(item: AttentionNotification, area: AttentionArea): { table: AttentionTable; id: string } | null {
  if (area === "Payments" && paymentSection(item) === "commissions") {
    const id = requestTarget(item);
    return id ? { table: "funeral_service_requests", id } : null;
  }
  const id = attentionTarget(item, area);
  if (!id) return null;
  switch (area) {
    case "Funeral": return { table: "funeral_shops", id };
    case "PayoutAccounts": return { table: "funeral_shop_payout_accounts", id };
    case "Moderation": return { table: "abuse_reports", id };
    case "Payments": return { table: "shop_payments", id };
    case "MyServiceRequests":
    case "UserPayments":
    case "Orders": return { table: "funeral_service_requests", id };
    default: return null;
  }
}

export function latestAttentionEvents(events: AttentionEvent[], admin: boolean) {
  const latest = new Map<string, AttentionEvent>();
  for (const event of events) {
    const area = attentionArea(event, admin);
    if (!area) continue;
    const ref = attentionRecordRef(event, area);
    if (!ref && area !== "Feedback") continue;
    // Acceptance and payment corrections are updates to the same customer step.
    const step = area === "Orders" && event.type === "funeral_payment_submitted" ? "PaymentReview" : area;
    const key = ref ? `${step}:${ref.table}:${ref.id}` : `${area}:${attentionTarget(event, area) ?? event.id}`;
    const previous = latest.get(key);
    const time = Date.parse(event.createdAt ?? "") || 0;
    const previousTime = Date.parse(previous?.createdAt ?? "") || 0;
    if (!previous || time > previousTime || (time === previousTime && event.read && !previous.read)) latest.set(key, event);
  }
  return Array.from(latest.values()).filter(event => !event.read);
}

export function needsAttention(item: AttentionNotification, area: AttentionArea, record?: AttentionRecordState) {
  if (area === "Feedback") return true;
  if (!record) return false;
  switch (area) {
    case "UserPayments": return isInitialPaymentDue(record);
    case "MyServiceRequests": return record.status === "awaiting_customer_confirmation";
    case "Orders": return item.type === "funeral_payment_submitted"
      ? record.status === "payment_submitted" : record.status === "pending_shop_acceptance";
    case "Payments": return paymentSection(item) === "commissions"
      ? record.payoutStatus === "failed" : record.status === "pending" && record.paymentProvider === "manual";
    case "Funeral": return record.status === "pending";
    case "PayoutAccounts": return record.verifiedByAdmin !== true;
    case "Moderation": return (record.status ?? "open") === "open";
    default: return false;
  }
}

export function attentionLabel(item: AttentionNotification) {
  switch (item.type.toLowerCase()) {
    case "admin_payment_received": return "Payment received";
    case "admin_payout_completed": return "Payout sent";
    case "admin_payout_failed": return "Payout failed";
    case "admin_shop_payment_received": return "Registration payment received";
    case "shop_payment_submitted":
    case "funeral_payment_submitted": return "Payment submitted";
    case "shop_payment_account_registered": return "Payment account registered";
    case "shop_pending":
    case "shop_application_submitted": return "Application submitted";
    case "withdrawal_account_submitted": return "Bank account submitted";
    case "abuse_report": return "New report";
    case "feedback_new": return "New feedback";
    case "rating_update": return "Rating updated";
    case "signup": return "New account";
    case "request_pending":
    case "service_request_created":
    case "funeral_request_pending": return "Request submitted";
    case "funeral_request_updated": return "Request updated";
    case "funeral_request_completed": return "Confirm completion";
    case "request_accepted":
    case "funeral_payment_ready": return "Payment requested";
    case "funeral_payment_updated": return "Payment updated";
    case "funeral_payment_verified": return "Payment confirmed";
    case "funeral_payment_rejected": return "Payment rejected";
    default: return item.title?.trim() || "Unread update";
  }
}

export function attentionReasons(items: AttentionNotification[]) {
  const counts = new Map<string, number>();
  for (const item of items) {
    const label = attentionLabel(item);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return Array.from(counts, ([label, count]) => count > 1 ? `${label} (${count})` : label).join(" · ");
}

export function unreadLabel(label: string, count?: number) {
  return count ? `${label}, ${count} unread update${count === 1 ? "" : "s"}` : label;
}
