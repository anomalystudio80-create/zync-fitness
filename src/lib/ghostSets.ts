import {
  clampExerciseValue,
  EXERCISE_LIMITS,
  isTimedExercise,
  type ExerciseLog,
} from "@/lib/exerciseLog";
import { playerConfirmFields, playerSetTypeOf } from "@/lib/setCapture";
import type { SetType } from "@/lib/muscleIntelligence/types";
import type {
  WorkoutExercise,
  WorkoutSetDraft,
  WorkoutSetSide,
  WorkoutSetType,
  WorkoutSetValueOrigin,
  WorkoutWithExercises,
} from "@/types/database";

export type GhostLoad = {
  reps: number | null;
  weightKg: number | null;
};

export type SetDraft = {
  reps: number | null;
  weightKg: number | null;
  confirmed: boolean;
  /** Player default is `working`. One-tap toggle to `warmup`. */
  set_type?: SetType | WorkoutSetType | null;
  /** Optional RIR 0–5. Null when omitted — never fabricated. */
  rir?: number | null;
  /** Unilateral L/R. Null on bilateral; `unknown` if the athlete skipped. */
  side?: WorkoutSetSide | null;
  /**
   * Planned 1-based index. Left and right of the same planned set share
   * this value. Defaults to array position + 1 when omitted.
   */
  set_index?: number;
  value_origin?: WorkoutSetValueOrigin | null;
  confirmed_by?: string | null;
};

/**
 * Most recent completed log for this lift, read from the persisted workout
 * history (AsyncStorage in mock mode). Today's pending row is skipped so a
 * queued session cannot ghost itself.
 */
export function lastLoggedLoad(
  history: WorkoutWithExercises[],
  exerciseName: string,
  currentWorkoutId: string,
): GhostLoad | null {
  const needle = exerciseName.trim().toLowerCase();
  if (!needle) return null;

  for (const workout of history) {
    if (workout.id === currentWorkoutId) continue;
    if (workout.status !== "Completed") continue;
    const match = workout.exercises.find(
      (exercise) => exercise.exercise_name.trim().toLowerCase() === needle,
    );
    if (!match) continue;
    if ((match.reps ?? 0) <= 0 && (match.weight_used ?? 0) <= 0) continue;
    return { reps: match.reps, weightKg: match.weight_used };
  }
  return null;
}

export function ghostForExercise(
  exercise: WorkoutExercise,
  history: WorkoutWithExercises[],
  currentWorkoutId: string,
): GhostLoad {
  const logged = lastLoggedLoad(history, exercise.exercise_name, currentWorkoutId);
  return {
    reps: logged?.reps ?? exercise.reps,
    weightKg: logged?.weightKg ?? exercise.weight_used,
  };
}

export function plannedSetCount(exercise: WorkoutExercise): number {
  const planned = exercise.sets ?? 0;
  return Math.min(EXERCISE_LIMITS.sets.max, Math.max(1, planned || 3));
}

export function emptySets(count: number): SetDraft[] {
  return Array.from({ length: count }, () => ({
    reps: null,
    weightKg: null,
    confirmed: false,
    set_type: "working",
  }));
}

export function valueOriginForConfirm(set: SetDraft, ghost: GhostLoad): WorkoutSetValueOrigin {
  const hadReps = set.reps != null;
  const hadWeight = set.weightKg != null;
  if (!hadReps && !hadWeight) return "accepted_prefill";
  const changedGhost =
    (ghost.reps != null && set.reps != null && set.reps !== ghost.reps) ||
    (ghost.weightKg != null && set.weightKg != null && set.weightKg !== ghost.weightKg);
  if (changedGhost || set.value_origin === "edited") return "edited";
  return "typed";
}

export function confirmSet(set: SetDraft, ghost: GhostLoad): SetDraft {
  const next: SetDraft = {
    reps: set.reps ?? ghost.reps,
    weightKg: set.weightKg ?? ghost.weightKg,
    confirmed: true,
    set_type: playerSetTypeOf(set.set_type),
    value_origin: valueOriginForConfirm(set, ghost),
    confirmed_by: set.confirmed_by ?? "player",
  };
  if (set.rir != null) next.rir = set.rir;
  if (set.side != null) next.side = set.side;
  return next;
}

/**
 * Confirmed sets to persist on `workout_sets`. Unconfirmed rows are dropped.
 * `set_index` is 1-based planned order (gaps remain if a set is skipped).
 * Left and right of the same planned set share `set_index` and stay distinct
 * via `side` (`UNIQUE (workout_exercise_id, set_index, COALESCE(side, ''))`).
 * Player rows always carry `set_type`, `source = player`, and confirmation
 * evidence. RIR and side stay null unless the runner filled them (PRIN-11).
 */
export function confirmedSetsForExercise(
  exercise: { id: string; exercise_name: string } | string,
  sets: SetDraft[],
  capturedAt?: string,
): WorkoutSetDraft[] {
  const id = typeof exercise === "string" ? exercise : exercise.id;
  const name = typeof exercise === "string" ? "" : exercise.exercise_name;
  const stamp = capturedAt ?? new Date().toISOString();
  return sets.flatMap((set, index) => {
    if (!set.confirmed) return [];
    const confirm = playerConfirmFields({
      exerciseName: name,
      setType: set.set_type,
      rir: set.rir,
      side: set.side,
      capturedAt: stamp,
      valueOrigin: set.value_origin ?? null,
      confirmedBy: set.confirmed_by ?? "player",
    });
    return [
      {
        workout_exercise_id: id,
        set_index: set.set_index ?? index + 1,
        reps: clampExerciseValue(set.reps, EXERCISE_LIMITS.reps),
        weight_kg: clampExerciseValue(set.weightKg, EXERCISE_LIMITS.weight, 1),
        ...confirm,
      },
    ];
  });
}

export function collectConfirmedSets(
  exercises: readonly { id: string; exercise_name?: string }[],
  setsByExercise: Record<string, SetDraft[]>,
  capturedAt?: string,
): WorkoutSetDraft[] {
  const stamp = capturedAt ?? new Date().toISOString();
  return exercises.flatMap((exercise) =>
    confirmedSetsForExercise(
      { id: exercise.id, exercise_name: exercise.exercise_name ?? "" },
      setsByExercise[exercise.id] ?? [],
      stamp,
    ),
  );
}

/** Skipped lift or timer: zero completed volume, never a ghosted prescription. */
export function skippedExerciseLog(exercise: WorkoutExercise): ExerciseLog {
  return {
    id: exercise.id,
    sets: 0,
    reps: null,
    weight_used: null,
    time_minutes: isTimedExercise(exercise) ? 0 : null,
  };
}

/** Collapse per-set checkmarks into the exercise row the database stores. */
export function foldConfirmedSets(
  exercise: WorkoutExercise,
  sets: SetDraft[],
  ghost: GhostLoad,
): ExerciseLog {
  const done = sets.filter((set) => set.confirmed);
  if (done.length === 0) return skippedExerciseLog(exercise);

  const last = done[done.length - 1];
  const reps = last?.reps ?? ghost.reps ?? exercise.reps;
  const weight = last?.weightKg ?? ghost.weightKg ?? exercise.weight_used;

  return {
    id: exercise.id,
    sets: clampExerciseValue(done.length, EXERCISE_LIMITS.sets),
    reps: clampExerciseValue(reps, EXERCISE_LIMITS.reps),
    weight_used: clampExerciseValue(weight, EXERCISE_LIMITS.weight, 1),
    time_minutes: clampExerciseValue(exercise.time_minutes, EXERCISE_LIMITS.time),
  };
}

/**
 * Finish logs: skipped lifts and unstarted timers stay at 0 volume so
 * `confirm_workout_sets` and Muscle Intelligence never credit a ghosted plan.
 */
export function finishLogsForExercises(input: {
  exercises: readonly WorkoutExercise[];
  setsByExercise: Record<string, SetDraft[]>;
  ghosts: Record<string, GhostLoad>;
  timedLogs?: Record<string, ExerciseLog>;
  timedDone?: Record<string, boolean>;
}): ExerciseLog[] {
  return input.exercises.map((exercise) => {
    if (isTimedExercise(exercise)) {
      if (input.timedDone?.[exercise.id]) {
        return (
          input.timedLogs?.[exercise.id] ?? {
            id: exercise.id,
            sets: exercise.sets,
            reps: exercise.reps,
            weight_used: exercise.weight_used,
            time_minutes: exercise.time_minutes,
          }
        );
      }
      return skippedExerciseLog(exercise);
    }
    const ghost =
      input.ghosts[exercise.id] ??
      ({ reps: exercise.reps, weightKg: exercise.weight_used } satisfies GhostLoad);
    return foldConfirmedSets(
      exercise,
      input.setsByExercise[exercise.id] ?? emptySets(plannedSetCount(exercise)),
      ghost,
    );
  });
}
