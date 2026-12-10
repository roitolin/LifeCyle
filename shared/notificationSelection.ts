export function selectedNotificationIdsByReadState(
  notifications: readonly { id: string; read: boolean }[],
  selectedIds: ReadonlySet<string>,
) {
  const read: string[] = [];
  const unread: string[] = [];

  for (const notification of notifications) {
    if (!selectedIds.has(notification.id)) continue;
    const ids = notification.read ? read : unread;
    ids.push(notification.id);
  }

  return { read, unread };
}
