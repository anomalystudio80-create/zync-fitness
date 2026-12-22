import { isBioProfileComplete } from "@/lib/profileComplete";
import type { UserProfile } from "@/types/database";

export type AuthStatus =
  | "loading"
  | "signedOut"
  | "onboarding"
  | "ready"
  | "profileError";

/**
 * Session + onboarded === null must never stay on the splash forever.
 * A failed profile fetch with a valid session surfaces retry + sign-out.
 */
export function resolveAuthStatus(input: {
  isResolving: boolean;
  hasSession: boolean;
  onboarded: boolean | null;
  profileError: boolean;
}): AuthStatus {
  if (!input.hasSession) {
    return input.isResolving ? "loading" : "signedOut";
  }
  if (input.onboarded === true) return "ready";
  if (input.onboarded === false) return "onboarding";
  if (input.profileError && !input.isResolving) return "profileError";
  return "loading";
}

/**
 * Reinstall / new device: local `hasOnboarded` is missing. Derive completion
 * from bio fields actually collected during onboarding (sex, objective,
 * experience) — not age & weight, which onboarding never writes.
 */
export function deriveOnboardedFromProfile(
  localFlag: boolean | null,
  profile: UserProfile | null,
): boolean {
  if (localFlag !== null) return localFlag;
  return isBioProfileComplete(profile);
}
