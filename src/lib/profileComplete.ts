import type { UserProfile } from "@/types/database";

/**
 * Sports-science protocol needs sex, a goal, and a training level.
 * Age and weight are Profile-only and are not collected during onboarding.
 */
export function isBioProfileComplete(profile: UserProfile | null): boolean {
  return Boolean(
    profile &&
      profile.biological_sex &&
      profile.objective &&
      profile.experience,
  );
}

/**
 * Onboarding is complete once the bio fields collected during onboarding
 * are on the server row. Reinstall / new-device sign-in uses this, not a
 * local flag and not age & weight.
 */
export function isProfileComplete(profile: UserProfile | null): boolean {
  return isBioProfileComplete(profile);
}
