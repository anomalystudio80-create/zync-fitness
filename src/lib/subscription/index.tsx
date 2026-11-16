import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Linking, Platform } from "react-native";
import Purchases, {
  LOG_LEVEL,
  PURCHASES_ERROR_CODE,
  type CustomerInfo,
  type PurchasesOffering,
  type PurchasesPackage,
} from "react-native-purchases";

import { useAuth } from "@/hooks/useAuth";

/** RevenueCat entitlement that unlocks the AI Coach and plan regeneration. */
export const ENTITLEMENT_ID = "premium";
/** Free Coach messages before the paywall (client-side count for now). */
export const FREE_COACH_MESSAGES = 3;

const IOS_KEY = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY ?? "";
const INTRO_PENDING_KEY = "zync.paywall.introPending";
const coachCountKey = (userId: string) => `zync.coach.freeCount.${userId}`;

export type PurchaseOutcome = "purchased" | "cancelled";

type SubscriptionContextValue = {
  /** True when RevenueCat has an API key and was configured. */
  isEnabled: boolean;
  isPremium: boolean;
  isLoading: boolean;
  offering: PurchasesOffering | null;
  /** Packages from the current offering, monthly + yearly first. */
  packages: PurchasesPackage[];
  freeCoachRemaining: number;
  refreshOfferings: () => Promise<void>;
  purchase: (pkg: PurchasesPackage) => Promise<PurchaseOutcome>;
  /** Returns true when an active premium entitlement was restored. */
  restore: () => Promise<boolean>;
  manageSubscription: () => Promise<void>;
  /** Counts one free Coach message; returns false when the free quota is used up. */
  consumeCoachMessage: () => Promise<boolean>;
  markIntroPaywallPending: () => Promise<void>;
  /** Returns true once (and clears the flag) if the post-onboarding paywall should show. */
  takeIntroPaywall: () => Promise<boolean>;
};

const SubscriptionContext = createContext<SubscriptionContextValue | null>(null);

let configured = false;

function hasPremium(info: CustomerInfo | null): boolean {
  return Boolean(info?.entitlements.active[ENTITLEMENT_ID]);
}

export function SubscriptionProvider({ children }: { children: ReactNode }) {
  const { session, isMock } = useAuth();
  const userId = session?.userId ?? null;
  const isEnabled = Platform.OS === "ios" && IOS_KEY.length > 0;
  // Offline demo stays unlocked. Live/dev without a store key is free so the
  // paywall and remaining quota can be exercised. This is not server enforcement.
  const fallbackPremium = !isEnabled && isMock;

  const [info, setInfo] = useState<CustomerInfo | null>(null);
  const [offering, setOffering] = useState<PurchasesOffering | null>(null);
  const [isLoading, setIsLoading] = useState(isEnabled);
  const [coachCount, setCoachCount] = useState(0);
  const lastUser = useRef<string | null>(null);

  // Configure once, then follow customer-info updates.
  useEffect(() => {
    if (!isEnabled) return;
    if (!configured) {
      try {
        if (__DEV__) void Purchases.setLogLevel(LOG_LEVEL.WARN);
        Purchases.configure({ apiKey: IOS_KEY, appUserID: userId ?? undefined });
        configured = true;
        lastUser.current = userId;
      } catch {
        setIsLoading(false);
        return;
      }
    }
    const listener = (next: CustomerInfo) => setInfo(next);
    Purchases.addCustomerInfoUpdateListener(listener);
    return () => {
      Purchases.removeCustomerInfoUpdateListener(listener);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEnabled]);

  // Tie purchases to the Supabase user id; log out on sign-out.
  useEffect(() => {
    if (!isEnabled || !configured) return;
    let active = true;
    const sync = async () => {
      setIsLoading(true);
      try {
        if (userId && lastUser.current !== userId) {
          const { customerInfo } = await Purchases.logIn(userId);
          if (active) setInfo(customerInfo);
        } else if (!userId && lastUser.current) {
          if (!(await Purchases.isAnonymous())) await Purchases.logOut();
          if (active) setInfo(null);
        } else {
          const current = await Purchases.getCustomerInfo();
          if (active) setInfo(current);
        }
        lastUser.current = userId;
        const offerings = await Purchases.getOfferings();
        if (active) setOffering(offerings.current);
      } catch {
        // Offline or store unavailable — stay on last known state.
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void sync();
    return () => {
      active = false;
    };
  }, [isEnabled, userId]);

  // Free Coach counter per user.
  useEffect(() => {
    if (!userId) {
      setCoachCount(0);
      return;
    }
    void AsyncStorage.getItem(coachCountKey(userId))
      .then((raw) => setCoachCount(Number(raw) || 0))
      .catch(() => undefined);
  }, [userId]);

  const isPremium = fallbackPremium || hasPremium(info);

  const refreshOfferings = useCallback(async () => {
    if (!isEnabled || !configured) return;
    try {
      const offerings = await Purchases.getOfferings();
      setOffering(offerings.current);
    } catch {
      // Keep whatever we had.
    }
  }, [isEnabled]);

  const purchase = useCallback(async (pkg: PurchasesPackage): Promise<PurchaseOutcome> => {
    try {
      const { customerInfo } = await Purchases.purchasePackage(pkg);
      setInfo(customerInfo);
      return hasPremium(customerInfo) ? "purchased" : "cancelled";
    } catch (error) {
      const e = error as { code?: string; userCancelled?: boolean | null };
      if (e?.userCancelled || e?.code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) {
        return "cancelled";
      }
      throw error;
    }
  }, []);

  const restore = useCallback(async () => {
    if (!isEnabled || !configured) return fallbackPremium;
    const customerInfo = await Purchases.restorePurchases();
    setInfo(customerInfo);
    return hasPremium(customerInfo);
  }, [fallbackPremium, isEnabled]);

  const manageSubscription = useCallback(async () => {
    if (isEnabled && configured) {
      try {
        await Purchases.showManageSubscriptions();
        return;
      } catch {
        // fall through to the App Store page
      }
    }
    await Linking.openURL("https://apps.apple.com/account/subscriptions");
  }, [isEnabled]);

  const consumeCoachMessage = useCallback(async () => {
    if (isPremium) return true;
    if (coachCount >= FREE_COACH_MESSAGES) return false;
    const next = coachCount + 1;
    setCoachCount(next);
    if (userId) {
      await AsyncStorage.setItem(coachCountKey(userId), String(next)).catch(() => undefined);
    }
    return true;
  }, [coachCount, isPremium, userId]);

  const markIntroPaywallPending = useCallback(async () => {
    await AsyncStorage.setItem(INTRO_PENDING_KEY, "1").catch(() => undefined);
  }, []);

  const takeIntroPaywall = useCallback(async () => {
    try {
      const pending = await AsyncStorage.getItem(INTRO_PENDING_KEY);
      if (!pending) return false;
      await AsyncStorage.removeItem(INTRO_PENDING_KEY);
      return !isPremium;
    } catch {
      return false;
    }
  }, [isPremium]);

  const value = useMemo<SubscriptionContextValue>(() => {
    const available = offering?.availablePackages ?? [];
    const order = (type: string) => (type === "ANNUAL" ? 0 : type === "MONTHLY" ? 1 : 2);
    const packages = [...available].sort((a, b) => order(a.packageType) - order(b.packageType));
    return {
      isEnabled,
      isPremium,
      isLoading,
      offering,
      packages,
      freeCoachRemaining: isPremium ? Infinity : Math.max(0, FREE_COACH_MESSAGES - coachCount),
      refreshOfferings,
      purchase,
      restore,
      manageSubscription,
      consumeCoachMessage,
      markIntroPaywallPending,
      takeIntroPaywall,
    };
  }, [
    coachCount,
    consumeCoachMessage,
    isEnabled,
    isLoading,
    isPremium,
    manageSubscription,
    markIntroPaywallPending,
    offering,
    purchase,
    refreshOfferings,
    restore,
    takeIntroPaywall,
  ]);

  return <SubscriptionContext.Provider value={value}>{children}</SubscriptionContext.Provider>;
}

export function useSubscription(): SubscriptionContextValue {
  const context = useContext(SubscriptionContext);
  if (!context) throw new Error("useSubscription must be used inside <SubscriptionProvider>");
  return context;
}
