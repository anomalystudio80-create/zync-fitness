import { FACE_DRAWN, FACE_MUSCLES, type BodyFacing } from "@/lib/bodyMap";
import { parseDateString } from "@/lib/calendar";
import { FATIGUE } from "@/lib/fatigue";
import { muscleCredits } from "@/lib/muscleIntelligence/credit";
import { isSetType } from "@/lib/muscleIntelligence/evidence";
import { resolveExerciseKey, resolveIdentity } from "@/lib/muscleIntelligence/identity";
import { muscleLabel, type MuscleGroup } from "@/lib/muscles";
import { exerciseTonnage } from "@/lib/progress";
import { estimateWorkoutDuration } from "@/lib/sessionDuration";
import { kgToLbs, roundUnit, type WeightUnit } from "@/lib/units";
import type { MuscleStateMap } from "@/services/database";
import type { WorkoutExercise, WorkoutWithExercises } from "@/types/database";

/** Story-card branding. Copy stays English on the PNG. */
export const SHARE_BRAND = {
  wordmark: "ZYNC",
  tagline: "Zync · AI Fitness Coach",
  domain: "zyncprotocol.com",
} as const;

/** Capture target for Instagram / TikTok Stories. */
export const STORY_SIZE = { width: 1080, height: 1920, ratio: 9 / 16 } as const;

/** Session load painted onto the Body Map (fatigue wins over a target pin). */
export const SHARE_ACTIVATION_FATIGUE = FATIGUE.AI_AVOID + 12;

export type ShareSetLike = {
  workout_exercise_id: string;
  reps?: number | null;
  weight_kg?: number | null;
  set_type?: string | null;
};

export type ShareMuscleActivation = {
  muscle: MuscleGroup;
  label: string;
  units: number;
  facing: BodyFacing | "both";
};

export type SharePrKind = "weight" | "e1rm";

export type SharePrBadge = {
  exerciseName: string;
  kind: SharePrKind;
  weightKg: number;
  reps: number;
  e1rmKg: number;
  /** Ready-to-render. Empty weight numbers when `showWeights` is false. */
  label: string;
};

export type WorkoutShareCardData = {
  title: string;
  formattedDate: string;
  durationMin: number;
  volumeKg: number;
  volumeLabel: string;
  completedSets: number;
  exerciseCount: number;
  unit: WeightUnit;
  showWeights: boolean;
  activations: ShareMuscleActivation[];
  frontMuscles: MuscleGroup[];
  backMuscles: MuscleGroup[];
  topMuscles: ShareMuscleActivation[];
  /** Body Map paint: trained groups glow; others stay dark. */
  states: Partial<MuscleStateMap>;
  targeted: MuscleGroup[];
  mapFacing: BodyFacing | "both";
  prs: SharePrBadge[];
  brand: typeof SHARE_BRAND;
  empty: boolean;
};

export type BuildWorkoutShareCardInput = {
  workout: WorkoutWithExercises;
  /** Split / routine day name shown on Today. */
  title?: string | null;
  sets?: readonly ShareSetLike[];
  priorWorkouts?: readonly WorkoutWithExercises[];
  priorSets?: readonly ShareSetLike[];
  unit?: WeightUnit;
  showWeights?: boolean;
  locale?: string;
};

export function e1rmKg(weightKg: number, reps: number): number {
  if (!(weightKg > 0) || !(reps > 0)) return 0;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}

export function isShareWorkingSet(set: ShareSetLike): boolean {
  if (set.set_type != null && isSetType(set.set_type) && set.set_type !== "working") {
    return false;
  }
  const reps = set.reps ?? 0;
  return Number.isFinite(reps) && reps > 0;
}

export function formatShareWeight(kg: number, unit: WeightUnit): string {
  if (!(kg > 0)) return "";
  if (unit === "lbs") {
    const lbs = roundUnit(kgToLbs(kg), kg >= 20 ? 0 : 1);
    const n = Number.isInteger(lbs) ? String(lbs) : String(lbs);
    return `${n} lb`;
  }
  const rounded = roundUnit(kg, kg >= 20 ? 0 : 1);
  const n = Number.isInteger(rounded) ? String(rounded) : String(rounded);
  return `${n} kg`;
}

export function formatShareVolume(kg: number, unit: WeightUnit): string {
  if (!(kg > 0)) return "0";
  if (unit === "lbs") {
    const lbs = Math.round(kgToLbs(kg));
    return `${lbs.toLocaleString("es-419")} lb`;
  }
  return `${Math.round(kg).toLocaleString("es-419")} kg`;
}

export function formatShareDate(date: string, locale = "es-419"): string {
  return parseDateString(date).toLocaleDateString(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

export function prBadgeLabel(input: {
  exerciseName: string;
  weightKg: number;
  reps: number;
  unit: WeightUnit;
  showWeights: boolean;
}): string {
  if (!input.showWeights) return `PR · ${input.exerciseName}`;
  const load = formatShareWeight(input.weightKg, input.unit);
  return `PR · ${input.exerciseName} ${load} × ${input.reps}`;
}

export function buildWorkoutShareCard(input: BuildWorkoutShareCardInput): WorkoutShareCardData {
  const unit = input.unit === "lbs" ? "lbs" : "kg";
  const showWeights = input.showWeights !== false;
  const workout = input.workout;
  const sets = input.sets ?? [];
  const title =
    (input.title && input.title.trim()) ||
    (workout.type === "Active Recovery" ? "Active Recovery" : workout.exercises[0]?.exercise_name) ||
    "Session";

  const byExercise = groupSets(sets);
  const lifts = countableLifts(workout.exercises, byExercise);
  const empty = lifts.length === 0;

  const completedSets = lifts.reduce((sum, lift) => sum + lift.setCount, 0);
  const volumeKg = Math.round(lifts.reduce((sum, lift) => sum + lift.volumeKg, 0));
  const durationMin = empty ? 0 : estimateWorkoutDuration(workout.exercises).minutes;

  const activations = activationsFromLifts(lifts);
  const frontMuscles = activations
    .map((row) => row.muscle)
    .filter((muscle) => FACE_DRAWN.front.includes(muscle));
  const backMuscles = activations
    .map((row) => row.muscle)
    .filter((muscle) => FACE_DRAWN.back.includes(muscle));
  const targeted = activations.map((row) => row.muscle);
  const states = activationStates(targeted);
  const mapFacing = facingForTrained(targeted);

  const prs = empty
    ? []
    : detectSessionPrs({
        lifts,
        priorWorkouts: input.priorWorkouts ?? [],
        priorSets: input.priorSets ?? [],
        unit,
        showWeights,
      });

  return {
    title,
    formattedDate: formatShareDate(workout.date, input.locale),
    durationMin,
    volumeKg,
    volumeLabel: showWeights ? formatShareVolume(volumeKg, unit) : "",
    completedSets,
    exerciseCount: lifts.length,
    unit,
    showWeights,
    activations,
    frontMuscles: unique(frontMuscles),
    backMuscles: unique(backMuscles),
    topMuscles: activations.slice(0, 3),
    states,
    targeted,
    mapFacing,
    prs,
    brand: SHARE_BRAND,
    empty,
  };
}

type CountedLift = {
  id: string;
  name: string;
  setCount: number;
  volumeKg: number;
  bestWeightKg: number;
  bestReps: number;
  bestE1rmKg: number;
  primaryMuscle: WorkoutExercise["primaryMuscle"];
  storedMuscles: WorkoutExercise["target_muscles"];
};

function countableLifts(
  exercises: readonly WorkoutExercise[],
  byExercise: Map<string, ShareSetLike[]>,
): CountedLift[] {
  const lifts: CountedLift[] = [];
  for (const exercise of exercises) {
    const logged = (byExercise.get(exercise.id) ?? []).filter(isShareWorkingSet);
    if (logged.length > 0) {
      let volumeKg = 0;
      let bestWeightKg = 0;
      let bestReps = 0;
      let bestE1rmKg = 0;
      for (const set of logged) {
        const reps = set.reps ?? 0;
        const weight = set.weight_kg ?? 0;
        if (weight > 0 && reps > 0) volumeKg += weight * reps;
        const e1rm = e1rmKg(weight, reps);
        if (weight > bestWeightKg || (weight === bestWeightKg && e1rm > bestE1rmKg)) {
          bestWeightKg = weight;
          bestReps = reps;
          bestE1rmKg = e1rm;
        } else if (e1rm > bestE1rmKg) {
          bestE1rmKg = e1rm;
          if (weight > 0) {
            bestWeightKg = weight;
            bestReps = reps;
          }
        }
      }
      lifts.push({
        id: exercise.id,
        name: exercise.exercise_name,
        setCount: logged.length,
        volumeKg,
        bestWeightKg,
        bestReps,
        bestE1rmKg,
        primaryMuscle: exercise.primaryMuscle,
        storedMuscles: exercise.target_muscles,
      });
      continue;
    }

    const summarySets = exercise.sets ?? 0;
    const summaryReps = exercise.reps ?? 0;
    if (summarySets <= 0) continue;
    const weight = exercise.weight_used ?? 0;
    lifts.push({
      id: exercise.id,
      name: exercise.exercise_name,
      setCount: summarySets,
      volumeKg: exerciseTonnage(exercise),
      bestWeightKg: weight,
      bestReps: summaryReps,
      bestE1rmKg: e1rmKg(weight, summaryReps),
      primaryMuscle: exercise.primaryMuscle,
      storedMuscles: exercise.target_muscles,
    });
  }
  return lifts;
}

function activationsFromLifts(lifts: readonly CountedLift[]): ShareMuscleActivation[] {
  const tally = new Map<MuscleGroup, number>();
  for (const lift of lifts) {
    const identity = resolveIdentity({
      name: lift.name,
      storedMuscles: lift.storedMuscles,
      primaryMuscle: lift.primaryMuscle,
      weightKg: lift.bestWeightKg > 0 ? lift.bestWeightKg : null,
    });
    for (const credit of muscleCredits(lift.setCount, identity)) {
      tally.set(credit.muscle, (tally.get(credit.muscle) ?? 0) + credit.units);
    }
  }
  return [...tally.entries()]
    .map(([muscle, units]) => ({
      muscle,
      label: muscleLabel(muscle),
      units: roundUnit(units, 1),
      facing: facingOfMuscle(muscle),
    }))
    .sort((a, b) => b.units - a.units || a.muscle.localeCompare(b.muscle));
}

function facingOfMuscle(muscle: MuscleGroup): BodyFacing | "both" {
  const front = FACE_MUSCLES.front.includes(muscle);
  const back = FACE_MUSCLES.back.includes(muscle);
  if (front && back) return "both";
  if (back) return "back";
  return "front";
}

function facingForTrained(muscles: readonly MuscleGroup[]): BodyFacing | "both" {
  if (muscles.length === 0) return "both";
  const frontOnly = muscles.every((muscle) => FACE_DRAWN.front.includes(muscle) && !uniqueToBack(muscle));
  const backOnly = muscles.every((muscle) => FACE_DRAWN.back.includes(muscle) && !uniqueToFront(muscle));
  if (frontOnly && !backOnly) return "front";
  if (backOnly && !frontOnly) return "back";
  return "both";
}

function uniqueToFront(muscle: MuscleGroup): boolean {
  return FACE_DRAWN.front.includes(muscle) && !FACE_DRAWN.back.includes(muscle);
}

function uniqueToBack(muscle: MuscleGroup): boolean {
  return FACE_DRAWN.back.includes(muscle) && !FACE_DRAWN.front.includes(muscle);
}

function activationStates(muscles: readonly MuscleGroup[]): Partial<MuscleStateMap> {
  const stamp = "1970-01-01T00:00:00.000Z";
  const states: Partial<MuscleStateMap> = {};
  for (const muscle of muscles) {
    states[muscle] = {
      id: muscle,
      user_id: "share",
      muscle_group: muscle,
      fatigue_level: SHARE_ACTIVATION_FATIGUE,
      growth_level: 1,
      last_updated: stamp,
    };
  }
  return states;
}

function detectSessionPrs(input: {
  lifts: readonly CountedLift[];
  priorWorkouts: readonly WorkoutWithExercises[];
  priorSets: readonly ShareSetLike[];
  unit: WeightUnit;
  showWeights: boolean;
}): SharePrBadge[] {
  const priors = priorBests(input.priorWorkouts, input.priorSets);
  const badges: SharePrBadge[] = [];
  for (const lift of input.lifts) {
    if (!(lift.bestWeightKg > 0) || !(lift.bestReps > 0)) continue;
    const key = resolveExerciseKey(lift.name);
    const prior = priors.get(key);
    if (!prior) continue;
    const weightPr = lift.bestWeightKg > prior.weightKg;
    const e1rmPr = lift.bestE1rmKg > prior.e1rmKg + 0.05;
    if (!weightPr && !e1rmPr) continue;
    const kind: SharePrKind = weightPr ? "weight" : "e1rm";
    badges.push({
      exerciseName: lift.name,
      kind,
      weightKg: lift.bestWeightKg,
      reps: lift.bestReps,
      e1rmKg: lift.bestE1rmKg,
      label: prBadgeLabel({
        exerciseName: lift.name,
        weightKg: lift.bestWeightKg,
        reps: lift.bestReps,
        unit: input.unit,
        showWeights: input.showWeights,
      }),
    });
  }
  return badges;
}

function priorBests(
  workouts: readonly WorkoutWithExercises[],
  sets: readonly ShareSetLike[],
): Map<string, { weightKg: number; e1rmKg: number }> {
  const byExercise = groupSets(sets);
  const bests = new Map<string, { weightKg: number; e1rmKg: number }>();
  const bump = (key: string, weightKg: number, reps: number) => {
    if (!(weightKg > 0) || !(reps > 0)) return;
    const current = bests.get(key) ?? { weightKg: 0, e1rmKg: 0 };
    bests.set(key, {
      weightKg: Math.max(current.weightKg, weightKg),
      e1rmKg: Math.max(current.e1rmKg, e1rmKg(weightKg, reps)),
    });
  };

  for (const workout of workouts) {
    if (workout.status !== "Completed") continue;
    for (const exercise of workout.exercises) {
      const key = resolveExerciseKey(exercise.exercise_name);
      const logged = (byExercise.get(exercise.id) ?? []).filter(isShareWorkingSet);
      if (logged.length > 0) {
        for (const set of logged) bump(key, set.weight_kg ?? 0, set.reps ?? 0);
        continue;
      }
      bump(key, exercise.weight_used ?? 0, exercise.reps ?? 0);
    }
  }
  return bests;
}

function groupSets(sets: readonly ShareSetLike[]): Map<string, ShareSetLike[]> {
  const map = new Map<string, ShareSetLike[]>();
  for (const set of sets) {
    const list = map.get(set.workout_exercise_id) ?? [];
    list.push(set);
    map.set(set.workout_exercise_id, list);
  }
  return map;
}

function unique<T>(values: readonly T[]): T[] {
  return [...new Set(values)];
}
