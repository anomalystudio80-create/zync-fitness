import { MUSCLE_META, type MuscleGroup } from "@/lib/muscles";
import type { MuscleState } from "@/types/database";

/**
 * Thresholds shared by the avatar, the UI copy, and the AI prompt so the three
 * never disagree about what "fatigued" means.
 */
export const FATIGUE = {
  /** Below this a muscle reads as recovered. */
  FRESH_MAX: 35,
  /** Above this the avatar mesh glows red/orange. */
  HEATMAP: 50,
  /** Above this the AI is told to avoid the muscle today. */
  AI_AVOID: 60,
} as const;

/** Manual avatar taps. Sore sits above AI_AVOID; recovered sits under FRESH_MAX. */
export const TAP_FATIGUE = {
  SORE: 92,
  RECOVERED: 12,
} as const;

export type FatigueTier = "fresh" | "moderate" | "high";

export function fatigueTier(fatigueLevel: number): FatigueTier {
  if (fatigueLevel > FATIGUE.HEATMAP) return "high";
  if (fatigueLevel > FATIGUE.FRESH_MAX) return "moderate";
  return "fresh";
}

/**
 * Fatigue is stored as a point-in-time reading, not a live value, so it has to
 * be aged forward whenever we read it. Recovery is modelled as linear drain
 * over the muscle's `fullRecoveryHours`: a fully cooked quad (84h) sheds about
 * 1.2 fatigue points per hour, while forearms (36h) shed nearly 2.8.
 *
 * Linear rather than exponential on purpose — it hits zero at a predictable
 * time, which makes "your chest is ready again tomorrow" honest.
 */
export function decayedFatigue(
  fatigueLevel: number,
  lastUpdated: string,
  muscle: MuscleGroup,
  now: Date = new Date(),
): number {
  const elapsedMs = now.getTime() - new Date(lastUpdated).getTime();
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) {
    return clampFatigue(fatigueLevel);
  }

  const elapsedHours = elapsedMs / 3_600_000;
  const pointsPerHour = 100 / MUSCLE_META[muscle].fullRecoveryHours;

  return clampFatigue(fatigueLevel - elapsedHours * pointsPerHour);
}

/** Applies {@link decayedFatigue} to a row read straight from the database. */
export function withDecayedFatigue(
  state: MuscleState,
  now: Date = new Date(),
): MuscleState {
  return {
    ...state,
    fatigue_level: decayedFatigue(
      state.fatigue_level,
      state.last_updated,
      state.muscle_group,
      now,
    ),
  };
}

/** Hours until this muscle drops back under the heatmap threshold. */
export function hoursUntilRecovered(
  state: MuscleState,
  now: Date = new Date(),
): number {
  const current = decayedFatigue(
    state.fatigue_level,
    state.last_updated,
    state.muscle_group,
    now,
  );
  if (current <= FATIGUE.HEATMAP) return 0;

  const pointsPerHour = 100 / MUSCLE_META[state.muscle_group].fullRecoveryHours;
  return (current - FATIGUE.HEATMAP) / pointsPerHour;
}

export function clampFatigue(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

export function clampGrowth(value: number): number {
  if (Number.isNaN(value)) return 1;
  return Math.min(3, Math.max(0.5, value));
}
