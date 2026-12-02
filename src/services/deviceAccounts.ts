import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { supabase } from '@/services/supabaseClient';

export type RememberedAccount = {
  id: string;
  email: string;
  fullName: string;
  photoURL: string | null;
  gender?: string | null;
  lastUsedAt: string;
};

type AccountProfile = Record<string, unknown> | null | undefined;
type TokenKind = 'access' | 'refresh';

const REMEMBERED_ACCOUNTS_KEY = '@lifecycle/remembered-accounts';
const MAX_REMEMBERED_ACCOUNTS = 6;
const secureStoreOptions: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

let secureStoreAvailablePromise: Promise<boolean> | null = null;
let storageQueue = Promise.resolve();

function queueAccountWrite<T>(write: () => Promise<T>): Promise<T> {
  const result = storageQueue.then(write);
  storageQueue = result.then(() => undefined, () => undefined);
  return result;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function secureTokenKey(accountId: string, kind: TokenKind) {
  const safeAccountId = accountId.replace(/[^a-zA-Z0-9._-]/g, '_');
  return 'lifecycle.account.' + safeAccountId + '.' + kind;
}

async function isSecureStoreAvailable() {
  if (Platform.OS === 'web') return false;
  secureStoreAvailablePromise ??= SecureStore.isAvailableAsync().catch(() => false);
  return secureStoreAvailablePromise;
}

function normalizeAccount(value: unknown): RememberedAccount | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<RememberedAccount>;
  if (!isNonEmptyString(candidate.id) || !isNonEmptyString(candidate.email)) return null;

  return {
    id: candidate.id.trim(),
    email: candidate.email.trim(),
    fullName: isNonEmptyString(candidate.fullName)
      ? candidate.fullName.trim()
      : candidate.email.trim().split('@')[0],
    photoURL: isNonEmptyString(candidate.photoURL) ? candidate.photoURL.trim() : null,
    gender: isNonEmptyString(candidate.gender) ? candidate.gender.trim() : null,
    lastUsedAt: isNonEmptyString(candidate.lastUsedAt)
      ? candidate.lastUsedAt
      : new Date(0).toISOString(),
  };
}

async function writeRememberedAccounts(accounts: RememberedAccount[]) {
  await AsyncStorage.setItem(
    REMEMBERED_ACCOUNTS_KEY,
    JSON.stringify(accounts.slice(0, MAX_REMEMBERED_ACCOUNTS))
  );
}

export async function getRememberedAccounts(): Promise<RememberedAccount[]> {
  const stored = await AsyncStorage.getItem(REMEMBERED_ACCOUNTS_KEY);
  if (!stored) return [];

  try {
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeAccount)
      .filter((account): account is RememberedAccount => Boolean(account))
      .sort((left, right) => right.lastUsedAt.localeCompare(left.lastUsedAt));
  } catch {
    return [];
  }
}

async function saveAccountSession(
  session: Session,
  profile?: AccountProfile,
  existingOnly = false,
) {
  if (!(await isSecureStoreAvailable())) return;

  const accountId = session.user.id.trim();
  const email = String(session.user.email || '').trim();
  if (!accountId || !email || !session.refresh_token) return;
  const existing = await getRememberedAccounts();
  const existingAccount = existing.find((item) => item.id === accountId);
  if (existingOnly && !existingAccount) return;

  await SecureStore.setItemAsync(secureTokenKey(accountId, 'refresh'), session.refresh_token, secureStoreOptions);
  await SecureStore.deleteItemAsync(secureTokenKey(accountId, 'access'), secureStoreOptions).catch(() => undefined);

  const metadata = session.user.user_metadata || {};
  const fullName = String(
    profile?.fullName ||
      metadata.fullName ||
      metadata.name ||
      existingAccount?.fullName ||
      email.split('@')[0]
  ).trim();
  const photoURL = String(
    profile?.photoURL ||
      metadata.photoURL ||
      metadata.avatar_url ||
      existingAccount?.photoURL ||
      ''
  ).trim();
  const gender = String(
    profile?.gender ||
      metadata.gender ||
      existingAccount?.gender ||
      ''
  ).trim();
  const account: RememberedAccount = {
    id: accountId,
    email,
    fullName: fullName || email.split('@')[0],
    photoURL: photoURL || null,
    gender: gender || null,
    lastUsedAt: new Date().toISOString(),
  };

  await writeRememberedAccounts([
    account,
    ...existing.filter((item) => item.id !== accountId),
  ]);
}

export function rememberAccountSession(session: Session, profile?: AccountProfile) {
  return queueAccountWrite(() => saveAccountSession(session, profile));
}

export function updateRememberedAccountSession(session: Session) {
  return queueAccountWrite(() => saveAccountSession(session, undefined, true));
}

export async function rememberCurrentAccountSession(profile?: AccountProfile) {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!data.session) return;
  await rememberAccountSession(data.session, profile);
}

export async function getRememberedAccountRefreshToken(accountId: string): Promise<string | null> {
  await storageQueue;
  if (!(await isSecureStoreAvailable())) return null;
  return SecureStore.getItemAsync(secureTokenKey(accountId, 'refresh'), secureStoreOptions);
}

export function forgetRememberedAccount(accountId: string) {
  return queueAccountWrite(() => removeRememberedAccount(accountId));
}

async function removeRememberedAccount(accountId: string) {
  const normalizedAccountId = accountId.trim();
  if (!normalizedAccountId) return;

  if (await isSecureStoreAvailable()) {
    await Promise.allSettled([
      SecureStore.deleteItemAsync(
        secureTokenKey(normalizedAccountId, 'access'),
        secureStoreOptions
      ),
      SecureStore.deleteItemAsync(
        secureTokenKey(normalizedAccountId, 'refresh'),
        secureStoreOptions
      ),
    ]);
  }

  const existing = await getRememberedAccounts();
  await writeRememberedAccounts(
    existing.filter((account) => account.id !== normalizedAccountId)
  );
}
