/** Last-known Premium flag, keyed per signed-in user. */
export const lastKnownPremiumKey = (userId: string) =>
  `zync.premium.lastKnown.${userId}`;

/**
 * `isPremium` starts false while RevenueCat is loading. Callers that would
 * permanently wipe Premium state (active custom routine) must wait.
 */
export function shouldApplyPremiumDowngrade(input: {
  isPremium: boolean;
  isLoading: boolean;
  activeRoutineId: string | null | undefined;
  fetchFailed?: boolean;
}): boolean {
  if (input.isLoading || input.fetchFailed) return false;
  return !input.isPremium && Boolean(input.activeRoutineId);
}

/**
 * While a fetch is in flight, or after a transient failure, keep the last
 * successful Premium reading. A successful fetch with no entitlement is a
 * real downgrade.
 */
export function resolveIsPremium(input: {
  fallbackPremium: boolean;
  /** Null when customer info has never been read this session. */
  fetchedPremium: boolean | null;
  lastKnownPremium: boolean | null;
  fetchFailed: boolean;
}): boolean {
  if (input.fallbackPremium) return true;
  if (input.fetchedPremium === true) return true;
  if (input.fetchedPremium === false && !input.fetchFailed) return false;
  return input.lastKnownPremium === true;
}

export function parseLastKnownPremium(raw: string | null): boolean | null {
  if (raw === "1") return true;
  if (raw === "0") return false;
  return null;
}

export function serializeLastKnownPremium(isPremium: boolean): string {
  return isPremium ? "1" : "0";
}
