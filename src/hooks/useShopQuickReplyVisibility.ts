import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

type Preference = { key: string; hidden: boolean };

export function useShopQuickReplyVisibility(accountId?: string | null, shopId?: string | null) {
  const key = accountId && shopId ? `lifecycle:quick-replies:hidden:v1:${accountId}:${shopId}` : null;
  const [preference, setPreference] = useState<Preference | null>(null);

  useEffect(() => {
    if (!key) return;
    let active = true;
    void AsyncStorage.getItem(key).catch(() => null).then(value => {
      if (active) setPreference({ key, hidden: value === '1' });
    });
    return () => { active = false; };
  }, [key]);

  const setHidden = useCallback((hidden: boolean) => {
    if (!key) return;
    setPreference({ key, hidden });
    const write = hidden ? AsyncStorage.setItem(key, '1') : AsyncStorage.removeItem(key);
    void write.catch((error: unknown) => console.warn('Unable to save quick reply visibility:', error));
  }, [key]);

  return {
    ready: !key || preference?.key === key,
    hidden: preference?.key === key && preference.hidden,
    setHidden,
  };
}
