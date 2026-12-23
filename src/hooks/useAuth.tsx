import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { resolveAuthStatus, deriveOnboardedFromProfile, type AuthStatus } from "@/lib/authStatus";
import { resolveCurrentSession } from "@/services/authSession";
import type { Session, StreakResult } from "@/services/backendTypes";
import { backend, fetchProfile } from "@/services/database";
import {
  adoptPendingOnboardingPrefs,
  PENDING_ONBOARDING_ID,
  readLocalPrefs,
  writeLocalPrefs,
} from "@/services/localPrefs";
import { DEMO_EMAIL } from "@/services/mockBackend";
import type { UserProfile } from "@/types/database";
import { t } from "@/i18n";

type AuthContextValue = {
  status: AuthStatus;
  session: Session | null;
  profile: UserProfile | null;
  error: string | null;
  isMock: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  signInWithApple: (
    identityToken: string,
    rawNonce: string,
    fullName?: string | null,
  ) => Promise<void>;
  /** One-tap entry into the seeded demo account. */
  signInAsDemo: () => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  /** Re-reads the profile, e.g. after onboarding or a streak check-in. */
  refreshProfile: () => Promise<UserProfile | null>;
  /** Instant streak paint after a check-in; `refreshProfile` still follows. */
  applyStreak: (result: StreakResult) => void;
  /** Persist the welcome-flow completion so the next cold start skips it. */
  markOnboarded: (userId?: string) => Promise<void>;
  /** Attach a session recovered from getUser() when React state is still empty. */
  adoptSession: (next: Session) => Promise<UserProfile | null>;
  /** Profile testing helper — shows the welcome flow without wiping data. */
  replayOnboarding: () => Promise<void>;
  /** Retry a failed profile fetch so a valid session is never stuck on splash. */
  retryProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [onboarded, setOnboarded] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isResolving, setIsResolving] = useState(true);
  const [profileError, setProfileError] = useState(false);

  const loadProfile = useCallback(async (userId: string) => {
    const next = await fetchProfile(userId);
    setProfile(next);
    setProfileError(false);
    return next;
  }, []);

  const syncOnboarding = useCallback(async (userId: string, nextProfile: UserProfile | null) => {
    const prefs = await readLocalPrefs(userId);
    const flag = deriveOnboardedFromProfile(prefs.hasOnboarded, nextProfile);
    if (prefs.hasOnboarded === null) {
      await writeLocalPrefs(userId, { hasOnboarded: flag });
    }
    setOnboarded(flag);
    return flag;
  }, []);

  const hydrateSession = useCallback(
    async (next: Session) => {
      setSession(next);
      try {
        const nextProfile = await loadProfile(next.userId);
        await syncOnboarding(next.userId, nextProfile);
        setError(null);
      } catch (hydrateError) {
        setProfileError(true);
        setError(toMessage(hydrateError));
      }
    },
    [loadProfile, syncOnboarding],
  );

  // Restore a persisted session + mock database on cold start, then follow auth changes.
  useEffect(() => {
    let active = true;

    const bootstrap = async () => {
      try {
        const restored = await backend.getSession();
        if (!active) return;

        if (restored) {
          await hydrateSession(restored);
        } else {
          setSession(null);
          setOnboarded(null);
          setProfileError(false);
        }
      } catch (bootstrapError) {
        if (active) setError(toMessage(bootstrapError));
      } finally {
        if (active) setIsResolving(false);
      }
    };

    void bootstrap();

    const unsubscribe = backend.onAuthStateChange((next) => {
      if (!active) return;
      if (next) {
        void hydrateSession(next);
      } else {
        setSession(null);
        setProfile(null);
        setOnboarded(null);
        setProfileError(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [hydrateSession]);

  const runAuthAction = useCallback(
    async (action: () => Promise<Session>) => {
      setError(null);
      setIsResolving(true);
      setProfileError(false);
      try {
        const next = await action();
        await hydrateSession(next);
      } catch (actionError) {
        setError(toMessage(actionError));
        throw actionError;
      } finally {
        setIsResolving(false);
      }
    },
    [hydrateSession],
  );

  const retryProfile = useCallback(async () => {
    if (!session) return;
    setIsResolving(true);
    setError(null);
    setProfileError(false);
    try {
      await hydrateSession(session);
    } finally {
      setIsResolving(false);
    }
  }, [hydrateSession, session]);

  const value = useMemo<AuthContextValue>(() => {
    const status = resolveAuthStatus({
      isResolving,
      hasSession: Boolean(session),
      onboarded,
      profileError,
    });

    return {
      status,
      session,
      profile,
      error,
      isMock: backend.isMock,
      signIn: (email, password) =>
        runAuthAction(() => backend.signIn(email, password)),
      signUp: (email, password) =>
        runAuthAction(async () => {
          const next = await backend.signUp(email, password);
          await writeLocalPrefs(next.userId, { hasOnboarded: false });
          return next;
        }),
      signInWithApple: (identityToken, rawNonce, fullName) =>
        runAuthAction(() =>
          backend.signInWithApple(identityToken, rawNonce, fullName),
        ),
      signInAsDemo: () =>
        runAuthAction(async () => {
          const next = await backend.signIn(DEMO_EMAIL, "demo-password");
          await writeLocalPrefs(next.userId, { hasOnboarded: true });
          return next;
        }),
      deleteAccount: async () => {
        setError(null);
        await backend.deleteAccount();
        setSession(null);
        setProfile(null);
        setOnboarded(null);
        setProfileError(false);
      },
      signOut: async () => {
        setError(null);
        await backend.signOut();
        setSession(null);
        setProfile(null);
        setOnboarded(null);
        setProfileError(false);
      },
      refreshProfile: async () => {
        const active = await resolveCurrentSession(session);
        return active ? loadProfile(active.userId) : null;
      },
      adoptSession: async (next) => {
        setSession(next);
        await adoptPendingOnboardingPrefs(next.userId);
        return loadProfile(next.userId);
      },
      applyStreak: (result) => {
        setProfile((current) =>
          current
            ? {
                ...current,
                current_streak: result.current_streak,
                last_streak_date: result.last_streak_date,
              }
            : current,
        );
      },
      markOnboarded: async (userId) => {
        const id = userId ?? session?.userId;
        if (!id) {
          await writeLocalPrefs(PENDING_ONBOARDING_ID, { hasOnboarded: true });
          return;
        }
        await writeLocalPrefs(id, { hasOnboarded: true });
        setOnboarded(true);
      },
      replayOnboarding: async () => {
        if (!session) return;
        await writeLocalPrefs(session.userId, { hasOnboarded: false });
        setOnboarded(false);
      },
      retryProfile,
    };
  }, [
    error,
    isResolving,
    loadProfile,
    onboarded,
    profile,
    profileError,
    retryProfile,
    runAuthAction,
    session,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside an <AuthProvider>");
  }
  return context;
}

/**
 * Convenience for screens that only render behind a session; throws rather than
 * forcing every caller to null-check.
 */
export function useRequiredSession(): Session {
  const { session } = useAuth();
  if (!session) throw new Error("No active session");
  return session;
}

function toMessage(error: unknown): string {
  if (error instanceof Error) return localizeAuthError(error.message);
  return t("errors.generic");
}

function localizeAuthError(message: string): string {
  const known: Record<string, string> = {
    "invalid login credentials": "auth.err.invalid",
    "user already registered": "auth.err.registered",
    "email not confirmed": "auth.err.unconfirmed",
  };
  const key = known[message.trim().toLowerCase()];
  return key ? t(key) : message;
}
