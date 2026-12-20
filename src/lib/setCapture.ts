import { clampExerciseValue } from "@/lib/exerciseLog";
import { isSetType } from "@/lib/muscleIntelligence/evidence";
import { isUnilateralExercise } from "@/lib/muscleIntelligence/identity";
import type { SetType } from "@/lib/muscleIntelligence/types";
import type {
  TimestampString,
  WorkoutSetConfirmationState,
  WorkoutSetDraft,
  WorkoutSetSide,
  WorkoutSetSource,
  WorkoutSetType,
} from "@/types/database";

/** Player capture is 0–5. Never fabricate a value when omitted. */
export const PLAYER_RIR = { min: 0, max: 5 } as const;

/** Gym toggle: working ↔ warmup. `other` / `unclassified` are import-only. */
export const PLAYER_SET_TYPES = ["working", "warmup"] as const;
export type PlayerSetType = (typeof PLAYER_SET_TYPES)[number];

export function defaultPlayerSetType(): PlayerSetType {
  return "working";
}

export function toggleWarmup(type: SetType | null | undefined): PlayerSetType {
  return type === "warmup" ? "working" : "warmup";
}

export function clampPlayerRir(value: number | null | undefined): number | null {
  if (value == null || Number.isNaN(value)) return null;
  return clampExerciseValue(value, PLAYER_RIR);
}

/**
 * PRIN-11: never invent L/R. Bilateral stays null. Unilateral without a tap
 * is explicit `unknown`. A missing name keeps an explicit L/R if the runner
 * already stored one.
 */
export function capturedSide(input: {
  exerciseName: string;
  side?: WorkoutSetSide | null;
}): WorkoutSetSide | null {
  const named = input.exerciseName.trim().length > 0;
  if (named && !isUnilateralExercise(input.exerciseName)) return null;
  if (input.side === "left" || input.side === "right") return input.side;
  if (named && isUnilateralExercise(input.exerciseName)) return "unknown";
  return null;
}

export function playerSetTypeOf(
  value: SetType | WorkoutSetType | null | undefined,
): WorkoutSetType {
  if (value === "warmup" || value === "other" || value === "unclassified") {
    return value;
  }
  return "working";
}

export type PlayerConfirmFields = {
  set_type: WorkoutSetType;
  source: Extract<WorkoutSetSource, "player">;
  confirmation_state: Extract<WorkoutSetConfirmationState, "confirmed">;
  confirmed_at: TimestampString;
  rir: number | null;
  side: WorkoutSetSide | null;
};

export function playerConfirmFields(input: {
  exerciseName: string;
  setType?: SetType | WorkoutSetType | null;
  rir?: number | null;
  side?: WorkoutSetSide | null;
  capturedAt?: string;
}): PlayerConfirmFields {
  return {
    set_type: playerSetTypeOf(input.setType),
    source: "player",
    confirmation_state: "confirmed",
    confirmed_at: input.capturedAt ?? new Date().toISOString(),
    rir: clampPlayerRir(input.rir),
    side: capturedSide({ exerciseName: input.exerciseName, side: input.side }),
  };
}

export function toPlayerSetDraft(
  exercise: { id: string; exercise_name: string },
  setIndex: number,
  set: {
    reps: number | null;
    weightKg: number | null;
    set_type?: SetType | WorkoutSetType | null;
    rir?: number | null;
    side?: WorkoutSetSide | null;
  },
  capturedAt?: string,
): WorkoutSetDraft {
  const confirm = playerConfirmFields({
    exerciseName: exercise.exercise_name,
    setType: set.set_type,
    rir: set.rir,
    side: set.side,
    capturedAt,
  });
  return {
    workout_exercise_id: exercise.id,
    set_index: setIndex,
    reps: set.reps,
    weight_kg: set.weightKg,
    ...confirm,
  };
}

export function isPlayerSetType(value: unknown): value is PlayerSetType {
  return value === "working" || value === "warmup";
}

export { isSetType };
