import { formatWeight } from "@/lib/exerciseLog";
import { t } from "@/i18n";
import { MUSCLE_GROUPS, MUSCLE_META, muscleLabel, type MuscleGroup } from "@/lib/muscles";
import { kgToLbs, lbsToKg, roundUnit, type WeightUnit } from "@/lib/units";
import { muscleCredits, weightedCompletedUnits } from "@/lib/muscleIntelligence/credit";
import { isCompletedVolumeSet } from "@/lib/muscleIntelligence/evidence";
import type { LiveSet } from "@/lib/muscleIntelligence/ledger";
import {
  eventsFromWorkouts,
  type SetLike,
} from "@/lib/muscleIntelligence/fromWorkouts";
import { resolveExerciseKey } from "@/lib/muscleIntelligence/identity";
import { parseRepRange } from "@/lib/muscleIntelligence/progression";
import { eventsFromPersistedOrWorkouts } from "@/lib/muscleIntelligence/writeProtocol";
import {
  instanceBundles,
  volumeTrailing7d,
} from "@/lib/muscleIntelligence/volume";
import { localDateInZone, resolveTimezone } from "@/lib/muscleIntelligence/weeks";
import type { LedgerEvent } from "@/lib/muscleIntelligence/types";
import type {
  DateString,
  WorkoutWithExercises,
} from "@/types/database";

/**
 * Canonical hypertrophy groups the v2 insight strip and custom picker share.
 * Forearms stay on the body map (12 groups) but are not a weekly highlight.
 */
export const INSIGHT_MUSCLES = [
  "chest",
  "back",
  "lats",
  "shoulders",
  "biceps",
  "triceps",
  "quads",
  "hamstrings",
  "glutes",
  "calves",
  "core",
] as const satisfies readonly MuscleGroup[];

export type InsightMuscle = (typeof INSIGHT_MUSCLES)[number];

/** MEV–MAV weekly effective-set bands (hypertrophy). */
export type WeeklyVolumeBand = { low: number; high: number };

export const WEEKLY_VOLUME_BANDS: Record<MuscleGroup, WeeklyVolumeBand> = {
  chest: { low: 10, high: 18 },
  back: { low: 10, high: 18 },
  lats: { low: 10, high: 18 },
  quads: { low: 10, high: 18 },
  shoulders: { low: 8, high: 14 },
  hamstrings: { low: 8, high: 14 },
  glutes: { low: 8, high: 14 },
  biceps: { low: 6, high: 12 },
  triceps: { low: 6, high: 12 },
  calves: { low: 6, high: 12 },
  core: { low: 6, high: 12 },
  forearms: { low: 6, high: 12 },
};

export type VolumeBandStatus = "under" | "optimal" | "high";
export type RecoveryInsightState = "recovered" | "recovering" | "fatigued";

export type MuscleInsight = {
  muscle_group: MuscleGroup;
  effective_sets_7d: number;
  band: WeeklyVolumeBand;
  volume_status: VolumeBandStatus;
  recovery_score: number;
  recovery_state: RecoveryInsightState;
  hours_until_ready: number;
};

export type MuscleInsightsSnapshot = {
  as_of: string;
  local_date: DateString;
  timezone: string;
  muscles: MuscleInsight[];
  ready: MuscleGroup[];
  recovering: MuscleGroup[];
  undertrained: MuscleGroup[];
};

export type BeatLastSessionAction = "increase_load" | "add_rep";

export type BeatLastSessionCue = {
  action: BeatLastSessionAction;
  lastWeightKg: number | null;
  lastReps: number;
  targetWeightKg: number | null;
  targetReps: number;
  unit: WeightUnit;
  headline: string;
};

export type InsightsInput = {
  events: readonly LedgerEvent[];
  now?: Date;
  timezone?: string;
};

const FATIGUED_SCORE = 40;

export function weeklyBandFor(muscle: MuscleGroup): WeeklyVolumeBand {
  return WEEKLY_VOLUME_BANDS[muscle];
}

export function classifyWeeklyVolume(
  effectiveSets: number,
  band: WeeklyVolumeBand = { low: 10, high: 18 },
): VolumeBandStatus {
  if (effectiveSets < band.low) return "under";
  if (effectiveSets > band.high) return "high";
  return "optimal";
}

/**
 * Fatigue-weighted window from last session's effective sets.
 * 1 set → 24h, 8+ sets → 72h, scaled by muscle size and clamped to 24–72h.
 * 0 sets is never a window — callers treat that as recovered.
 */
export function recoveryWindowHours(
  lastSessionEffectiveSets: number,
  muscle: MuscleGroup,
): number {
  if (lastSessionEffectiveSets <= 0) return 0;
  const sets = Math.min(8, Math.max(1, lastSessionEffectiveSets));
  const volumeHours = 24 + ((sets - 1) / 7) * 48;
  const sizeScale = MUSCLE_META[muscle].fullRecoveryHours / 72;
  return round1(clamp(volumeHours * sizeScale, 24, 72));
}

export function recoveryFromStimulus(input: {
  hoursSince: number | null;
  lastSessionEffectiveSets: number;
  muscle: MuscleGroup;
}): { score: number; state: RecoveryInsightState; hours_until_ready: number } {
  if (input.lastSessionEffectiveSets <= 0 || input.hoursSince == null) {
    return { score: 100, state: "recovered", hours_until_ready: 0 };
  }
  const window = recoveryWindowHours(input.lastSessionEffectiveSets, input.muscle);
  if (window <= 0) {
    return { score: 100, state: "recovered", hours_until_ready: 0 };
  }
  const elapsed = Math.max(0, input.hoursSince);
  if (elapsed >= window) {
    return { score: 100, state: "recovered", hours_until_ready: 0 };
  }
  const score = Math.round(clamp((elapsed / window) * 100, 0, 99));
  const hoursUntil = round1(window - elapsed);
  const state: RecoveryInsightState = score < FATIGUED_SCORE ? "fatigued" : "recovering";
  return { score, state, hours_until_ready: hoursUntil };
}

export function insightsFromLogs(input: {
  userId: string;
  workouts: readonly WorkoutWithExercises[];
  sets?: readonly SetLike[];
  persistedEvents?: readonly LedgerEvent[];
  now?: Date;
  timezone?: string;
}): MuscleInsightsSnapshot {
  const now = input.now ?? new Date();
  const adapt = { userId: input.userId, timezone: input.timezone, asOf: now };
  const events =
    input.persistedEvents != null && input.persistedEvents.length > 0
      ? eventsFromPersistedOrWorkouts(
          input.workouts,
          input.sets ?? [],
          input.persistedEvents,
          adapt,
        )
      : eventsFromWorkouts(input.workouts, input.sets ?? [], adapt);
  return buildMuscleInsights({ events, now, timezone: input.timezone });
}

export function buildMuscleInsights(input: InsightsInput): MuscleInsightsSnapshot {
  const tz = resolveTimezone(input.timezone);
  const now = input.now ?? new Date();
  const localDate = localDateInZone(now, tz.timezone);
  const volume = volumeTrailing7d(input.events, localDate, null, now);
  const volumeByMuscle = new Map(volume.map((row) => [row.muscle_group, row]));
  const lastByMuscle = lastStimulusByMuscle(input.events, now);

  const muscles: MuscleInsight[] = MUSCLE_GROUPS.map((muscle) => {
    const vol = volumeByMuscle.get(muscle);
    const effective = vol?.effective_sets ?? 0;
    const band = weeklyBandFor(muscle);
    const last = lastByMuscle.get(muscle);
    const hoursSince =
      last != null ? (now.getTime() - last.at.getTime()) / 3_600_000 : null;
    const recovery = recoveryFromStimulus({
      hoursSince,
      lastSessionEffectiveSets: last?.sessionSets ?? 0,
      muscle,
    });
    return {
      muscle_group: muscle,
      effective_sets_7d: effective,
      band,
      volume_status: classifyWeeklyVolume(effective, band),
      recovery_score: recovery.score,
      recovery_state: recovery.state,
      hours_until_ready: recovery.hours_until_ready,
    };
  });

  const canonical = muscles.filter((row) =>
    (INSIGHT_MUSCLES as readonly MuscleGroup[]).includes(row.muscle_group),
  );

  return {
    as_of: now.toISOString(),
    local_date: localDate,
    timezone: tz.timezone,
    muscles,
    ready: canonical
      .filter((row) => row.recovery_state === "recovered")
      .map((row) => row.muscle_group),
    recovering: canonical
      .filter((row) => row.recovery_state !== "recovered")
      .map((row) => row.muscle_group),
    undertrained: topUndertrained(canonical),
  };
}

export function insightFor(
  snapshot: MuscleInsightsSnapshot | null | undefined,
  muscle: MuscleGroup,
): MuscleInsight | null {
  return snapshot?.muscles.find((row) => row.muscle_group === muscle) ?? null;
}

export function insightsForGroup(
  snapshot: MuscleInsightsSnapshot | null | undefined,
  muscles: readonly MuscleGroup[],
): MuscleInsight[] {
  if (!snapshot) return [];
  return muscles.flatMap((muscle) => {
    const row = insightFor(snapshot, muscle);
    return row ? [row] : [];
  });
}

export function formatVolumeLine(insight: MuscleInsight): string {
  return t("insights.volumeLine", {
    sets: formatSets(insight.effective_sets_7d),
    low: insight.band.low,
    high: insight.band.high,
    status: t(`insights.volume.${insight.volume_status}`),
  });
}

export function formatRecoveryLine(insight: MuscleInsight): string {
  const state = t(`insights.recovery.${insight.recovery_state}`);
  if (insight.recovery_state === "recovered") {
    return t("insights.recoveryReady", { state, score: insight.recovery_score });
  }
  const eta =
    insight.hours_until_ready < 1
      ? t("insights.readySoon")
      : t("insights.readyInHours", { count: Math.round(insight.hours_until_ready) });
  return t("insights.recoveryWait", { state, eta });
}

export function formatInsightNames(muscles: readonly MuscleGroup[]): string {
  return muscles.map((muscle) => muscleLabel(muscle)).join(" · ");
}

/**
 * Next-session cue from real prior completed working sets.
 * Returns null when there is no confirmed working-set history (never a ghost).
 */
export function beatLastSession(input: {
  exerciseName: string;
  workouts: readonly WorkoutWithExercises[];
  sets?: readonly SetLike[];
  currentWorkoutId?: string;
  unit?: WeightUnit;
  plannedReps?: number | string | null;
  userId?: string;
  timezone?: string;
  now?: Date;
}): BeatLastSessionCue | null {
  const workouts = input.workouts;
  if (workouts.length === 0 && (input.sets == null || input.sets.length === 0)) {
    return null;
  }
  const userId = input.userId ?? workouts[0]?.user_id ?? "insights";
  const now = input.now ?? new Date();
  const events = eventsFromWorkouts(workouts, input.sets ?? [], {
    userId,
    timezone: input.timezone,
    asOf: now,
  });
  const prior = priorWorkingSetsForLift({
    events,
    exerciseName: input.exerciseName,
    currentWorkoutId: input.currentWorkoutId,
    now,
  });
  if (!prior) return null;
  return progressionCueFromWorkingSets({
    sets: prior.map((set) => ({
      reps: set.payload.reps,
      weight_kg: set.payload.weight_kg,
      set_type: set.payload.set_type,
    })),
    plannedReps: input.plannedReps,
    unit: input.unit ?? "kg",
  });
}

export function progressionCueFromWorkingSets(input: {
  sets: readonly {
    reps: number | null;
    weight_kg: number | null;
    set_type?: string | null;
  }[];
  plannedReps?: number | string | null;
  unit?: WeightUnit;
}): BeatLastSessionCue | null {
  const working = input.sets.filter(
    (set) => set.set_type !== "warmup" && set.set_type !== "other" && (set.reps ?? 0) > 0,
  );
  if (working.length === 0) return null;

  const reps = working
    .map((set) => set.reps)
    .filter((value): value is number => value != null && value > 0);
  if (reps.length === 0) return null;

  const loads = working
    .map((set) => set.weight_kg)
    .filter((kg): kg is number => kg != null && kg > 0);
  const load = loads.length === 0 ? null : Math.max(...loads);
  const best = Math.max(...reps);
  const range = parseRepRange(input.plannedReps) ?? { min: Math.min(...reps), max: best + 2 };
  const unit = input.unit ?? "kg";
  const allAtTop = reps.every((value) => value >= range.max);

  if (allAtTop && load != null) {
    const bumped = bumpLoad(load, unit);
    return {
      action: "increase_load",
      lastWeightKg: load,
      lastReps: best,
      targetWeightKg: bumped.nextKg,
      targetReps: range.min,
      unit,
      headline: t("insights.beatLoad", { load: bumped.label, reps: range.min }),
    };
  }

  const nextReps = best + 1;
  const loadLabel = formatLoad(load, unit);
  return {
    action: "add_rep",
    lastWeightKg: load,
    lastReps: best,
    targetWeightKg: load,
    targetReps: nextReps,
    unit,
    headline: loadLabel
      ? t("insights.beatReps", { load: loadLabel, reps: nextReps })
      : t("insights.beatRepsOnly", { reps: nextReps }),
  };
}

type LastStimulus = { at: Date; sessionSets: number };

function lastStimulusByMuscle(
  events: readonly LedgerEvent[],
  asOf: Date,
): Map<MuscleGroup, LastStimulus> {
  const latest = new Map<MuscleGroup, LastStimulus>();
  for (const bundle of instanceBundles(events, asOf)) {
    const units = weightedCompletedUnits(bundle.sets, bundle.identity);
    if (units <= 0) continue;
    const atMs = latestCompletedAt(bundle.sets);
    if (atMs == null) continue;
    const at = new Date(atMs);
    for (const credit of muscleCredits(units, bundle.identity)) {
      if (credit.units <= 0) continue;
      const prev = latest.get(credit.muscle);
      if (!prev || at.getTime() > prev.at.getTime()) {
        latest.set(credit.muscle, { at, sessionSets: credit.units });
      }
    }
  }
  return latest;
}

function latestCompletedAt(sets: readonly LiveSet[]): number | null {
  let newest = Number.NEGATIVE_INFINITY;
  for (const set of sets) {
    if (!isCompletedVolumeSet(set)) continue;
    const stamp = set.payload.completion_evidence?.captured_at ?? set.recorded_at;
    const ms = Date.parse(stamp);
    if (Number.isFinite(ms)) newest = Math.max(newest, ms);
  }
  return Number.isFinite(newest) ? newest : null;
}

function priorWorkingSetsForLift(input: {
  events: readonly LedgerEvent[];
  exerciseName: string;
  currentWorkoutId?: string;
  now: Date;
}) {
  const key = resolveExerciseKey(input.exerciseName);
  const matching = instanceBundles(input.events, input.now).filter((bundle) => {
    if (input.currentWorkoutId && bundle.workoutId === input.currentWorkoutId) return false;
    const name = bundle.sets[0]?.payload.exercise_name ?? "";
    return bundle.identity.exercise_key === key || resolveExerciseKey(name) === key;
  });
  if (matching.length === 0) return null;
  matching.sort((a, b) =>
    a.localDate === b.localDate
      ? a.workoutId.localeCompare(b.workoutId)
      : a.localDate.localeCompare(b.localDate),
  );
  const last = matching[matching.length - 1]!;
  const working = last.sets.filter(isCompletedVolumeSet).filter((set) => (set.payload.reps ?? 0) > 0);
  return working.length > 0 ? working : null;
}

function topUndertrained(rows: readonly MuscleInsight[]): MuscleGroup[] {
  return [...rows]
    .filter((row) => row.volume_status === "under")
    .sort((a, b) => {
      const gapA = a.band.low - a.effective_sets_7d;
      const gapB = b.band.low - b.effective_sets_7d;
      return gapB - gapA || a.muscle_group.localeCompare(b.muscle_group);
    })
    .slice(0, 3)
    .map((row) => row.muscle_group);
}

function bumpLoad(kg: number, unit: WeightUnit): { nextKg: number; label: string } {
  if (unit === "lbs") {
    const lastLb = roundUnit(kgToLbs(kg), 0);
    const nextLb = lastLb + 5;
    return { nextKg: lbsToKg(nextLb), label: `${nextLb} lb` };
  }
  const nextKg = roundUnit(kg + 2.5, 1);
  return { nextKg, label: `${formatWeight(nextKg)} kg` };
}

function formatLoad(kg: number | null, unit: WeightUnit): string | null {
  if (kg == null || kg <= 0) return null;
  if (unit === "lbs") return `${roundUnit(kgToLbs(kg), 0)} lb`;
  return `${formatWeight(kg)} kg`;
}

function formatSets(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return String(Math.round(value * 10) / 10);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
