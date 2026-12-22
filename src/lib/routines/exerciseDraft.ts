import { customPrimaryOf, isKnownCatalogName } from "@/lib/muscleIntelligence/identity";
import { normalizeMuscleGroups, type MuscleGroup } from "@/lib/muscles";

import { findLibraryLift } from "./exerciseLibrary";

export const EXERCISE_RPE_MIN = 1;
export const EXERCISE_RPE_MAX = 10;
export const EXERCISE_SETS_MIN = 1;
export const EXERCISE_SETS_MAX = 30;

export type ExerciseDraftValues = {
  name: string;
  sets: number;
  reps: string;
  restSeconds: number;
  rpe: number | null;
  weightKg: number | null;
  target_muscles: MuscleGroup[];
  /** Set when the name is custom (not in the stamped catalog). */
  primaryMuscle?: MuscleGroup;
};

/** Raw sheet fields. Blank RPE / weight are optional. */
export type ExerciseDraftFields = {
  name: string;
  sets: string;
  reps: string;
  restSeconds: string;
  rpe: string;
  weightKg: string;
  target_muscles?: readonly string[];
  primaryMuscle?: string | null;
};

export type ExerciseDraftErrorField =
  | "name"
  | "sets"
  | "reps"
  | "restSeconds"
  | "rpe"
  | "weightKg"
  | "form";

export type ExerciseDraftMessageKey =
  | "routines.err.nameRequired"
  | "routines.err.setsInvalid"
  | "routines.err.restInvalid"
  | "routines.err.rpeRange"
  | "routines.err.weightInvalid"
  | "routines.err.saveFailed";

export type ExerciseDraftError = {
  field: ExerciseDraftErrorField;
  messageKey: ExerciseDraftMessageKey;
};

export type ExerciseDraftResult =
  | { ok: true; values: ExerciseDraftValues }
  | { ok: false; errors: ExerciseDraftError[] };

/** Accept "7,5" from LatAm decimal pads as 7.5. */
export function parseLocaleNumber(raw: string): number {
  return Number.parseFloat(raw.trim().replace(",", "."));
}

function optionalNumber(raw: string): "empty" | "invalid" | number {
  const trimmed = raw.trim();
  if (!trimmed) return "empty";
  const value = parseLocaleNumber(trimmed);
  return Number.isFinite(value) ? value : "invalid";
}

function optionalInt(raw: string): "empty" | "invalid" | number {
  const trimmed = raw.trim();
  if (!trimmed) return "empty";
  if (!/^-?\d+$/.test(trimmed)) return "invalid";
  return Number.parseInt(trimmed, 10);
}

/**
 * Validate AGREGAR EJERCICIO fields.
 *
 * Custom names are allowed without a Biblioteca pick. Muscles are inferred
 * from the library when the name matches; otherwise they stay empty so save
 * still succeeds unless the athlete pinned a custom primary muscle. Blank RPE
 * is optional; a filled value must be 1–10.
 */
export function parseExerciseDraft(input: ExerciseDraftFields): ExerciseDraftResult {
  const errors: ExerciseDraftError[] = [];
  const name = input.name.trim();
  if (!name) {
    errors.push({ field: "name", messageKey: "routines.err.nameRequired" });
  }

  const setsRaw = optionalInt(input.sets);
  let sets = 3;
  if (setsRaw === "invalid") {
    errors.push({ field: "sets", messageKey: "routines.err.setsInvalid" });
  } else if (typeof setsRaw === "number") {
    if (setsRaw < EXERCISE_SETS_MIN || setsRaw > EXERCISE_SETS_MAX) {
      errors.push({ field: "sets", messageKey: "routines.err.setsInvalid" });
    } else {
      sets = setsRaw;
    }
  }

  const restRaw = optionalInt(input.restSeconds);
  let restSeconds = 90;
  if (restRaw === "invalid") {
    errors.push({ field: "restSeconds", messageKey: "routines.err.restInvalid" });
  } else if (typeof restRaw === "number") {
    if (restRaw < 0 || restRaw > 600) {
      errors.push({ field: "restSeconds", messageKey: "routines.err.restInvalid" });
    } else {
      restSeconds = restRaw;
    }
  }

  const rpeRaw = optionalNumber(input.rpe);
  let rpe: number | null = null;
  if (rpeRaw === "invalid") {
    errors.push({ field: "rpe", messageKey: "routines.err.rpeRange" });
  } else if (typeof rpeRaw === "number") {
    if (rpeRaw < EXERCISE_RPE_MIN || rpeRaw > EXERCISE_RPE_MAX) {
      errors.push({ field: "rpe", messageKey: "routines.err.rpeRange" });
    } else {
      rpe = rpeRaw;
    }
  }

  const weightRaw = optionalNumber(input.weightKg);
  let weightKg: number | null = null;
  if (weightRaw === "invalid") {
    errors.push({ field: "weightKg", messageKey: "routines.err.weightInvalid" });
  } else if (typeof weightRaw === "number") {
    if (weightRaw < 0) {
      errors.push({ field: "weightKg", messageKey: "routines.err.weightInvalid" });
    } else {
      weightKg = weightRaw;
    }
  }

  if (errors.length > 0) return { ok: false, errors };

  const picked = normalizeMuscleGroups(input.target_muscles ?? []);
  const inferred = findLibraryLift(name)?.target_muscles ?? [];
  const catalog = isKnownCatalogName(name);
  const pinned = catalog
    ? null
    : customPrimaryOf({
        name,
        primaryMuscle: input.primaryMuscle,
        storedMuscles: picked,
      });
  const target_muscles = catalog
    ? picked.length > 0
      ? picked
      : [...inferred]
    : pinned
      ? [pinned]
      : [];

  return {
    ok: true,
    values: {
      name,
      sets,
      reps: input.reps.trim() || "8-12",
      restSeconds,
      rpe,
      weightKg,
      target_muscles,
      ...(pinned ? { primaryMuscle: pinned } : {}),
    },
  };
}
