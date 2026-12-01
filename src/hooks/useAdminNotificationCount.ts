import { useNotificationAttention } from "@/providers/NotificationAttentionProvider";

export function useAdminNotificationCount() {
  return useNotificationAttention().items.length;
}
