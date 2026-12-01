import { useNotificationAttention } from "@/providers/NotificationAttentionProvider";

export function useUnreadCount() {
  return useNotificationAttention().items.length;
}
