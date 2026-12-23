import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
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
import { AppState, Linking, Platform } from "react-native";
import Purchases, {
  LOG_LEVEL,
  PURCHASES_ERROR_CODE,
  type CustomerInfo,
  type PurchasesOffering,
  type PurchasesPackage,
} from "react-native-purchases";

import { useAuth } from "@/hooks/useAuth";
import { recordMomentShown } from "@/lib/paywallMomentsStore";
import {
  attachReferralDeepLinks,
  loadStoredReferralCode,
  presentOfferCodeRedemption as presentOfferSheet,
  saveReferralCode,
  syncCreatorCodeAttribute,
} from "@/lib/referrals";
import { CLOSING_OFFERING_ID, pickClosingPackage } from "@/lib/subscription/closingOffer";
import { scheduleTrialReminder } from "@/lib/trialReminder";
import { t } from "@/i18n";
import {
  lastKnownPremiumKey,
  parseLastKnownPremium,
  resolveIsPremium,
  serializeLastKnownPremium,
} from "@/lib/subscription/premiumState";
import {
  canRedeemOfferCodes,
  REDEMPTION_REFRESH_DELAYS_MS,
  REDEMPTION_WINDOW_MS,
  redemptionPending,
} from "@/lib/subscription/redemption";
import {
  introOfferFor,
  introStatusFromCode,
  type IntroOffer,
  type IntroStatus,
} from "@/lib/subscription/trial";

/** RevenueCat entitlement that unlocks the AI Coach and plan regeneration. */
export const ENTITLEMENT_ID = "premium";
/** Free Coach messages before the paywall (client-side count for now). */
export const FREE_COACH_MESSAGES = 3;

const IOS_KEY = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY ?? "";
const INTRO_PENDING_KEY = "zync.paywall.introPending";
const coachCountKey = (userId: string) => `zync.coach.freeCount.${userId}`;

async function loadEligibility(
  ...offerings: (PurchasesOffering | null | undefined)[]
): Promise<Record<string, IntroStatus>> {
  const ids = [
    ...new Set(offerings.flatMap((next) => (next?.availablePackages ?? []).map((pkg) => pkg.product.identifier))),
  ];
  if (ids.length === 0) return {};
  try {
    const result = await Purchases.checkTrialOrIntroductoryPriceEligibility(ids);
    return Object.fromEntries(
      ids.map((id) => [id, introStatusFromCode(result[id]?.status as number | undefined)]),
    );
  } catch {
    // Unknown → the paywall shows regular pricing; Apple still applies a trial at checkout if eligible.
    return {};
  }
}

export type PurchaseOutcome = "purchased" | "cancelled";

type SubscriptionContextValue = {
  /** True when RevenueCat has an API key and was configured. */
  isEnabled: boolean;
  isPremium: boolean;
  isLoading: boolean;
  /** True when the last RevenueCat fetch failed; last-known Premium is kept. */
  fetchFailed: boolean;
  offering: PurchasesOffering | null;
  /** Packages from the current offering, monthly + yearly first. */
  packages: PurchasesPackage[];
  freeCoachRemaining: number;
  /**
   * Intro offer (the 7-day free trial) this user can actually get for a package,
   * from StoreKit eligibility via RevenueCat. Null when ineligible or unknown.
   */
  introOffer: (pkg: PurchasesPackage) => IntroOffer | null;
  /** One-time closing offer package (RevenueCat offering zync_closing_offer), or null when not configured. */
  closingOffer: PurchasesPackage | null;
  refreshOfferings: () => Promise<void>;
  purchase: (pkg: PurchasesPackage) => Promise<PurchaseOutcome>;
  /** Returns true when an active premium entitlement was restored. */
  restore: () => Promise<boolean>;
  manageSubscription: () => Promise<void>;
  /** iOS + RevenueCat configured + not already Premium. */
  canRedeemCode: boolean;
  /**
   * Opens Apple's offer-code sheet (creator codes). Apple reports no result;
   * entitlements refresh in the background and `isPremium` flips when it lands.
   */
  redeemOfferCode: () => Promise<void>;
  /**
   * Same sheet as `redeemOfferCode`, guarded for Expo Go / mock / non-iOS.
   * Throws `OFFER_REDEMPTION_UNAVAILABLE` when the native sheet cannot open.
   */
  presentOfferCodeRedemption: () => Promise<void>;
  /** Last captured or typed creator code, persisted on device. */
  appliedCreatorCode: string | null;
  /** Validate, persist, and sync `creator_code` to RevenueCat. Null if invalid. */
  applyCreatorCode: (raw: string) => Promise<string | null>;
  /** Re-reads entitlements from RevenueCat; true when Premium is active. */
  refreshCustomerInfo: () => Promise<boolean>;
  /** Counts one free Coach message; returns false when the free quota is used up. */
  consumeCoachMessage: () => Promise<boolean>;
  /** Sync local remaining to 0 after a server 402 so banners cannot disagree. */
  markCoachQuotaExhausted: () => Promise<void>;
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
  const [eligibility, setEligibility] = useState<Record<string, IntroStatus>>({});
  const [closingOffering, setClosingOffering] = useState<PurchasesOffering | null>(null);
  const [lastKnownPremium, setLastKnownPremium] = useState<boolean | null>(null);
  const [fetchFailed, setFetchFailed] = useState(false);
  const [appliedCreatorCode, setAppliedCreatorCode] = useState<string | null>(null);
  const lastUser = useRef<string | null>(null);
  const infoRef = useRef<CustomerInfo | null>(null);
  const lastKnownRef = useRef<boolean | null>(null);
  infoRef.current = info;
  lastKnownRef.current = lastKnownPremium;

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

  // Restore last-known Premium so cold start does not look like a free user.
  useEffect(() => {
    if (!userId) {
      setLastKnownPremium(null);
      return;
    }
    void AsyncStorage.getItem(lastKnownPremiumKey(userId))
      .then((raw) => setLastKnownPremium(parseLastKnownPremium(raw)))
      .catch(() => undefined);
  }, [userId]);

  useEffect(() => {
    if (!userId || info == null) return;
    const premium = hasPremium(info);
    setLastKnownPremium(premium);
    void AsyncStorage.setItem(
      lastKnownPremiumKey(userId),
      serializeLastKnownPremium(premium),
    ).catch(() => undefined);
  }, [info, userId]);

  // Tie purchases to the Supabase user id; log out on sign-out.
  useEffect(() => {
    if (!isEnabled || !configured) return;
    let active = true;
    const sync = async () => {
      setIsLoading(true);
      setFetchFailed(false);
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
        const closing = offerings.all[CLOSING_OFFERING_ID] ?? null;
        if (active) {
          setOffering(offerings.current);
          setClosingOffering(closing);
        }
        const statuses = await loadEligibility(offerings.current, closing);
        if (active) setEligibility(statuses);
      } catch {
        // Offline or store unavailable — stay on last known state.
        if (active) setFetchFailed(true);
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

  const isPremium = resolveIsPremium({
    fallbackPremium,
    fetchedPremium: info == null ? null : hasPremium(info),
    lastKnownPremium,
    fetchFailed,
  });

  const refreshOfferings = useCallback(async () => {
    if (!isEnabled || !configured) return;
    try {
      const offerings = await Purchases.getOfferings();
      const closing = offerings.all[CLOSING_OFFERING_ID] ?? null;
      setOffering(offerings.current);
      setClosingOffering(closing);
      setEligibility(await loadEligibility(offerings.current, closing));
    } catch {
      // Keep whatever we had.
    }
  }, [isEnabled]);

  const purchase = useCallback(async (pkg: PurchasesPackage): Promise<PurchaseOutcome> => {
    try {
      const { customerInfo } = await Purchases.purchasePackage(pkg);
      setInfo(customerInfo);
      const entitlement = customerInfo.entitlements.active[ENTITLEMENT_ID];
      if (entitlement?.periodType === "TRIAL") {
        // Day-5 reminder for a 7-day trial (asks notification permission now; skipped if declined).
        const per =
          pkg.packageType === "ANNUAL" ? t("paywall.perYear") : pkg.packageType === "MONTHLY" ? t("paywall.perMonth") : "";
        void scheduleTrialReminder(
          entitlement.expirationDate ? new Date(entitlement.expirationDate) : null,
          `${pkg.product.priceString}${per}`,
        );
      }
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

  const refreshCustomerInfo = useCallback(async () => {
    if (!isEnabled || !configured) return fallbackPremium;
    try {
      await Purchases.invalidateCustomerInfoCache();
      const customerInfo = await Purchases.getCustomerInfo();
      setInfo(customerInfo);
      setFetchFailed(false);
      return hasPremium(customerInfo);
    } catch {
      setFetchFailed(true);
      return resolveIsPremium({
        fallbackPremium,
        fetchedPremium: infoRef.current == null ? null : hasPremium(infoRef.current),
        lastKnownPremium: lastKnownRef.current,
        fetchFailed: true,
      });
    }
  }, [fallbackPremium, isEnabled]);

  const redeemTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const redeemPendingUntil = useRef<number | null>(null);

  const armRedemptionRefresh = useCallback(() => {
    redeemPendingUntil.current = Date.now() + REDEMPTION_WINDOW_MS;
    redeemTimers.current.forEach(clearTimeout);
    redeemTimers.current = REDEMPTION_REFRESH_DELAYS_MS.map((ms) =>
      setTimeout(() => void refreshCustomerInfo(), ms),
    );
  }, [refreshCustomerInfo]);

  const presentOfferCodeRedemption = useCallback(async () => {
    await presentOfferSheet({
      platform: Platform.OS,
      isExpoGo: isExpoGoRuntime(),
      isMock,
      present: async () => {
        if (!isEnabled || !configured) {
          throw new Error("OFFER_REDEMPTION_UNAVAILABLE");
        }
        await Purchases.presentCodeRedemptionSheet();
      },
    });
    armRedemptionRefresh();
  }, [armRedemptionRefresh, isEnabled, isMock]);

  const redeemOfferCode = useCallback(async () => {
    await presentOfferCodeRedemption();
  }, [presentOfferCodeRedemption]);

  const applyCreatorCode = useCallback(
    async (raw: string) => {
      const code = await saveReferralCode(raw);
      if (!code) return null;
      setAppliedCreatorCode(code);
      if (isEnabled && configured) {
        try {
          await syncCreatorCodeAttribute(code, Purchases);
        } catch {
          // Attribute sync is best-effort; the code is still stored locally.
        }
      }
      return code;
    },
    [isEnabled],
  );

  // Cold-start + in-flight deep links (`zync://ref/<CODE>`). Never navigates.
  useEffect(() => {
    return attachReferralDeepLinks(Linking, (code) => {
      setAppliedCreatorCode(code);
      if (isEnabled && configured) {
        void syncCreatorCodeAttribute(code, Purchases).catch(() => undefined);
      }
    });
  }, [isEnabled]);

  // Restore a code captured before signup, and push it to RevenueCat on login.
  useEffect(() => {
    let active = true;
    void loadStoredReferralCode().then(async (code) => {
      if (!active || !code) return;
      setAppliedCreatorCode(code);
      if (isEnabled && configured) {
        try {
          await syncCreatorCodeAttribute(code, Purchases);
        } catch {
          // Offline or SDK not ready — retry on the next hydrate.
        }
      }
    });
    return () => {
      active = false;
    };
  }, [isEnabled, userId]);

  // Back from the sheet (or from a redemption link in Safari): pick up the new entitlement.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active" && redemptionPending(redeemPendingUntil.current, Date.now())) {
        void refreshCustomerInfo();
      }
    });
    return () => sub.remove();
  }, [refreshCustomerInfo]);

  useEffect(() => {
    if (isPremium) {
      redeemPendingUntil.current = null;
      redeemTimers.current.forEach(clearTimeout);
      redeemTimers.current = [];
    }
  }, [isPremium]);

  useEffect(() => () => redeemTimers.current.forEach(clearTimeout), []);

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

  const markCoachQuotaExhausted = useCallback(async () => {
    if (isPremium) return;
    setCoachCount(FREE_COACH_MESSAGES);
    if (userId) {
      await AsyncStorage.setItem(coachCountKey(userId), String(FREE_COACH_MESSAGES)).catch(
        () => undefined,
      );
    }
  }, [isPremium, userId]);

  const markIntroPaywallPending = useCallback(async () => {
    await AsyncStorage.setItem(INTRO_PENDING_KEY, "1").catch(() => undefined);
  }, []);

  const takeIntroPaywall = useCallback(async () => {
    try {
      const pending = await AsyncStorage.getItem(INTRO_PENDING_KEY);
      if (!pending) return false;
      await AsyncStorage.removeItem(INTRO_PENDING_KEY);
      if (isPremium) return false;
      // Counts toward the auto-paywall cooldown so a week-one prompt can't follow the same day.
      if (userId) await recordMomentShown(userId, "intro");
      return true;
    } catch {
      return false;
    }
  }, [isPremium, userId]);

  const introOffer = useCallback(
    (pkg: PurchasesPackage) =>
      introOfferFor(pkg.product.introPrice, eligibility[pkg.product.identifier] ?? "unknown"),
    [eligibility],
  );

  const value = useMemo<SubscriptionContextValue>(() => {
    const available = offering?.availablePackages ?? [];
    const order = (type: string) => (type === "ANNUAL" ? 0 : type === "MONTHLY" ? 1 : 2);
    const packages = [...available].sort((a, b) => order(a.packageType) - order(b.packageType));
    return {
      isEnabled,
      isPremium,
      isLoading,
      fetchFailed,
      offering,
      packages,
      freeCoachRemaining: isPremium ? Infinity : Math.max(0, FREE_COACH_MESSAGES - coachCount),
      introOffer,
      closingOffer: pickClosingPackage({ all: closingOffering ? { [CLOSING_OFFERING_ID]: closingOffering } : null, regular: packages }),
      refreshOfferings,
      purchase,
      restore,
      manageSubscription,
      canRedeemCode: canRedeemOfferCodes({ platform: Platform.OS, isEnabled, isPremium }),
      redeemOfferCode,
      presentOfferCodeRedemption,
      appliedCreatorCode,
      applyCreatorCode,
      refreshCustomerInfo,
      consumeCoachMessage,
      markCoachQuotaExhausted,
      markIntroPaywallPending,
      takeIntroPaywall,
    };
  }, [
    closingOffering,
    coachCount,
    consumeCoachMessage,
    markCoachQuotaExhausted,
    introOffer,
    fetchFailed,
    isEnabled,
    isLoading,
    isPremium,
    manageSubscription,
    markIntroPaywallPending,
    offering,
    purchase,
    redeemOfferCode,
    presentOfferCodeRedemption,
    appliedCreatorCode,
    applyCreatorCode,
    refreshCustomerInfo,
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

function isExpoGoRuntime(): boolean {
  try {
    const extra = Constants as { appOwnership?: string | null; executionEnvironment?: string | null };
    return extra.appOwnership === "expo" || extra.executionEnvironment === "storeClient";
  } catch {
    return false;
  }
}
