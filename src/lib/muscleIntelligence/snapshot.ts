import { recoveryBand } from "@/lib/bodyMap";
import { FATIGUE } from "@/lib/fatigue";
import { MUSCLE_GROUPS, MUSCLE_META, type MuscleGroup } from "@/lib/muscles";
import { RULE_SET_VERSION, SNAPSHOT_SCHEMA_VERSION } from "@/lib/muscleIntelligence/versions";
import { engineFlags } from "@/lib/muscleIntelligence/flags";
import {
  instanceBundles,
  volumeForLocalWeek,
  volumeTrailing7d,
} from "@/lib/muscleIntelligence/volume";
import { localDateInZone, resolveTimezone, weekBounds } from "@/lib/muscleIntelligence/weeks";
import { lastExposures, nextTarget, parseRepRange, type Exposure } from "@/lib/muscleIntelligence/progression";
import { completedWorkoutIds } from "@/lib/muscleIntelligence/ledger";
import { isCompletedVolumeSet } from "@/lib/muscleIntelligence/evidence";
import type {
  ExerciseProgression,
  LedgerEvent,
  MuscleIntelligenceMuscle,
  MuscleIntelligenceSnapshot,
} from "@/lib/muscleIntelligence/types";
import { eventsFromWorkouts, type SetLike } from "@/lib/muscleIntelligence/fromWorkouts";
import { eventsFromPersistedOrWorkouts } from "@/lib/muscleIntelligence/writeProtocol";
import type {
  DateString,
  ExperienceLevel,
  MuscleState,
  Objective,
  WorkoutExercise,
  WorkoutWithExercises,
} from "@/types/database";

export type SnapshotInput = {
  events: readonly LedgerEvent[];
  states?: readonly MuscleState[];
  workouts?: readonly WorkoutWithExercises[];
  now?: Date;
  timezone?: string;
  objective?: Objective | null;
  experience?: ExperienceLevel | null;
};

export function intelligenceFromLogs(input: {
  userId: string;
  workouts: readonly WorkoutWithExercises[];
  sets?: readonly SetLike[];
  persistedEvents?: readonly LedgerEvent[];
  states?: readonly MuscleState[];
  now?: Date;
  timezone?: string;
  objective?: Objective | null;
  experience?: ExperienceLevel | null;
}): MuscleIntelligenceSnapshot {
  const now = input.now ?? new Date();
  const adapt = {
    userId: input.userId,
    timezone: input.timezone,
    asOf: now,
  };
  const events =
    input.persistedEvents != null && input.persistedEvents.length > 0
      ? eventsFromPersistedOrWorkouts(
          input.workouts,
          input.sets ?? [],
          input.persistedEvents,
          adapt,
        )
      : eventsFromWorkouts(input.workouts, input.sets ?? [], adapt);
  return buildMuscleIntelligence({
    events,
    states: input.states,
    workouts: input.workouts,
    now,
    timezone: input.timezone,
    objective: input.objective,
    experience: input.experience,
  });
}

function hoursUntilReady(fatigue: number, muscle: MuscleGroup): number {
  if (fatigue <= FATIGUE.FRESH_MAX) return 0;
  const pointsPerHour = 100 / MUSCLE_META[muscle].fullRecoveryHours;
  return Math.round(((fatigue - FATIGUE.FRESH_MAX) / pointsPerHour) * 10) / 10;
}

function fatigueOf(
  states: readonly MuscleState[] | undefined,
  muscle: MuscleGroup,
): { fatigue: number; growth: number } {
  const row = states?.find((state) => state.muscle_group === muscle);
  return {
    fatigue: row?.fatigue_level ?? 0,
    growth: row?.growth_level ?? 1,
  };
}

function plannedRange(exercise: WorkoutExercise | undefined): ReturnType<typeof parseRepRange> {
  if (!exercise) return null;
  return parseRepRange(exercise.reps);
}

/**
 * Single source of truth for Body Map intelligence + Coach. Pure: same
 * events + same `as of` + same `ruleset_version` → byte-identical JSON.
 */
export function buildMuscleIntelligence(
  input: SnapshotInput,
): MuscleIntelligenceSnapshot {
  const tz = resolveTimezone(input.timezone);
  const timezone = tz.timezone;
  const now = input.now ?? new Date();
  const asOf = now.toISOString();
  const localDate = localDateInZone(now, timezone);
  const week = weekBounds(localDate);
  const experience = input.experience ?? null;
  const volumeWeek = volumeForLocalWeek(input.events, localDate, experience, now);
  const volume7 = volumeTrailing7d(input.events, localDate, experience, now);
  const volumeByMuscle = new Map(volume7.map((row) => [row.muscle_group, row]));
  const weekByMuscle = new Map(volumeWeek.map((row) => [row.muscle_group, row]));

  const muscles: MuscleIntelligenceMuscle[] = MUSCLE_GROUPS.map((muscle) => {
    const { fatigue, growth } = fatigueOf(input.states, muscle);
    const band = recoveryBand(fatigue);
    const vol = volumeByMuscle.get(muscle)!;
    return {
      muscle_group: muscle,
      fatigue_level: Math.round(fatigue),
      body_map_band: band,
      hours_until_ready: hoursUntilReady(fatigue, muscle),
      effective_sets_7d: vol.effective_sets,
      volume_status: vol.volume_status,
      landmarks: vol.landmarks,
      volume_warning: band === "ready" && vol.volume_status === "over_mrv",
      lagging: vol.lagging || (weekByMuscle.get(muscle)?.lagging ?? false),
      growth_level: Number(growth.toFixed(2)),
    };
  });

  const exercisesById = new Map<string, WorkoutExercise>();
  for (const workout of input.workouts ?? []) {
    for (const exercise of workout.exercises) exercisesById.set(exercise.id, exercise);
  }

  const byKey = new Map<string, Exposure[]>();
  for (const bundle of instanceBundles(input.events, now)) {
    const exercise = exercisesById.get(bundle.instanceId);
    const exposure: Exposure = {
      workoutId: bundle.workoutId,
      localDate: bundle.localDate,
      identity: bundle.identity,
      sets: bundle.sets,
      plannedSets: exercise?.sets,
      plannedReps: exercise?.reps,
      plannedRange: plannedRange(exercise),
    };
    const list = byKey.get(bundle.identity.exercise_key) ?? [];
    list.push(exposure);
    byKey.set(bundle.identity.exercise_key, list);
  }

  const exercises: ExerciseProgression[] = [];
  for (const [exerciseKey, exposures] of byKey) {
    const pair = lastExposures(exposures);
    if (!pair) continue;
    const { current, previous } = pair;
    const next = nextTarget({ current, previous });
    const lastSet = current.sets.filter(isCompletedVolumeSet);
    exercises.push({
      exercise_instance_id: current.sets[0]?.payload.exercise_instance_id ?? current.workoutId,
      exercise_key: exerciseKey,
      exercise_name: current.sets[0]?.payload.exercise_name ?? exerciseKey,
      exercise_class: current.identity.exercise_class,
      laterality: current.identity.laterality,
      load_convention: current.identity.load_convention,
      rep_range: current.plannedRange ?? parseRepRange(current.plannedReps) ?? { min: 0, max: 0 },
      last_exposure:
        lastSet.length > 0
          ? {
              local_date: current.localDate,
              workout_id: current.workoutId,
              working_sets: lastSet.map((set) => ({
                set_index: set.payload.set_index,
                side: set.payload.side,
                reps: set.payload.reps,
                weight_kg: set.payload.weight_kg,
                rir: set.payload.effort.kind === "rir" ? set.payload.effort.value : null,
              })),
            }
          : null,
      next_target: next,
      flags: next.explain.rationale_code === "M-STALL-01" ? ["stall"] : [],
    });
  }
  exercises.sort((a, b) => a.exercise_key.localeCompare(b.exercise_key));

  const completed = completedWorkoutIds(input.events, now);
  const from14 = shiftDate(localDate, -13);
  const from7 = shiftDate(localDate, -6);
  let completed14 = 0;
  let rest7 = 0;
  const trainingDates = new Set<DateString>();
  for (const event of input.events) {
    if (event.event_type !== "workout_completed") continue;
    if (!completed.has(event.payload.workout_id)) continue;
    if (event.local_date >= from14 && event.local_date <= localDate) {
      if (event.payload.type === "Workout") {
        completed14 += 1;
        trainingDates.add(event.local_date);
      }
    }
    if (
      event.local_date >= from7 &&
      event.local_date <= localDate &&
      event.payload.type === "Active Recovery"
    ) {
      rest7 += 1;
    }
  }

  const lastWorkoutDate =
    [...trainingDates].sort().at(-1) ??
    (input.workouts ?? [])
      .filter((workout) => workout.status === "Completed" && workout.type === "Workout")
      .map((workout) => workout.date)
      .sort()
      .at(-1) ??
    null;

  const cookedOrLoaded = muscles.filter(
    (muscle) => muscle.body_map_band === "cooked" || muscle.body_map_band === "loaded",
  ).length;

  const exposures = [...byKey.values()].flat();
  const recommendations = engineFlags({
    onDate: localDate,
    events: input.events,
    volume: volume7,
    cookedOrLoaded,
    exposures,
    lastWorkoutDate,
  });

  return {
    schema_version: SNAPSHOT_SCHEMA_VERSION,
    ruleset_version: RULE_SET_VERSION,
    as_of: asOf,
    local_date: localDate,
    timezone,
    timezone_fallback: tz.timezone_fallback,
    week,
    profile: {
      objective: input.objective ?? null,
      experience,
    },
    muscles,
    volume: volumeWeek,
    exercises,
    adherence: {
      planned_sessions_14d: Math.max(
        completed14,
        (input.workouts ?? []).filter(
          (workout) => workout.date >= from14 && workout.date <= localDate,
        ).length,
      ),
      completed_sessions_14d: completed14,
      missed_sessions_7d: 0,
      planned_rest_days_7d: rest7,
    },
    recommendations,
    coach_rules: {
      numbers_source: "engine_only",
      may_change_routine_without_confirmation: false,
      may_write_completion_ledger: false,
    },
  };
}

function shiftDate(value: DateString, days: number): DateString {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Stable JSON for determinism tests (S2). */
export function snapshotJson(snapshot: MuscleIntelligenceSnapshot): string {
  return `${JSON.stringify(snapshot, replacer)}\n`;
}

function replacer(_key: string, value: unknown): unknown {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as object).sort()) {
      sorted[key] = (value as Record<string, unknown>)[key];
    }
    return sorted;
  }
  return value;
}

