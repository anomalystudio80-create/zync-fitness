import { CLASSIFICATION_VERSION } from "@/lib/muscleIntelligence/versions";
import type {
  ExerciseClass,
  Laterality,
  LoadConvention,
} from "@/lib/muscleIntelligence/types";
import type { MuscleGroup } from "@/lib/muscles";

/**
 * PD-3 stamped classification for `muscle-class-1.0.0`.
 *
 * This table is the identity registry — not a runtime name guess.
 * Unknown keys are omitted and resolve to `"unknown"` laterality/load
 * with 0 muscle credit. `target_muscles` order on a log row is never
 * consulted.
 */
export type StampedClassification = {
  classification_version: typeof CLASSIFICATION_VERSION;
  exercise_key: string;
  laterality: Laterality;
  load_convention: LoadConvention;
  primary_muscles: MuscleGroup[];
  secondary_muscles: MuscleGroup[];
  exercise_class: ExerciseClass;
};

function stamp(
  exercise_key: string,
  laterality: Laterality,
  load_convention: LoadConvention,
  primary_muscles: MuscleGroup[],
  secondary_muscles: MuscleGroup[],
  exercise_class: ExerciseClass,
): StampedClassification {
  return {
    classification_version: CLASSIFICATION_VERSION,
    exercise_key,
    laterality,
    load_convention,
    primary_muscles,
    secondary_muscles,
    exercise_class,
  };
}

/** Canonical `muscle-class-1.0.0` rows. Seeded into SQL as well. */
export const CLASSIFICATION_REGISTRY_V1: readonly StampedClassification[] = [
  stamp("barbell_bench_press", "bilateral", "total", ["chest"], ["triceps", "shoulders"], "compound_upper"),
  stamp("incline_db_press", "unilateral", "per_side", ["chest"], ["shoulders"], "compound_upper"),
  stamp("push_up", "bilateral", "total", ["chest"], ["triceps", "shoulders"], "bodyweight"),
  stamp("cable_fly", "bilateral", "total", ["chest"], [], "isolation"),
  stamp("overhead_press", "bilateral", "total", ["shoulders"], ["triceps"], "compound_upper"),
  stamp("db_overhead_press", "unilateral", "per_side", ["shoulders"], ["triceps"], "compound_upper"),
  stamp("lateral_raise", "unilateral", "per_side", ["shoulders"], [], "isolation"),
  stamp("pike_push_up", "bilateral", "total", ["shoulders"], ["triceps"], "bodyweight"),
  stamp("barbell_row", "bilateral", "total", ["back"], ["lats", "biceps"], "compound_upper"),
  stamp("db_row", "unilateral", "per_side", ["back"], ["lats", "biceps"], "compound_upper"),
  stamp("pull_up", "bilateral", "total", ["lats"], ["biceps", "back"], "bodyweight"),
  stamp("lat_pulldown", "bilateral", "total", ["lats"], ["biceps"], "compound_upper"),
  stamp("seated_cable_row", "bilateral", "total", ["back"], ["lats"], "compound_upper"),
  stamp("face_pull", "bilateral", "total", ["shoulders"], ["back"], "compound_upper"),
  stamp("barbell_curl", "bilateral", "total", ["biceps"], [], "isolation"),
  stamp("db_curl", "unilateral", "per_side", ["biceps"], [], "isolation"),
  stamp("hammer_curl", "unilateral", "per_side", ["biceps"], ["forearms"], "isolation"),
  stamp("triceps_pushdown", "bilateral", "total", ["triceps"], [], "isolation"),
  stamp("db_triceps_extension", "unilateral", "per_side", ["triceps"], [], "isolation"),
  stamp("close_grip_push_up", "bilateral", "total", ["triceps"], ["chest"], "bodyweight"),
  stamp("back_squat", "bilateral", "total", ["quads"], ["glutes", "core"], "compound_lower"),
  stamp("goblet_squat", "bilateral", "total", ["quads"], ["glutes", "core"], "compound_lower"),
  stamp("bodyweight_squat", "bilateral", "total", ["quads"], ["glutes", "core"], "bodyweight"),
  stamp("romanian_deadlift", "bilateral", "total", ["hamstrings"], ["glutes"], "compound_lower"),
  stamp("db_romanian_deadlift", "unilateral", "per_side", ["hamstrings"], ["glutes"], "compound_lower"),
  stamp("walking_lunge", "unilateral", "per_side", ["quads"], ["glutes"], "compound_lower"),
  stamp("hip_thrust", "bilateral", "total", ["glutes"], ["hamstrings"], "compound_lower"),
  stamp("leg_press", "bilateral", "total", ["quads"], ["glutes"], "compound_lower"),
  stamp("leg_curl", "bilateral", "total", ["hamstrings"], [], "isolation"),
  stamp("standing_calf_raise", "bilateral", "total", ["calves"], [], "isolation"),
  stamp("hanging_knee_raise", "bilateral", "total", ["core"], [], "isolation"),
  stamp("cable_crunch", "bilateral", "total", ["core"], [], "isolation"),
  stamp("plank", "bilateral", "total", ["core"], [], "timed"),
  stamp("farmer_carry", "bilateral", "total", ["forearms"], ["core"], "timed"),
  stamp("dips", "bilateral", "total", ["triceps"], ["chest", "shoulders"], "compound_upper"),
];

const BY_VERSION_KEY = new Map<string, StampedClassification>();
for (const row of CLASSIFICATION_REGISTRY_V1) {
  BY_VERSION_KEY.set(`${row.classification_version}\0${row.exercise_key}`, row);
}

export function lookupClassification(
  classificationVersion: string,
  exerciseKey: string,
): StampedClassification | null {
  return BY_VERSION_KEY.get(`${classificationVersion}\0${exerciseKey}`) ?? null;
}

export function isStampedExerciseKey(
  classificationVersion: string,
  exerciseKey: string,
): boolean {
  return lookupClassification(classificationVersion, exerciseKey) != null;
}
