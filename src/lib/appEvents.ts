/**
 * Lightweight app analytics hook (no SDK — privacy policy). Dev logs only.
 * Wire a vendor here later after updating privacy + App Privacy labels.
 */
export type AppEvent =
  | "rest_timer_pref_changed"
  | "split_theme_changed";

export function trackAppEvent(
  event: AppEvent,
  props: Record<string, string | number | boolean | null> = {},
): void {
  if (typeof __DEV__ !== "undefined" && __DEV__) {
    console.info(`[app] ${event}`, props);
  }
}
