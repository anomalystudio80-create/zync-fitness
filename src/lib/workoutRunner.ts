import { EXERCISE_LIMITS } from "@/lib/exerciseLog";
import { confirmSet, type GhostLoad, type SetDraft } from "@/lib/ghostSets";

/**
 * Full-screen workout player logic, on top of the existing set model
 * (`SetDraft` per planned set, folded by `foldConfirmedSets` on finish).
 * The rep ring only decides how many reps a set gets; storage is unchanged.
 */

export const REST_SECONDS = 90;

/**
 * Per-exercise rest. Use the configured value when it is a finite ≥0 number;
 * otherwise the 90s default. Blank / missing never forces 90 onto a 0s rest.
 */
export function restSecondsForExercise(
  exercise: { restSeconds?: number | null } | null | undefined,
  fallback = REST_SECONDS,
): number {
  const value = exercise?.restSeconds;
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return Math.round(value);
  }
  return fallback;
}

/** Lookup rest from a routine day by index (preferred) or matching lift name. */
export function restSecondsFromRoutineDay(
  exerciseName: string,
  day: { exercises: { name: string; restSeconds?: number | null }[] } | null | undefined,
  index?: number,
): number {
  if (!day) return REST_SECONDS;
  const named = exerciseName.trim().toLowerCase();
  const atIndex = typeof index === "number" ? day.exercises[index] : undefined;
  if (atIndex && atIndex.name.trim().toLowerCase() === named) {
    return restSecondsForExercise(atIndex);
  }
  const match = day.exercises.find((row) => row.name.trim().toLowerCase() === named);
  return restSecondsForExercise(match);
}

/** Toggle off while a rest countdown is showing → dismiss it. */
export function shouldDismissActiveRest(
  restTimerEnabled: boolean,
  restActive: boolean,
): boolean {
  return !restTimerEnabled && restActive;
}

/** First set not yet confirmed, or -1 when every set is done. */
export function firstOpenSet(rows: readonly SetDraft[]): number {
  return rows.findIndex((row) => !row.confirmed);
}

export function setProgress(rows: readonly SetDraft[]): number {
  if (rows.length === 0) return 0;
  return rows.filter((row) => row.confirmed).length / rows.length;
}

/** Next unfinished exercise after `from`, wrapping to earlier skipped ones; null when all are done. */
export function nextOpenExercise(complete: readonly boolean[], from: number): number | null {
  const n = complete.length;
  for (let step = 1; step <= n; step += 1) {
    const index = (from + step) % n;
    if (!complete[index]) return index;
  }
  return null;
}

/** Tap on the ring: +1 rep, capped by the database limit. */
export function bumpRep(count: number): number {
  return Math.min(EXERCISE_LIMITS.reps.max, Math.max(0, count) + 1);
}

/**
 * "Serie hecha": the tapped count wins; with no taps the set keeps the
 * one-tap ghost behaviour (last time's reps, else the prescription).
 */
export function confirmWithReps(row: SetDraft, ghost: GhostLoad, tapped: number): SetDraft {
  return confirmSet(tapped > 0 ? { ...row, reps: tapped } : row, ghost);
}

/** Minutes to store for a timed exercise: full plan when the clock ran out, else time spent (≥1). */
export function timedMinutesLogged(plannedMinutes: number, elapsedSeconds: number, finished: boolean): number {
  const planned = Math.max(0, Math.round(plannedMinutes));
  if (finished) return planned;
  const spent = Math.max(1, Math.ceil(Math.max(0, elapsedSeconds) / 60));
  return Math.min(EXERCISE_LIMITS.time.max, planned > 0 ? Math.min(planned, spent) : spent);
}

/** Countdown with pause: elapsed time only advances while running. */
export type Countdown = { totalSeconds: number; elapsedMs: number; runningSince: number | null };

export function startCountdown(totalSeconds: number, now: number): Countdown {
  return { totalSeconds, elapsedMs: 0, runningSince: now };
}

export function pauseCountdown(clock: Countdown, now: number): Countdown {
  if (clock.runningSince == null) return clock;
  return { ...clock, elapsedMs: clock.elapsedMs + (now - clock.runningSince), runningSince: null };
}

export function resumeCountdown(clock: Countdown, now: number): Countdown {
  return clock.runningSince == null ? { ...clock, runningSince: now } : clock;
}

export function countdownLeft(clock: Countdown, now: number): number {
  const elapsed = clock.elapsedMs + (clock.runningSince == null ? 0 : now - clock.runningSince);
  return Math.max(0, Math.ceil(clock.totalSeconds - elapsed / 1000));
}

export function countdownElapsedSeconds(clock: Countdown, now: number): number {
  const elapsed = clock.elapsedMs + (clock.runningSince == null ? 0 : now - clock.runningSince);
  return Math.max(0, Math.floor(elapsed / 1000));
}

export function formatClock(total: number): string {
  const safe = Math.max(0, Math.round(total));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

/** Planned/target reps shown under the ring ("de 10"). */
export function targetReps(ghostReps: number | null | undefined, plannedReps: number | null | undefined): number | null {
  const value = ghostReps ?? plannedReps ?? null;
  return value != null && value > 0 ? value : null;
}

/** Per-exercise fill for the segmented progress bar (0..1). */
export function segmentFill(input: { timed: boolean; timedDone: boolean; timedFraction?: number; setFraction: number }): number {
  if (input.timed) return input.timedDone ? 1 : Math.min(1, Math.max(0, input.timedFraction ?? 0));
  return Math.min(1, Math.max(0, input.setFraction));
}
