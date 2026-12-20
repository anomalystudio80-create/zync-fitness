import { clampExerciseValue } from "@/lib/exerciseLog";
import { isSetType } from "@/lib/muscleIntelligence/evidence";
import {
  isUnilateralExercise,
  resolveIdentity,
} from "@/lib/muscleIntelligence/identity";
import type { SetType } from "@/lib/muscleIntelligence/types";
import type {
  TimestampString,
  WorkoutSetConfirmationState,
  WorkoutSetDraft,
  WorkoutSetLoadConvention,
  WorkoutSetSide,
  WorkoutSetSource,
  WorkoutSetType,
  WorkoutSetValueOrigin,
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
 * already stored one. Unknown classification does not invent laterality.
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

/**
 * PRIN-11: null `set_type` stays null (or unclassified at persist). Never
 * default a stored null to `"working"`.
 */
export function playerSetTypeOf(
  value: SetType | WorkoutSetType | null | undefined,
): WorkoutSetType | null {
  if (
    value === "warmup" ||
    value === "other" ||
    value === "unclassified" ||
    value === "working"
  ) {
    return value;
  }
  return null;
}

/**
 * Stamped load convention only. Unknown / unclassified names stay null —
 * never filled from a name guess (C1).
 */
export function capturedLoadConvention(
  exerciseName: string,
): WorkoutSetLoadConvention | null {
  const identity = resolveIdentity({ name: exerciseName });
  if (!identity.classified) return null;
  if (identity.load_convention === "unknown") return null;
  return identity.load_convention;
}

export type PlayerConfirmFields = {
  set_type: WorkoutSetType | null;
  source: Extract<WorkoutSetSource, "player">;
  confirmation_state: Extract<WorkoutSetConfirmationState, "confirmed">;
  confirmed_at: TimestampString;
  confirmed_by: string;
  value_origin: WorkoutSetValueOrigin | null;
  load_convention: WorkoutSetLoadConvention | null;
  assistance_kg: number | null;
  rir: number | null;
  side: WorkoutSetSide | null;
};

export function playerConfirmFields(input: {
  exerciseName: string;
  setType?: SetType | WorkoutSetType | null;
  rir?: number | null;
  side?: WorkoutSetSide | null;
  capturedAt?: string;
  valueOrigin?: WorkoutSetValueOrigin | null;
  confirmedBy?: string | null;
  loadConvention?: WorkoutSetLoadConvention | null;
  assistanceKg?: number | null;
}): PlayerConfirmFields {
  return {
    set_type: playerSetTypeOf(input.setType),
    source: "player",
    confirmation_state: "confirmed",
    confirmed_at: input.capturedAt ?? new Date().toISOString(),
    confirmed_by: input.confirmedBy ?? "player",
    value_origin: input.valueOrigin ?? null,
    load_convention:
      input.loadConvention !== undefined
        ? input.loadConvention
        : capturedLoadConvention(input.exerciseName),
    assistance_kg:
      input.assistanceKg != null && input.assistanceKg > 0
        ? input.assistanceKg
        : null,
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
    value_origin?: WorkoutSetValueOrigin | null;
    assistance_kg?: number | null;
  },
  capturedAt?: string,
): WorkoutSetDraft {
  const confirm = playerConfirmFields({
    exerciseName: exercise.exercise_name,
    setType: set.set_type,
    rir: set.rir,
    side: set.side,
    capturedAt,
    valueOrigin: set.value_origin,
    assistanceKg: set.assistance_kg,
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
