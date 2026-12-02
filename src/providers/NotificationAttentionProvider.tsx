import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from "react";
import { AppState } from "react-native";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/services/supabaseClient";
import { fetchUnreadNotificationTypesForUser, markNotificationsRead } from "@/utils/supabaseNotifications";
import { DEFAULT_NOTIFICATION_PREFERENCES, filterNotificationsByPreferences, getNotificationPreferences, subscribeNotificationPreferences, type NotificationPreferences } from "@/utils/notificationPreferences";
import {
  attentionArea, attentionRecordColumns, attentionRecordRef, attentionTarget, attentionTypes, latestAttentionEvents, needsAttention,
  type AttentionArea, type AttentionEvent, type AttentionNotification, type AttentionRecordState, type AttentionTable,
} from "@/utils/notificationAttention";

const EMPTY: AttentionNotification[] = [];
const PAGE_SIZE = 500;
const RECORD_BATCH_SIZE = 100;
const AttentionContext = createContext({
  items: EMPTY,
  unreadCount: 0,
  markRead: async (_ids: string[]) => {},
  refresh: async () => {},
});

export function useNotificationAttention() {
  return useContext(AttentionContext);
}

export function useAttentionArea(area: AttentionArea) {
  const { items, markRead } = useNotificationAttention();
  const admin = area !== "UserPayments" && area !== "MyServiceRequests";
  return useMemo(() => {
    const updates = items.filter(item => attentionArea(item, admin) === area);
    const byRecord = new Map<string, AttentionNotification[]>();
    for (const item of updates) {
      const id = attentionTarget(item, area);
      if (!id) continue;
      const existing = byRecord.get(id);
      if (existing) existing.push(item);
      else byRecord.set(id, [item]);
    }
    return {
      updates,
      forRecord: (id?: string | null) => (id && byRecord.get(id)) || EMPTY,
      outsideRecords: (ids: string[]) => {
        const known = new Set(ids);
        return updates.filter(item => !known.has(attentionTarget(item, area) ?? ""));
      },
      markRead,
    };
  }, [admin, area, items, markRead]);
}

export function NotificationAttentionProvider({ children }: PropsWithChildren) {
  const { user, role } = useAuth();
  const userId = user?.id;
  const admin = role === "admin" || role === "super_admin";
  const scope = userId ? `${userId}:${admin}` : undefined;
  const [snapshot, setSnapshot] = useState<{ userId: string; admin: boolean; items: AttentionNotification[] }>();
  const [unreadNotifications, setUnreadNotifications] = useState<{ userId: string; items: { type: string }[] }>();
  const [preferences, setPreferences] = useState<{ userId: string; settings: NotificationPreferences }>();
  const revision = useRef(0);
  const activeScope = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    let changed = false;
    const unsubscribe = subscribeNotificationPreferences(userId, settings => {
      changed = true;
      if (active) setPreferences({ userId, settings });
    });
    void getNotificationPreferences(userId).then(settings => {
      if (active && !changed) setPreferences({ userId, settings });
    });
    return () => { active = false; unsubscribe(); };
  }, [userId]);

  const refresh = useCallback(async () => {
    if (!userId || activeScope.current !== scope) return;
    const version = ++revision.current;
    void fetchUnreadNotificationTypesForUser(userId).then(items => {
      if (version === revision.current) setUnreadNotifications({ userId, items });
    }).catch(error => {
      if (__DEV__) console.warn("Unable to refresh the unread notification count:", error);
    });
    const types = attentionTypes(admin);
    const loadEvents = async (read: boolean, since?: string) => {
      const events: AttentionEvent[] = [];
      let afterId: string | undefined;
      while (version === revision.current) {
        let query = supabase.from("notifications").select("id,type,title,data,read,createdAt").eq("userId", userId)
          .eq("read", read).in("type", types).order("id").limit(PAGE_SIZE);
        if (afterId) query = query.gt("id", afterId);
        if (since) query = query.gte("createdAt", since);
        const { data, error } = await query;
        if (error || version !== revision.current) return null;
        events.push(...data);
        if (data.length < PAGE_SIZE) return events;
        afterId = data[data.length - 1].id;
      }
      return null;
    };
    const unread = await loadEvents(false);
    if (!unread || version !== revision.current) return;
    const candidates = latestAttentionEvents(unread, admin);
    const idsByTable = new Map<AttentionTable, Set<string>>();
    for (const item of candidates) {
      const area = attentionArea(item, admin);
      const ref = area && attentionRecordRef(item, area);
      if (!ref) continue;
      const ids = idsByTable.get(ref.table) ?? new Set<string>();
      ids.add(ref.id);
      idsByTable.set(ref.table, ids);
    }
    const recordsByTable = new Map<AttentionTable, Map<string, AttentionRecordState>>();
    await Promise.all(Array.from(idsByTable, async ([table, ids]) => {
      const records = new Map<string, AttentionRecordState>();
      recordsByTable.set(table, records);
      const targets = Array.from(ids);
      for (let start = 0; start < targets.length && version === revision.current; start += RECORD_BATCH_SIZE) {
        let query = supabase.from(table).select(attentionRecordColumns[table]).in("id", targets.slice(start, start + RECORD_BATCH_SIZE));
        if (!admin && table === "funeral_service_requests") query = query.eq("requesterId", userId);
        const { data, error } = await query;
        if (error) continue;
        for (const row of (data ?? []) as unknown as AttentionRecordState[]) records.set(row.id, row);
      }
    }));
    if (version !== revision.current) return;
    const active = candidates.filter(item => {
      const area = attentionArea(item, admin);
      const ref = area && attentionRecordRef(item, area);
      const record = ref ? recordsByTable.get(ref.table)?.get(ref.id) : undefined;
      return Boolean(area && needsAttention(item, area, record));
    });
    // A newer read event for the same step supersedes older unread copies.
    const oldest = active.reduce((time, item) => Math.min(time, Date.parse(item.createdAt ?? "") || 0), Infinity);
    const recentReads = active.length ? await loadEvents(true, oldest ? new Date(oldest).toISOString() : undefined) : [];
    if (version !== revision.current) return;
    const items = recentReads ? latestAttentionEvents([...active, ...recentReads], admin) : [];
    setSnapshot({ userId, admin, items });
  }, [admin, scope, userId]);

  useEffect(() => {
    if (!userId) return;
    activeScope.current = scope;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = undefined;
        void refresh();
      }, 160);
    };
    void refresh();
    const channel = supabase.channel(`mobile-attention-${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `userId=eq.${userId}` }, schedule)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "notifications", filter: `userId=eq.${userId}` }, schedule);
    if (admin) {
      for (const table of Object.keys(attentionRecordColumns)) {
        channel.on("postgres_changes", { event: "UPDATE", schema: "public", table }, schedule);
      }
    } else {
      channel.on("postgres_changes", { event: "UPDATE", schema: "public", table: "funeral_service_requests", filter: `requesterId=eq.${userId}` }, schedule);
    }
    channel.subscribe(status => { if (status === "SUBSCRIBED") schedule(); });
    const foreground = AppState.addEventListener("change", status => { if (status === "active") schedule(); });
    return () => {
      activeScope.current = undefined;
      revision.current += 1;
      clearTimeout(timer);
      foreground.remove();
      void supabase.removeChannel(channel);
    };
  }, [admin, refresh, scope, userId]);

  const markRead = useCallback(async (ids: string[]) => {
    if (!userId || activeScope.current !== scope || !ids.length) return;
    await markNotificationsRead(ids, userId);
    if (activeScope.current !== scope) return;
    revision.current += 1;
    const read = new Set(ids);
    setSnapshot(current => current?.userId === userId
      ? { ...current, items: current.items.filter(item => !read.has(item.id)) }
      : current);
    await refresh();
  }, [refresh, scope, userId]);
  const settings = preferences?.userId === userId && preferences ? preferences.settings : DEFAULT_NOTIFICATION_PREFERENCES;
  const items = useMemo(() => {
    if (!userId || snapshot?.userId !== userId || snapshot.admin !== admin) return EMPTY;
    if (admin) return snapshot.items;
    return filterNotificationsByPreferences(snapshot.items, settings);
  }, [admin, settings, snapshot, userId]);
  const unreadCount = useMemo(() =>
    userId && unreadNotifications?.userId === userId
      ? filterNotificationsByPreferences(unreadNotifications.items, settings).length
      : 0,
  [settings, unreadNotifications, userId]);
  const value = useMemo(() => ({ items, unreadCount, markRead, refresh }), [items, unreadCount, markRead, refresh]);
  return <AttentionContext.Provider value={value}>{children}</AttentionContext.Provider>;
}
