/**
 * Code-agnostic creator / influencer referral helpers.
 *
 * No creator names or codes live here. Onboard a new influencer by inserting
 * one row into public.creators (local SQL) and sharing a `zync://ref/<CODE>`
 * link. The app only stores whatever code the user entered or arrived with.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";

/** Device-local key. Survives onboarding so a tap-before-signup still attributes. */
export const REFERRAL_CODE_KEY = "zync.referral.code";

/** RevenueCat subscriber attribute. Webhook reads `subscriber_attributes.creator_code.value`. */
export const CREATOR_CODE_ATTRIBUTE = "creator_code";

const CODE_RE = /^[A-Z0-9_-]+$/;

export type PurchasesAttributesClient = {
  setAttributes: (attrs: Record<string, string>) => Promise<unknown> | unknown;
};

export type OfferRedemptionHost = {
  platform: string;
  isExpoGo?: boolean;
  isMock?: boolean;
  present: () => Promise<void>;
};

export type LinkingLike = {
  getInitialURL: () => Promise<string | null>;
  addEventListener: (
    event: "url",
    handler: (event: { url: string }) => void,
  ) => { remove: () => void };
};

/**
 * Trim, uppercase, strip whitespace. Accepts 3–24 alphanumeric / hyphen /
 * underscore characters. Returns null on anything else.
 */
export function normalizeReferralCode(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.trim().replace(/\s+/g, "").toUpperCase();
  if (code.length < 3 || code.length > 24) return null;
  return CODE_RE.test(code) ? code : null;
}

/**
 * Reads `zync://ref/<CODE>`, `/ref/<CODE>` path segments, and `?ref=` / `?code=`
 * query params. Invalid or empty input returns null — never throws.
 */
export function extractReferralCodeFromUrl(url: string): string | null {
  if (typeof url !== "string" || url.trim().length === 0) return null;

  try {
    const parsed = new URL(url);
    const host = (parsed.hostname || parsed.host || "").replace(/:\d+$/, "");
    if (/^ref$/i.test(host)) {
      const fromHost = stripSlashes(parsed.pathname);
      const normalized = normalizeReferralCode(safeDecode(fromHost));
      if (normalized) return normalized;
    }
    const pathMatch = parsed.pathname.match(/(?:^|\/)ref\/([^/]+)/i);
    if (pathMatch?.[1]) {
      const normalized = normalizeReferralCode(safeDecode(pathMatch[1]));
      if (normalized) return normalized;
    }
    const fromQuery = parsed.searchParams.get("ref") ?? parsed.searchParams.get("code");
    if (fromQuery) return normalizeReferralCode(fromQuery);
  } catch {
    // Fall through to regex so a half-formed deep link still captures.
  }

  const path = url.match(/(?:^|[/:])ref\/([^/?#]+)/i);
  if (path?.[1]) {
    const normalized = normalizeReferralCode(safeDecode(path[1]));
    if (normalized) return normalized;
  }
  const query = url.match(/[?&](?:ref|code)=([^&]+)/i);
  if (query?.[1]) return normalizeReferralCode(safeDecode(query[1]));
  return null;
}

export async function loadStoredReferralCode(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(REFERRAL_CODE_KEY);
    return raw ? normalizeReferralCode(raw) : null;
  } catch {
    return null;
  }
}

/** Persist a captured or typed code. Returns the stored value, or null if invalid. */
export async function saveReferralCode(raw: string): Promise<string | null> {
  const code = normalizeReferralCode(raw);
  if (!code) return null;
  try {
    await AsyncStorage.setItem(REFERRAL_CODE_KEY, code);
  } catch {
    // Still return the code so this session can sync to RevenueCat.
  }
  return code;
}

export async function clearStoredReferralCode(): Promise<void> {
  try {
    await AsyncStorage.removeItem(REFERRAL_CODE_KEY);
  } catch {
    // Non-fatal.
  }
}

/**
 * Capture a deep-link URL without navigating: extract, persist, return the code.
 * Safe to call during splash / onboarding — it never routes.
 */
export async function captureReferralFromUrl(url: string | null | undefined): Promise<string | null> {
  if (!url) return null;
  const code = extractReferralCodeFromUrl(url);
  if (!code) return null;
  return saveReferralCode(code);
}

/** Listen for `zync://ref/<CODE>` (cold start + while running). */
export function attachReferralDeepLinks(
  linking: LinkingLike,
  onCaptured?: (code: string) => void,
): () => void {
  const handle = (url: string | null) => {
    void captureReferralFromUrl(url).then((code) => {
      if (code) onCaptured?.(code);
    });
  };
  void linking.getInitialURL().then(handle);
  const sub = linking.addEventListener("url", (event) => handle(event.url));
  return () => sub.remove();
}

/** Push the stored (or given) creator code onto the RevenueCat subscriber. */
export async function syncCreatorCodeAttribute(
  code: string,
  client: PurchasesAttributesClient,
): Promise<void> {
  const normalized = normalizeReferralCode(code);
  if (!normalized) return;
  await client.setAttributes({ [CREATOR_CODE_ATTRIBUTE]: normalized });
}

export async function syncStoredReferralAttribute(
  client: PurchasesAttributesClient,
): Promise<string | null> {
  const code = await loadStoredReferralCode();
  if (!code) return null;
  await syncCreatorCodeAttribute(code, client);
  return code;
}

/**
 * Apple's offer-code sheet. Guarded: no-op / throw on Expo Go, mock, or non-iOS
 * so callers can show a LatAm Spanish fallback without crashing.
 */
export function canPresentOfferCodeRedemption(
  host: Pick<OfferRedemptionHost, "platform" | "isExpoGo" | "isMock">,
): boolean {
  return host.platform === "ios" && !host.isExpoGo && !host.isMock;
}

export async function presentOfferCodeRedemption(host: OfferRedemptionHost): Promise<void> {
  if (!canPresentOfferCodeRedemption(host)) {
    throw new Error("OFFER_REDEMPTION_UNAVAILABLE");
  }
  await host.present();
}

function stripSlashes(path: string): string {
  return path.replace(/^\/+|\/+$/g, "");
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
