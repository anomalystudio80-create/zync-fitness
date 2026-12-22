/**
 * When to rebuild Today's pending session after activating, switching, or
 * editing a custom routine.
 *
 * Pedro defaults:
 * - Auto-advance after each completed training day (handled by activeRoutineDay).
 * - Mid-day split switch / routine save applies today only if the session
 *   hasn't started and isn't Completed / locked.
 * - Once started, completed, skipped, or locked, the new routine waits until tomorrow.
 */

export type TodayApplyInput = {
  /** Athlete already tapped start on Today's session. */
  sessionStarted: boolean;
  todayStatus: "Pending" | "Completed" | "Skipped" | "none" | null | undefined;
  /** RF-2: Completed rows (or any row with locked_at) are immutable. */
  locked?: boolean;
};

export function shouldApplyActiveRoutineToday(input: TodayApplyInput): boolean {
  if (input.locked) return false;
  if (input.sessionStarted) return false;
  const status = input.todayStatus ?? "none";
  if (status === "Completed" || status === "Skipped") return false;
  // Pending or no row yet → safe to replace with the new/active custom day.
  return true;
}

/**
 * Replace Today's pending workout after a routine save / activate.
 * Skips when the pending row already matches that routine day (names, sets, order).
 */
export function pendingWorkoutNeedsRoutineSync(input: TodayApplyInput & { inSync: boolean }): boolean {
  if (!shouldApplyActiveRoutineToday(input)) return false;
  return !input.inSync;
}

/** Stamp the board effect watches — id alone misses in-place edits. */
export function routineSyncStamp(routine: { id: string; updatedAt: string }): string {
  return `${routine.id}:${routine.updatedAt}`;
}
