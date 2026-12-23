/**
 * Single hook for paywall analytics. Zync ships no analytics SDK (the privacy
 * policy says so), so this only logs in development. Wire a vendor here later
 * — after updating the privacy policy and App Privacy label.
 */
export type PaywallEvent =
  | "paywall_shown"
  | "paywall_closed"
  | "purchase_started"
  | "purchase_completed"
  | "purchase_cancelled"
  | "purchase_failed"
  | "restore_completed"
  | "restore_empty"
  | "restore_failed"
  | "offer_code_sheet_opened"
  | "offer_code_redeemed"
  // Funnel steps before and around the paywall.
  | "onboarding_step_completed"
  | "onboarding_completed"
  | "coach_limit_hit"
  | "photo_scan_locked"
  | "custom_routine_locked"
  | "trial_reminder_scheduled"
  | "trial_reminder_skipped"
  | "free_scan_used"
  | "plan_reveal_shown";

export function trackPaywallEvent(event: PaywallEvent, props: Record<string, string | number | boolean | null> = {}): void {
  if (typeof __DEV__ !== "undefined" && __DEV__) {
    console.info(`[paywall] ${event}`, props);
  }
}
