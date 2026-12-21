import { libraryLiftName, EXERCISE_LIBRARY } from "@/lib/routines/exerciseLibrary";
import { CLASSIFICATION_VERSION } from "@/lib/muscleIntelligence/versions";
import {
  lookupClassification,
} from "@/lib/muscleIntelligence/classificationRegistry";
import type {
  ExerciseClass,
  IdentityOverridePayload,
  Laterality,
  LoadConvention,
} from "@/lib/muscleIntelligence/types";
import type { MuscleGroup } from "@/lib/muscles";

export type ResolvedIdentity = {
  exercise_key: string;
  exercise_class: ExerciseClass;
  primary: MuscleGroup | null;
  secondary: MuscleGroup[];
  laterality: Laterality;
  load_convention: LoadConvention;
  classification_version: typeof CLASSIFICATION_VERSION;
  /** True when primary came from stamped classification metadata, not a guess. */
  classified: boolean;
  conflict_unknown: boolean;
  /** K-2: an unresolved identity pin is in flight. Distinct from K-3. */
  pending_resolution: boolean;
};

/**
 * Extra names that show up in live logs / Coach proposals. Folded keys.
 * Dips resolve to triceps-primary so the two Fondos variants share history.
 */
const ALIASES: Record<string, string> = {
  "bench press": "barbell_bench_press",
  "barbell bench press": "barbell_bench_press",
  "press de banca": "barbell_bench_press",
  "press de banca con barra": "barbell_bench_press",
  "press banca": "barbell_bench_press",
  "incline dumbbell press": "incline_db_press",
  "press inclinado": "incline_db_press",
  "overhead press": "overhead_press",
  "press militar": "overhead_press",
  "press militar maquina": "overhead_press",
  "press militar máquina": "overhead_press",
  "dumbbell overhead press": "db_overhead_press",
  "lateral raise": "lateral_raise",
  "elevaciones laterales": "lateral_raise",
  "barbell row": "barbell_row",
  "remo con barra": "barbell_row",
  "dumbbell row": "db_row",
  "remo con mancuerna": "db_row",
  "pull-up": "pull_up",
  "pull up": "pull_up",
  dominadas: "pull_up",
  "lat pulldown": "lat_pulldown",
  "jalon al pecho": "lat_pulldown",
  "jalón al pecho": "lat_pulldown",
  "seated cable row": "seated_cable_row",
  "remo en polea": "seated_cable_row",
  "face pull": "face_pull",
  "barbell curl": "barbell_curl",
  "dumbbell curl": "db_curl",
  "curl con mancuerna": "db_curl",
  "hammer curl": "hammer_curl",
  "cable triceps pushdown": "triceps_pushdown",
  "triceps pushdown": "triceps_pushdown",
  "fondos en paralelas": "dips",
  fondos: "dips",
  dips: "dips",
  "parallel bar dips": "dips",
  "back squat": "back_squat",
  sentadilla: "back_squat",
  "sentadilla trasera": "back_squat",
  "goblet squat": "goblet_squat",
  "romanian deadlift": "romanian_deadlift",
  "peso muerto rumano": "romanian_deadlift",
  "hip thrust": "hip_thrust",
  "leg press": "leg_press",
  prensa: "leg_press",
  "leg curl": "leg_curl",
  femoral: "leg_curl",
  "walking lunge": "walking_lunge",
  zancadas: "walking_lunge",
  "standing calf raise": "standing_calf_raise",
  plank: "plank",
  plancha: "plank",
};

export function foldName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9áéíóúüñ]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function resolveExerciseKey(name: string): string {
  const folded = foldName(name);
  if (!folded) return "custom:unknown";
  const byId = EXERCISE_LIBRARY.find((lift) => lift.id === folded);
  if (byId) return byId.id;
  const byLabel = EXERCISE_LIBRARY.find(
    (lift) => foldName(libraryLiftName(lift)) === folded,
  );
  if (byLabel) return byLabel.id;
  const aliased = ALIASES[folded];
  if (aliased) return aliased;
  return `custom:${folded.replace(/\s+/g, "_")}`;
}

function unknownIdentity(key: string): ResolvedIdentity {
  return {
    exercise_key: key,
    exercise_class: "isolation",
    primary: null,
    secondary: [],
    laterality: "unknown",
    load_convention: "unknown",
    classification_version: CLASSIFICATION_VERSION,
    classified: false,
    conflict_unknown: false,
    pending_resolution: false,
  };
}

function loadedBodyweightClass(
  key: string,
  exerciseClass: ExerciseClass,
  weightKg: number | null | undefined,
): ExerciseClass {
  if (exerciseClass !== "bodyweight" || (weightKg ?? 0) <= 0) return exerciseClass;
  return key === "bodyweight_squat" ? "compound_lower" : "compound_upper";
}

/**
 * Canonical identity for an exercise instance. Reads stamped
 * `classification_version` registry rows only (PD-3 / PRIN-11). Stored
 * `target_muscles` order is never used as primary/secondary. Unknown
 * names stay `"unknown"` laterality/load and earn 0 muscle credit (§2.5.4).
 */
export function resolveIdentity(input: {
  name: string;
  storedMuscles?: readonly string[];
  weightKg?: number | null;
  override?: IdentityOverridePayload | null;
  pendingResolution?: boolean;
  classificationVersion?: string;
}): ResolvedIdentity {
  if (input.override) {
    return {
      exercise_key: resolveExerciseKey(input.name),
      exercise_class: input.override.exercise_class ?? "isolation",
      primary: input.override.conflict_unknown ? null : input.override.primary,
      secondary: input.override.conflict_unknown ? [] : input.override.secondary,
      laterality: input.override.conflict_unknown ? "unknown" : input.override.laterality,
      load_convention: input.override.conflict_unknown
        ? "unknown"
        : input.override.load_convention,
      classification_version: input.override.classification_version,
      classified: !input.override.conflict_unknown,
      conflict_unknown: input.override.conflict_unknown,
      pending_resolution: false,
    };
  }

  const key = resolveExerciseKey(input.name);
  const version = input.classificationVersion ?? CLASSIFICATION_VERSION;
  const stamped = lookupClassification(version, key);
  if (!stamped) {
    return {
      ...unknownIdentity(key),
      pending_resolution: input.pendingResolution === true,
    };
  }

  const primary = stamped.primary_muscles[0] ?? null;
  return {
    exercise_key: key,
    exercise_class: loadedBodyweightClass(
      key,
      stamped.exercise_class,
      input.weightKg,
    ),
    primary,
    secondary: stamped.secondary_muscles,
    laterality: stamped.laterality,
    load_convention: stamped.load_convention,
    classification_version: CLASSIFICATION_VERSION,
    classified: primary != null,
    conflict_unknown: false,
    pending_resolution: input.pendingResolution === true,
  };
}

export function applyOverride(
  base: ResolvedIdentity,
  override: IdentityOverridePayload | null | undefined,
): ResolvedIdentity {
  if (!override) return base;
  return resolveIdentity({
    name: base.exercise_key,
    override,
  });
}

/** Laterality from stamped classification. Unknown names stay `"unknown"`. */
export function lateralityOfName(name: string): Laterality {
  return resolveIdentity({ name }).laterality;
}

export function isUnilateralExercise(name: string): boolean {
  return lateralityOfName(name) === "unilateral";
}
