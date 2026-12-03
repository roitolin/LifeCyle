import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Linking } from "react-native";
import type { Session, User } from "@supabase/supabase-js";
import { savedAccountAuthClient, supabase } from "../services/supabaseClient";
import { ensureOwnUserProfile, type UserProfile } from "../services/userProfile";
import { recordAdminLoginActivity } from "../utils/adminLoginActivity";
import { unregisterCurrentDevicePushToken } from '@/services/pushNotifications';
import { isMobileAdminRestricted } from '@/utils/mobileAdminAccess';
import {
  forgetRememberedAccount,
  getRememberedAccountRefreshToken,
  updateRememberedAccountSession,
} from '@/services/deviceAccounts';

import { recordAccountLoginActivity } from '../utils/accountLoginActivity';
import { recordAccountActivity } from '../utils/accountActivity';
import {
  markCurrentAccountSessionSignedOut,
  registerCurrentAccountSession,
  verifyCurrentAccountSession,
} from '../utils/accountSessions';

type Role = "super_admin" | "admin" | "user" | null;
type BanNotice = { reason: string; banEndsLabel: string } | null;
const TERMS_ACCEPTANCE_VERSION = '2026-04-02';

function termsAcceptanceStorageKey(userId: string) {
  return '@lifecycle/terms-accepted:' + TERMS_ACCEPTANCE_VERSION + ':' + userId;
}

type AppUser = User & {
  uid: string;
  displayName: string | null;
  emailVerified: boolean;
};

interface AuthContextType {
  user: AppUser | null;
  role: Role;
  termsAccepted: boolean;
  banNotice: BanNotice;
  adminDeviceNotice: boolean;
  loading: boolean;
  acceptTerms: () => Promise<void>;
  completeSignIn: (session: Session) => Promise<UserProfile | null>;
  clearBanNotice: () => void;
  clearAdminDeviceNotice: () => void;
  logout: () => Promise<void>;
  switchAccount: (accountId: string) => Promise<void>;
  logoutEverywhere: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  role: null,
  termsAccepted: false,
  banNotice: null,
  adminDeviceNotice: false,
  loading: true,
  acceptTerms: async () => {},
  completeSignIn: async () => null,
  clearBanNotice: () => {},
  clearAdminDeviceNotice: () => {},
  logout: async () => {},
  switchAccount: async () => {},
  logoutEverywhere: async () => {},
});

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<AppUser | null>(null);
  const [role, setRole] = useState<Role>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [banNotice, setBanNotice] = useState<BanNotice>(null);
  const [adminDeviceNotice, setAdminDeviceNotice] = useState(false);
  const [loading, setLoading] = useState(true);
  const acceptedTermsUserIdRef = useRef<string | null>(null);
  const syncedProfileUserIdRef = useRef<string | null>(null);
  const sessionCheck = useRef<{ token: string; result: Promise<UserProfile | null> } | null>(null);

  const toDate = (value: unknown): Date | null => {
    if (!value) return null;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
    if (typeof value === "object" && value !== null && "toDate" in value) {
      const converted = (value as { toDate?: () => Date }).toDate?.();
      return converted && !Number.isNaN(converted.getTime()) ? converted : null;
    }
    const parsed = new Date(String(value));
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  };

  const clearBanNotice = () => setBanNotice(null);
  const clearAdminDeviceNotice = useCallback(() => setAdminDeviceNotice(false), []);

  const toAppUser = (supabaseUser: User): AppUser =>
    Object.assign(supabaseUser, {
      uid: supabaseUser.id,
      displayName:
        typeof supabaseUser.user_metadata?.fullName === "string"
          ? supabaseUser.user_metadata.fullName
          : typeof supabaseUser.user_metadata?.name === "string"
            ? supabaseUser.user_metadata.name
            : null,
      emailVerified: Boolean(supabaseUser.email_confirmed_at),
    });

  const handleSupabaseAuthUrl = useCallback(async (url: string | null | undefined) => {
    if (!url) return;

    try {
      const parsedUrl = new URL(url);
      // Recovery links are processed by ResetPasswordScreen, which needs the
      // original token hash/code to verify the recovery request before updateUser.
      if (parsedUrl.protocol === "lifecycle:" && parsedUrl.hostname === "reset-password") return;

      const params = new URLSearchParams(parsedUrl.search);

      if (parsedUrl.hash) {
        const hashParams = new URLSearchParams(parsedUrl.hash.replace(/^#/, ""));
        hashParams.forEach((value, key) => params.set(key, value));
      }

      const code = params.get("code");
      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) {
          console.warn("Supabase verification link could not be exchanged:", error.message);
        }
        return;
      }

      const accessToken = params.get("access_token");
      const refreshToken = params.get("refresh_token");
      if (accessToken && refreshToken) {
        const { error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (error) {
          console.warn("Supabase verification session could not be restored:", error.message);
        }
      }
    } catch (error) {
      console.warn("Supabase auth link could not be parsed:", error);
    }
  }, []);

  const handleUserProfile = useCallback(async (supabaseUser: User, data: UserProfile, isCurrent: () => boolean) => {
    const disabled = Boolean(data?.disabled);
    const bannedUntil = toDate(data?.bannedUntil);
    const hasValidBanEnd = bannedUntil !== null;

    if (disabled && hasValidBanEnd && bannedUntil.getTime() <= Date.now()) {
      try {
        await supabase
          .from("users")
          .update({
          disabled: false,
          banReason: null,
          bannedBy: null,
          bannedAt: null,
          bannedUntil: null,
          })
          .eq("id", supabaseUser.id);
      } catch {
        // Best effort only; do not block access refresh if this cleanup fails.
      }
    }

    if (!isCurrent()) return false;

    if (disabled && (!hasValidBanEnd || bannedUntil.getTime() > Date.now())) {
      setBanNotice({
        reason: String(data?.banReason || "").trim() || "No reason provided by admin.",
        banEndsLabel: hasValidBanEnd ? bannedUntil.toLocaleString(undefined, { hour12: true }) : "No end date (permanent)",
      });
      setRole(null);
      acceptedTermsUserIdRef.current = null;
      setTermsAccepted(false);
      try {
        await supabase.auth.signOut();
      } catch {
        // Ignore auth race errors on forced sign-out.
      }
      return false;
    }

    const hasTermsAcceptedField = Object.prototype.hasOwnProperty.call(data, "termsAccepted");
    const acceptedInCurrentSession = acceptedTermsUserIdRef.current === supabaseUser.id;
    const acceptedInProfile = hasTermsAcceptedField ? Boolean(data.termsAccepted) : true;
    let acceptedOnDevice = false;
    try {
      acceptedOnDevice = Boolean(
        await AsyncStorage.getItem(termsAcceptanceStorageKey(supabaseUser.id))
      );
      if (acceptedInProfile && !acceptedOnDevice) {
        await AsyncStorage.setItem(
          termsAcceptanceStorageKey(supabaseUser.id),
          String(data.termsAcceptedAt || new Date().toISOString())
        );
        acceptedOnDevice = true;
      }
    } catch (error) {
      console.warn('Local terms acceptance could not be read:', error);
    }
    if (!isCurrent()) return false;
    setRole((data.role ?? null) as Role);
    setTermsAccepted(
      acceptedInCurrentSession || acceptedInProfile || acceptedOnDevice
    );
    return true;
  }, []);

  const acceptTerms = async () => {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;

    const supabaseUser = sessionData.session?.user;
    if (!supabaseUser) throw new Error("Your login session has expired. Please sign in again.");

    const acceptedAt = new Date().toISOString();
    const { data, error } = await supabase
      .from("users")
      .update({
        termsAccepted: true,
        termsAcceptedAt: acceptedAt,
        updatedAt: acceptedAt,
      })
      .eq("id", supabaseUser.id)
      .select("termsAccepted, termsAcceptedAt")
      .single();

    if (error) throw error;
    if (data?.termsAccepted !== true) {
      throw new Error("Your acceptance could not be confirmed. Please try again.");
    }

    // Keep a confirmed acceptance sticky for this signed-in account. This
    // prevents an older profile request started during login from restoring
    // the pre-acceptance value after this update finishes.
    acceptedTermsUserIdRef.current = supabaseUser.id;
    try {
      await AsyncStorage.setItem(
        termsAcceptanceStorageKey(supabaseUser.id),
        acceptedAt
      );
    } catch (storageError) {
      console.warn('Terms acceptance could not be cached on this device:', storageError);
    }
    setTermsAccepted(true);
  };

  const clearSession = useCallback(() => {
    sessionCheck.current = null;
    syncedProfileUserIdRef.current = null;
    acceptedTermsUserIdRef.current = null;
    setUser(null);
    setRole(null);
    setTermsAccepted(false);
    setLoading(false);
  }, []);

  const completeSignIn = useCallback((session: Session, recheck = false) => {
    if (!recheck && sessionCheck.current?.token === session.access_token) return sessionCheck.current.result;

    const check = { token: session.access_token, result: Promise.resolve<UserProfile | null>(null) };
    sessionCheck.current = check;
    const isCurrent = () => sessionCheck.current === check;
    const supabaseUser = session.user;
    setLoading(true);

    check.result = (async () => {
      try {
        const profile = await ensureOwnUserProfile(supabaseUser);
        if (!isCurrent()) return null;

        if (isMobileAdminRestricted(profile.role)) {
          setAdminDeviceNotice(true);
          setBanNotice(null);
          setUser(null);
          setRole(null);
          setTermsAccepted(false);
          syncedProfileUserIdRef.current = null;
          acceptedTermsUserIdRef.current = null;
          await Promise.allSettled([
            forgetRememberedAccount(supabaseUser.id),
            unregisterCurrentDevicePushToken(),
          ]);
          if (isCurrent()) {
            const { error } = await supabase.auth.signOut({ scope: 'local' }).catch(error => ({ error }));
            if (error) {
              console.warn("Blocked mobile session could not be signed out:", error?.message ?? "Unknown error");
            }
          }
          return null;
        }

        if (!(await handleUserProfile(supabaseUser, profile, isCurrent)) || !isCurrent()) return null;
        syncedProfileUserIdRef.current = supabaseUser.id;
        setUser(toAppUser(supabaseUser));
        void registerCurrentAccountSession(session).catch((error: { message?: string }) => {
          console.warn("Account session could not be registered:", error.message ?? "Unknown error");
        });
        return profile;
      } catch (error) {
        if (!isCurrent()) return null;
        clearSession();
        throw error;
      } finally {
        if (isCurrent()) setLoading(false);
      }
    })();

    return check.result;
  }, [clearSession, handleUserProfile]);

  useEffect(() => {
    let pendingCheck: ReturnType<typeof setTimeout> | undefined;
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      clearTimeout(pendingCheck);
      if (!session) {
        clearSession();
        return;
      }
      if (event === 'TOKEN_REFRESHED') {
        void updateRememberedAccountSession(session).catch(() => undefined);
      }
      if (syncedProfileUserIdRef.current === session.user.id &&
          (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED')) {
        setUser(toAppUser(session.user));
        return;
      }
      pendingCheck = setTimeout(() => {
        void completeSignIn(session, event === 'USER_UPDATED').catch(error => {
          console.warn("User profile could not be loaded:", error?.message ?? "Unknown error");
        });
      }, 0);
    });
    return () => {
      clearTimeout(pendingCheck);
      listener.subscription.unsubscribe();
    };
  }, [clearSession, completeSignIn]);

  useEffect(() => {
    void Linking.getInitialURL().then(handleSupabaseAuthUrl);
    const subscription = Linking.addEventListener("url", ({ url }) => {
      void handleSupabaseAuthUrl(url);
    });
    return () => subscription.remove();
  }, [handleSupabaseAuthUrl]);

  useEffect(() => {
    if (!user?.id) return undefined;

    let active = true;
    let checking = false;

    const verifySession = async () => {
      if (!active || checking) return;
      checking = true;
      try {
        const health = await verifyCurrentAccountSession();
        if (active && health === 'revoked') {
          await supabase.auth.signOut({ scope: 'local' });
        }
      } finally {
        checking = false;
      }
    };

    const interval = setInterval(() => {
      void verifySession();
    }, 120_000);
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void verifySession();
    });

    return () => {
      active = false;
      clearInterval(interval);
      appStateSubscription.remove();
    };
  }, [user?.id]);

  useEffect(() => {
    const updateAuthRefresh = (state: string | null | undefined) => {
      if (state === 'active') {
        supabase.auth.startAutoRefresh();
      } else {
        supabase.auth.stopAutoRefresh();
      }
    };

    updateAuthRefresh(AppState.currentState);
    const subscription = AppState.addEventListener('change', updateAuthRefresh);
    return () => subscription.remove();
  }, []);

  const logout = async () => {
    const accountId = user?.id || null;
    const cleanupTasks: Promise<unknown>[] = [
      unregisterCurrentDevicePushToken(),
      markCurrentAccountSessionSignedOut('signed_out'),
      recordAccountLoginActivity('logout'),
    ];
    if (role === "admin" || role === "super_admin") {
      cleanupTasks.push(recordAdminLoginActivity("logout", role));
    }
    await Promise.allSettled(cleanupTasks);
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) throw error;
    if (accountId) {
      await forgetRememberedAccount(accountId).catch(() => undefined);
    }
  };

  const switchAccount = async (accountId: string) => {
    const targetAccountId = accountId.trim();
    if (!targetAccountId || targetAccountId === user?.id) return;

    const refreshToken = await getRememberedAccountRefreshToken(targetAccountId);
    if (!refreshToken) {
      await forgetRememberedAccount(targetAccountId);
      throw new Error('This saved account needs to sign in again.');
    }

    const { data: currentData, error: currentError } = await supabase.auth.getSession();
    if (currentError) throw currentError;
    const currentSession = currentData.session;
    if (currentSession?.user.id === targetAccountId) return;
    if (currentSession) await updateRememberedAccountSession(currentSession);

    const { data: refreshed, error: refreshError } = await savedAccountAuthClient.auth.refreshSession({
      refresh_token: refreshToken,
    });
    const nextSession = refreshed.session;
    if (refreshError && (!refreshError.status || refreshError.status === 429 || refreshError.status >= 500)) {
      throw new Error('Could not reach the saved account. Check your connection and try again.');
    }
    if (refreshError || nextSession?.user.id !== targetAccountId) {
      await forgetRememberedAccount(targetAccountId);
      throw new Error('This saved session has ended. Sign in once to remember this account again.');
    }
    await updateRememberedAccountSession(nextSession);

    const restoreCurrentAccount = async () => {
      if (!currentSession) return;
      const { data, error } = await supabase.auth.setSession({
        access_token: currentSession.access_token,
        refresh_token: currentSession.refresh_token,
      });
      if (error) throw error;
      if (data.session) await completeSignIn(data.session);
    };

    try {
      const { data, error } = await supabase.auth.setSession({
        access_token: nextSession.access_token,
        refresh_token: nextSession.refresh_token,
      });
      if (error) throw error;
      if (data.session?.user.id !== targetAccountId) {
        throw new Error('The saved session did not match the selected account.');
      }
      if (!(await completeSignIn(data.session))) {
        await restoreCurrentAccount();
        return;
      }
      await recordAccountLoginActivity('login_success');
    } catch (error) {
      await restoreCurrentAccount();
      throw error;
    }
  };

  const logoutEverywhere = async () => {
    const accountId = user?.id || null;
    await unregisterCurrentDevicePushToken();
    await recordAccountActivity('all_sessions_signed_out');
    await markCurrentAccountSessionSignedOut('all_sessions_signed_out');
    await recordAccountLoginActivity('logout');
    if (role === "admin" || role === "super_admin") {
      await recordAdminLoginActivity("logout", role);
    }
    const { error } = await supabase.auth.signOut({ scope: 'global' });
    if (error) throw error;
    if (accountId) await forgetRememberedAccount(accountId);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        termsAccepted,
        banNotice,
        adminDeviceNotice,
        loading,
        acceptTerms,
        completeSignIn,
        clearBanNotice,
        clearAdminDeviceNotice,
        logout,
        switchAccount,
        logoutEverywhere,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
