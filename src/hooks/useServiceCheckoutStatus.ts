import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { addNetworkStateListener } from 'expo-network';
import { syncServiceXenditCheckout } from '@/services/serviceXendit';

const RETRY_DELAYS = [2000, 5000, 10000, 20000, 30000];
export type CheckoutStatus = 'idle' | 'checking' | 'pending' | 'active' | 'confirmed';

export function useServiceCheckoutStatus(
  requestId: string | undefined,
  enabled: boolean,
  refreshRequest: () => Promise<unknown>,
  checkoutAttempt: number,
) {
  const [status, setStatus] = useState<CheckoutStatus>('idle');
  const restartRef = useRef<(() => void) | null>(null);
  const checkAgain = useCallback(() => restartRef.current?.(), []);

  useFocusEffect(useCallback(() => {
    if (!requestId || !enabled) return;
    let stopped = false;
    let running = false;
    let settled = false;
    let attempts = 0;
    let offline = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const isForeground = () => AppState.currentState !== 'background' && AppState.currentState !== 'inactive';

    const check = async () => {
      if (stopped || settled || running || !isForeground() || offline) return;
      running = true;
      setStatus('checking');
      const result = await syncServiceXenditCheckout(requestId).catch(() => null);
      running = false;
      if (stopped) return;

      if (result?.paid || result?.status === 'expired') {
        settled = true;
        setStatus(result.paid ? 'confirmed' : 'idle');
        await refreshRequest().catch(() => null);
        return;
      }

      const delay = RETRY_DELAYS[attempts++];
      if (delay === undefined) {
        setStatus(result?.status?.toUpperCase() === 'ACTIVE' ? 'active' : 'pending');
      } else if (isForeground() && !offline) {
        timer = setTimeout(() => {
          timer = undefined;
          void check();
        }, delay);
      }
    };

    const restart = () => {
      if (running || settled) return;
      clearTimeout(timer);
      attempts = 0;
      void check();
    };
    restartRef.current = restart;
    const appState = AppState.addEventListener('change', state => {
      if (state === 'active') restart();
      else clearTimeout(timer);
    });
    const network = addNetworkStateListener(networkState => {
      const wasOffline = offline;
      offline = networkState.isConnected === false || networkState.isInternetReachable === false;
      if (offline && !settled) {
        clearTimeout(timer);
        setStatus('pending');
      } else if (wasOffline) {
        restart();
      }
    });
    restart();

    return () => {
      stopped = true;
      clearTimeout(timer);
      appState.remove();
      network.remove();
      restartRef.current = null;
    };
  }, [checkoutAttempt, enabled, refreshRequest, requestId]));

  return { status: enabled ? status : 'idle', checkAgain };
}
