/**
 * When to rebuild Today's pending session after activating / switching a custom routine.
 *
 * Pedro defaults:
 * - Auto-advance after each completed training day (handled by activeRoutineDay).
 * - Mid-day split switch applies today only if the session hasn't started.
 * - Once started or completed, the new routine waits until tomorrow.
 */

export type TodayApplyInput = {
  /** Athlete already tapped start on Today's session. */
  sessionStarted: boolean;
  todayStatus: "Pending" | "Completed" | "Skipped" | "none" | null | undefined;
};

export function shouldApplyActiveRoutineToday(input: TodayApplyInput): boolean {
  if (input.sessionStarted) return false;
  const status = input.todayStatus ?? "none";
  if (status === "Completed" || status === "Skipped") return false;
  // Pending or no row yet → safe to replace with the new/active custom day.
  return true;
}
