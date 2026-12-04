/**
 * Apple offer-code redemption (creator codes such as JULIAN). Pure helpers so
 * the rules are unit-tested; the sheet itself is RevenueCat's
 * presentCodeRedemptionSheet().
 *
 * Apple gives no callback when a code is redeemed. The redeemed transaction
 * reaches RevenueCat's transaction observer, so we re-read CustomerInfo a few
 * times after the sheet opens, and again whenever the app becomes active
 * while a redemption is pending.
 */

/** Re-read entitlements this long after opening the sheet (ms). */
export const REDEMPTION_REFRESH_DELAYS_MS = [2_000, 6_000, 15_000, 30_000] as const;

/** A redemption counts as pending for this long after the sheet opens. */
export const REDEMPTION_WINDOW_MS = 10 * 60_000;

/** Offer codes are App Store only, and need RevenueCat configured. */
export function canRedeemOfferCodes(input: { platform: string; isEnabled: boolean; isPremium: boolean }): boolean {
  return input.platform === "ios" && input.isEnabled && !input.isPremium;
}

export function redemptionPending(pendingUntilMs: number | null, nowMs: number): boolean {
  return pendingUntilMs != null && nowMs < pendingUntilMs;
}

/**
 * Shareable link that opens the App Store redemption page with the code filled
 * in (installs the app first when needed). Custom codes can't be typed into the
 * App Store's own "Redeem Gift Card or Code" screen, so creators share this link
 * or users enter the code in the app.
 */
export function offerCodeRedemptionUrl(appleAppId: string, code: string): string {
  return `https://apps.apple.com/redeem?ctx=offercodes&id=${encodeURIComponent(appleAppId)}&code=${encodeURIComponent(code.trim().toUpperCase())}`;
}
