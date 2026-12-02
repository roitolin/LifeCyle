import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useNotificationAttention } from "@/providers/NotificationAttentionProvider";
import { colors } from "@/theme";
import AnimatedCountBadge from "@/components/AnimatedCountBadge";
import { attentionLabel, attentionReasons, requestTarget, type AttentionNotification } from "@/utils/notificationAttention";

export const attentionColor = "#b42332";
export const attentionHighlight = { backgroundColor: "#fdf7f7" };

export function AttentionCount({ count = 0, style }: { count?: number; style?: StyleProp<ViewStyle> }) {
  return <AnimatedCountBadge count={count} label={`${count} unread`} style={[styles.count, style]} textStyle={styles.countText} />;
}

export function AttentionReason({ items }: { items: AttentionNotification[] }) {
  if (!items.length) return null;
  const reason = attentionReasons(items);
  return (
    <View style={styles.reason} accessible accessibilityLabel={`Unread: ${reason}`}>
      <View style={styles.dot} />
      <Text style={styles.reasonText}>{reason}</Text>
    </View>
  );
}

export function MarkAttentionRead({ items, detail, onMarked }: { items: AttentionNotification[]; detail?: string; onMarked?: () => void }) {
  const { markRead } = useNotificationAttention();
  const [busy, setBusy] = useState(false);
  if (!items.length) return null;
  const mark = async () => {
    setBusy(true);
    try {
      await markRead(items.map(item => item.id));
      onMarked?.();
    } catch {
      Alert.alert("Could not mark as read", "Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Mark as read: ${attentionReasons(items)}${detail ? `, ${detail}` : ""}`}
      accessibilityState={{ disabled: busy, busy }}
      disabled={busy}
      onPress={() => void mark()}
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}
    >
      <Text style={styles.actionText}>Mark as read</Text>
    </Pressable>
  );
}

export function AttentionUpdates({ items, onOpenOrder }: {
  items: AttentionNotification[];
  onOpenOrder?: (requestId: string) => void;
}) {
  if (!items.length) return null;
  return (
    <View style={styles.updates}>
      <View style={styles.heading}>
        <Text style={styles.title} accessibilityRole="header">Unread updates</Text>
        <AttentionCount count={items.length} />
      </View>
      {items.map((item, index) => {
        const requestId = requestTarget(item);
        const order = requestId && `Order #${requestId.slice(0, 8).toUpperCase()}`;
        const shop = typeof item.data?.shopName === "string" ? item.data.shopName.trim() : "";
        const details = [order, shop].filter(Boolean).join(" · ");
        return (
          <View key={item.id} style={[styles.updateRow, index > 0 && styles.divider]}>
            <View style={styles.reason}>
              <View style={styles.dot} />
              <View style={styles.updateCopy}>
                <Text style={styles.updateTitle}>{item.title?.trim() || attentionLabel(item)}</Text>
                {details ? <Text style={styles.updateMeta}>{details}</Text> : null}
              </View>
            </View>
            <View style={styles.actions}>
              {requestId && onOpenOrder ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`View ${order}`}
                  onPress={() => onOpenOrder(requestId)}
                  style={({ pressed }) => [styles.action, styles.viewAction, pressed && styles.pressed]}
                >
                  <Text style={styles.actionText}>View order</Text>
                </Pressable>
              ) : null}
              <MarkAttentionRead items={[item]} detail={details} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  count: { minWidth: 18, minHeight: 18, paddingHorizontal: 4, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: attentionColor },
  countText: { color: "#fff", fontSize: 10, fontWeight: "700", fontVariant: ["tabular-nums"] },
  reason: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 6, backgroundColor: attentionColor },
  reasonText: { flexShrink: 1, color: "#8d2934", fontSize: 12, lineHeight: 18, fontWeight: "600" },
  updates: { paddingHorizontal: 14, paddingTop: 12, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 10 },
  heading: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 },
  title: { color: colors.text, fontSize: 14, fontWeight: "700" },
  updateRow: { paddingVertical: 8, gap: 4 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  updateCopy: { flex: 1, gap: 2 },
  updateTitle: { color: colors.text, fontSize: 13, lineHeight: 18, fontWeight: "700" },
  updateMeta: { color: colors.textMuted, fontSize: 12 },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", gap: 6 },
  action: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center", borderRadius: 6, paddingHorizontal: 8 },
  viewAction: { borderWidth: 1, borderColor: colors.border },
  pressed: { backgroundColor: colors.surfaceMuted },
  actionText: { color: colors.primary, fontSize: 12, fontWeight: "700" },
});
