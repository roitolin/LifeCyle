import "react-native-url-polyfill/auto";
import { createClient } from "@supabase/supabase-js";
import ReactNativeAsyncStorage from "@react-native-async-storage/async-storage";

const requireEnv = (name: string, value: string | undefined): string => {
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
};

const TRANSIENT_NETWORK_ERROR_PATTERN = /network|fetch failed|network request failed|socketexception|connection reset|econnreset|timed out|timeout/i;

const fetchWithRetry: typeof fetch = async (input, init) => {
  let lastError: unknown;
  const method = String(
    init?.method || (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET'),
  ).toUpperCase();
  const maxAttempts = method === 'GET' || method === 'HEAD' ? 2 : 1;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await fetch(input, init);
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error || '');
      if (!TRANSIENT_NETWORK_ERROR_PATTERN.test(message) || attempt === maxAttempts - 1) throw error;
      await new Promise((resolve) => setTimeout(resolve, 350));
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Network request failed.');
};

const supabaseUrl = requireEnv("EXPO_PUBLIC_SUPABASE_URL", process.env.EXPO_PUBLIC_SUPABASE_URL);
const supabaseKey = requireEnv("EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY", process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

export const supabase = createClient(
  supabaseUrl,
  supabaseKey,
  {
    auth: {
      storage: ReactNativeAsyncStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
    global: {
      fetch: fetchWithRetry,
    },
  },
);

export const savedAccountAuthClient = createClient(supabaseUrl, supabaseKey, {
  auth: {
    storageKey: 'lifecycle-mobile-saved-account',
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});
