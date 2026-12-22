/**
 * Premium gating for custom routines / split picker.
 * Free users see entry points but cannot activate a custom plan.
 */

export type RoutineAccess = {
  /** Can open the builder / picker UI (always true; free sees locked CTA). */
  canBrowse: boolean;
  /** Can create, edit, activate templates. */
  canEdit: boolean;
  /** Whether Today should pull from the active custom routine. */
  canDriveToday: boolean;
  /** Routines stay on device but become read-only after downgrade. */
  readOnly: boolean;
};

export function routineAccess(isPremium: boolean): RoutineAccess {
  if (isPremium) {
    return { canBrowse: true, canEdit: true, canDriveToday: true, readOnly: false };
  }
  return { canBrowse: true, canEdit: false, canDriveToday: false, readOnly: true };
}

export { shouldApplyPremiumDowngrade } from "@/lib/subscription/premiumState";

/** Paywall moment id for this feature (also accepted by the paywall route). */
export const CUSTOM_ROUTINE_MOMENT = "custom_routine" as const;

export type CustomRoutineMoment = typeof CUSTOM_ROUTINE_MOMENT;
