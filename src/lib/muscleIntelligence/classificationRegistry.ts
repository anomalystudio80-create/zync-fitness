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
  stamp("hammer_strength_chest_press", "unilateral", "per_side", ["chest"], ["triceps", "shoulders"], "compound_upper"),
  stamp("hammer_strength_incline_chest_press", "unilateral", "per_side", ["chest"], ["shoulders"], "compound_upper"),
  stamp("machine_chest_press", "bilateral", "total", ["chest"], ["triceps", "shoulders"], "compound_upper"),
  stamp("pec_deck", "bilateral", "total", ["chest"], [], "isolation"),
  stamp("db_bench_press", "unilateral", "per_side", ["chest"], ["triceps", "shoulders"], "compound_upper"),
  stamp("smith_machine_bench_press", "bilateral", "total", ["chest"], ["triceps", "shoulders"], "compound_upper"),
  stamp("smith_machine_incline_press", "bilateral", "total", ["chest"], ["shoulders", "triceps"], "compound_upper"),
  stamp("high_to_low_cable_fly", "bilateral", "total", ["chest"], [], "isolation"),
  stamp("low_to_high_cable_fly", "bilateral", "total", ["chest"], ["shoulders"], "isolation"),
  stamp("hammer_strength_iso_lateral_row", "unilateral", "per_side", ["back"], ["lats", "biceps"], "compound_upper"),
  stamp("hammer_strength_iso_lateral_high_row", "unilateral", "per_side", ["back"], ["lats", "biceps"], "compound_upper"),
  stamp("hammer_strength_iso_lateral_lat_pulldown", "unilateral", "per_side", ["lats"], ["biceps", "back"], "compound_upper"),
  stamp("machine_seated_row", "bilateral", "total", ["back"], ["lats", "biceps"], "compound_upper"),
  stamp("assisted_pull_up", "bilateral", "total", ["lats"], ["biceps", "back"], "compound_upper"),
  stamp("straight_arm_pulldown", "bilateral", "total", ["lats"], [], "isolation"),
  stamp("chest_supported_row", "bilateral", "total", ["back"], ["lats", "biceps"], "compound_upper"),
  stamp("t_bar_row", "bilateral", "total", ["back"], ["lats", "biceps"], "compound_upper"),
  stamp("hammer_strength_shoulder_press", "unilateral", "per_side", ["shoulders"], ["triceps"], "compound_upper"),
  stamp("machine_shoulder_press", "bilateral", "total", ["shoulders"], ["triceps"], "compound_upper"),
  stamp("machine_lateral_raise", "bilateral", "total", ["shoulders"], [], "isolation"),
  stamp("cable_lateral_raise", "unilateral", "per_side", ["shoulders"], [], "isolation"),
  stamp("rear_delt_fly", "unilateral", "per_side", ["shoulders"], ["back"], "isolation"),
  stamp("reverse_pec_deck", "bilateral", "total", ["shoulders"], ["back"], "isolation"),
  stamp("preacher_curl_machine", "bilateral", "total", ["biceps"], [], "isolation"),
  stamp("cable_curl", "bilateral", "total", ["biceps"], [], "isolation"),
  stamp("ez_bar_curl", "bilateral", "total", ["biceps"], [], "isolation"),
  stamp("incline_db_curl", "unilateral", "per_side", ["biceps"], [], "isolation"),
  stamp("assisted_dip", "bilateral", "total", ["triceps"], ["chest", "shoulders"], "compound_upper"),
  stamp("machine_triceps_extension", "bilateral", "total", ["triceps"], [], "isolation"),
  stamp("overhead_cable_triceps_extension", "bilateral", "total", ["triceps"], [], "isolation"),
  stamp("skull_crusher", "bilateral", "total", ["triceps"], [], "isolation"),
  stamp("close_grip_bench_press", "bilateral", "total", ["triceps"], ["chest"], "compound_upper"),
  stamp("leg_press_45", "bilateral", "total", ["quads"], ["glutes"], "compound_lower"),
  stamp("hack_squat", "bilateral", "total", ["quads"], ["glutes"], "compound_lower"),
  stamp("linear_hack_squat", "bilateral", "total", ["quads"], ["glutes"], "compound_lower"),
  stamp("smith_machine_squat", "bilateral", "total", ["quads"], ["glutes", "core"], "compound_lower"),
  stamp("bulgarian_split_squat", "unilateral", "per_side", ["quads"], ["glutes"], "compound_lower"),
  stamp("leg_extension", "bilateral", "total", ["quads"], [], "isolation"),
  stamp("seated_leg_curl", "bilateral", "total", ["hamstrings"], [], "isolation"),
  stamp("lying_leg_curl", "bilateral", "total", ["hamstrings"], [], "isolation"),
  stamp("smith_machine_rdl", "bilateral", "total", ["hamstrings"], ["glutes"], "compound_lower"),
  stamp("hip_thrust_machine", "bilateral", "total", ["glutes"], ["hamstrings"], "compound_lower"),
  stamp("hip_abduction_machine", "bilateral", "total", ["glutes"], [], "isolation"),
  stamp("hip_adduction_machine", "bilateral", "total", ["glutes"], [], "isolation"),
  stamp("seated_calf_raise", "bilateral", "total", ["calves"], [], "isolation"),
  stamp("standing_calf_machine", "bilateral", "total", ["calves"], [], "isolation"),
  stamp("machine_crunch", "bilateral", "total", ["core"], [], "isolation"),
  stamp("hanging_leg_raise", "bilateral", "total", ["core"], [], "isolation"),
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
