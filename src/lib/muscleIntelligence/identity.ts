import { libraryLiftName, EXERCISE_LIBRARY } from "@/lib/routines/exerciseLibrary";
import { normalizeMuscleGroups, type MuscleGroup } from "@/lib/muscles";
import { CLASSIFICATION_VERSION } from "@/lib/muscleIntelligence/versions";
import type {
  ExerciseClass,
  IdentityOverridePayload,
  Laterality,
  LoadConvention,
} from "@/lib/muscleIntelligence/types";

export type ResolvedIdentity = {
  exercise_key: string;
  exercise_class: ExerciseClass;
  primary: MuscleGroup | null;
  secondary: MuscleGroup[];
  laterality: Laterality;
  load_convention: LoadConvention;
  classification_version: typeof CLASSIFICATION_VERSION;
  /** True when primary came from the library / alias table, not a guess. */
  classified: boolean;
  conflict_unknown: boolean;
};

const UNILATERAL_KEYS = new Set([
  "db_row",
  "walking_lunge",
  "db_curl",
  "hammer_curl",
  "lateral_raise",
  "db_triceps_extension",
  "db_overhead_press",
  "incline_db_press",
  "db_romanian_deadlift",
]);

const PER_SIDE_KEYS = new Set([
  "db_curl",
  "hammer_curl",
  "lateral_raise",
  "db_triceps_extension",
  "db_overhead_press",
  "incline_db_press",
  "db_row",
  "db_romanian_deadlift",
  "walking_lunge",
]);

const CLASS_BY_KEY: Record<string, ExerciseClass> = {
  barbell_bench_press: "compound_upper",
  incline_db_press: "compound_upper",
  overhead_press: "compound_upper",
  db_overhead_press: "compound_upper",
  barbell_row: "compound_upper",
  db_row: "compound_upper",
  lat_pulldown: "compound_upper",
  seated_cable_row: "compound_upper",
  face_pull: "compound_upper",
  back_squat: "compound_lower",
  goblet_squat: "compound_lower",
  romanian_deadlift: "compound_lower",
  db_romanian_deadlift: "compound_lower",
  walking_lunge: "compound_lower",
  hip_thrust: "compound_lower",
  leg_press: "compound_lower",
  cable_fly: "isolation",
  lateral_raise: "isolation",
  barbell_curl: "isolation",
  db_curl: "isolation",
  hammer_curl: "isolation",
  triceps_pushdown: "isolation",
  db_triceps_extension: "isolation",
  leg_curl: "isolation",
  standing_calf_raise: "isolation",
  hanging_knee_raise: "isolation",
  cable_crunch: "isolation",
  push_up: "bodyweight",
  pike_push_up: "bodyweight",
  pull_up: "bodyweight",
  close_grip_push_up: "bodyweight",
  bodyweight_squat: "bodyweight",
  plank: "timed",
  farmer_carry: "timed",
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
  "dominadas": "pull_up",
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
  "fondos": "dips",
  "dips": "dips",
  "parallel bar dips": "dips",
  "back squat": "back_squat",
  "sentadilla": "back_squat",
  "sentadilla trasera": "back_squat",
  "goblet squat": "goblet_squat",
  "romanian deadlift": "romanian_deadlift",
  "peso muerto rumano": "romanian_deadlift",
  "hip thrust": "hip_thrust",
  "leg press": "leg_press",
  "prensa": "leg_press",
  "leg curl": "leg_curl",
  "femoral": "leg_curl",
  "walking lunge": "walking_lunge",
  "zancadas": "walking_lunge",
  "standing calf raise": "standing_calf_raise",
  "plank": "plank",
  "plancha": "plank",
};

const CUSTOM_CLASS: Record<
  string,
  { primary: MuscleGroup; secondary: MuscleGroup[]; exercise_class: ExerciseClass }
> = {
  dips: {
    primary: "triceps",
    secondary: ["chest", "shoulders"],
    exercise_class: "compound_upper",
  },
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

function libraryMuscles(key: string): MuscleGroup[] {
  const custom = CUSTOM_CLASS[key];
  if (custom) return [custom.primary, ...custom.secondary];
  const lift = EXERCISE_LIBRARY.find((entry) => entry.id === key);
  return lift ? [...lift.target_muscles] : [];
}

function defaultClass(key: string, loaded: boolean): ExerciseClass {
  if (CUSTOM_CLASS[key]) return CUSTOM_CLASS[key].exercise_class;
  const mapped = CLASS_BY_KEY[key];
  if (mapped === "bodyweight" && loaded) {
    return key === "bodyweight_squat" ? "compound_lower" : "compound_upper";
  }
  return mapped ?? "isolation";
}

/**
 * Canonical identity for an exercise instance. Stored muscles win when they
 * are a non-empty catalog list; empty custom names fall through to the
 * library / alias table. Overrides (DI-6) replace the whole instance.
 */
export function resolveIdentity(input: {
  name: string;
  storedMuscles?: readonly string[];
  weightKg?: number | null;
  override?: IdentityOverridePayload | null;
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
    };
  }

  const key = resolveExerciseKey(input.name);
  const fromStore = normalizeMuscleGroups(input.storedMuscles ?? []);
  const fromLibrary = libraryMuscles(key);
  const muscles = fromStore.length > 0 ? fromStore : fromLibrary;
  const primary = muscles[0] ?? null;
  const secondary = muscles.slice(1);
  const loaded = (input.weightKg ?? 0) > 0;
  const laterality: Laterality = UNILATERAL_KEYS.has(key) ? "unilateral" : "bilateral";
  const load_convention: LoadConvention = PER_SIDE_KEYS.has(key) ? "per_side" : "total";

  return {
    exercise_key: key,
    exercise_class: defaultClass(key, loaded),
    primary,
    secondary,
    laterality,
    load_convention,
    classification_version: CLASSIFICATION_VERSION,
    classified: primary != null,
    conflict_unknown: false,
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

/** Laterality from classification metadata. Never invents a side. */
export function lateralityOfName(name: string): Laterality {
  return UNILATERAL_KEYS.has(resolveExerciseKey(name)) ? "unilateral" : "bilateral";
}

export function isUnilateralExercise(name: string): boolean {
  return lateralityOfName(name) === "unilateral";
}
