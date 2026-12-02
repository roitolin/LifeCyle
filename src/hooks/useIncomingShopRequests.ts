import { useCallback, useEffect, useRef, useState } from 'react';

const NOTICE_DURATION = 6000;

type Arrivals = { shopId: string; ids: string[] };

export function useIncomingShopRequests(shopId?: string | null) {
  const seen = useRef<{ shopId: string; ids: Set<string> } | undefined>(undefined);
  const [incoming, setIncoming] = useState<Arrivals>();
  const arrivals = incoming?.shopId === shopId ? incoming : undefined;

  const handleInsert = useCallback((table: string, id: string) => {
    if (table !== 'funeral_service_requests' || !shopId) return;
    if (seen.current?.shopId !== shopId) seen.current = { shopId, ids: new Set() };
    const ids = seen.current.ids;
    if (ids.has(id)) return;
    ids.add(id);
    if (ids.size > 40) {
      const oldest = ids.values().next().value;
      if (oldest) ids.delete(oldest);
    }
    setIncoming(current => ({
      shopId,
      ids: [...(current?.shopId === shopId ? current.ids : []), id],
    }));
  }, [shopId]);

  const dismiss = useCallback(() => {
    setIncoming(undefined);
  }, []);

  useEffect(() => {
    if (!arrivals) return;
    const timer = setTimeout(() => {
      setIncoming(current => current === arrivals ? undefined : current);
    }, NOTICE_DURATION);
    return () => clearTimeout(timer);
  }, [arrivals]);

  return { arrivals, handleInsert, dismiss };
}
