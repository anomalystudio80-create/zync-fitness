import {
  EXERCISE_LIBRARY,
  libraryLiftEsName,
  libraryLiftName,
} from "@/lib/routines/exerciseLibrary";
import { CLASSIFICATION_VERSION } from "@/lib/muscleIntelligence/versions";
import {
  isStampedExerciseKey,
  lookupClassification,
} from "@/lib/muscleIntelligence/classificationRegistry";
import type {
  ExerciseClass,
  IdentityOverridePayload,
  Laterality,
  LoadConvention,
} from "@/lib/muscleIntelligence/types";
import { normalizeMuscleGroups, type MuscleGroup } from "@/lib/muscles";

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
  // Smart Fit Colombia / LatAm machine + cable names (folded, unaccented).
  "press pecho hammer": "hammer_strength_chest_press",
  "press de pecho hammer": "hammer_strength_chest_press",
  "hammer strength chest press": "hammer_strength_chest_press",
  "press hammer": "hammer_strength_chest_press",
  "press pecho hammer strength": "hammer_strength_chest_press",
  "press inclinado hammer": "hammer_strength_incline_chest_press",
  "hammer strength incline chest press": "hammer_strength_incline_chest_press",
  "press pecho maquina": "machine_chest_press",
  "press pecho en maquina": "machine_chest_press",
  "machine chest press": "machine_chest_press",
  "pec deck": "pec_deck",
  "peck deck": "pec_deck",
  "contractora": "pec_deck",
  "contractora de pecho": "pec_deck",
  "press banca con mancuernas": "db_bench_press",
  "dumbbell bench press": "db_bench_press",
  "press banca mancuernas": "db_bench_press",
  "press banca en smith": "smith_machine_bench_press",
  "smith machine bench press": "smith_machine_bench_press",
  "press smith": "smith_machine_bench_press",
  "press inclinado en smith": "smith_machine_incline_press",
  "smith machine incline press": "smith_machine_incline_press",
  "aperturas altas a bajas": "high_to_low_cable_fly",
  "high to low cable fly": "high_to_low_cable_fly",
  "aperturas de arriba hacia abajo": "high_to_low_cable_fly",
  "aperturas bajas a altas": "low_to_high_cable_fly",
  "low to high cable fly": "low_to_high_cable_fly",
  "aperturas de abajo hacia arriba": "low_to_high_cable_fly",
  "remo iso lateral hammer": "hammer_strength_iso_lateral_row",
  "remo hammer": "hammer_strength_iso_lateral_row",
  "hammer strength iso lateral row": "hammer_strength_iso_lateral_row",
  "remo alto hammer": "hammer_strength_iso_lateral_high_row",
  "hammer strength iso lateral high row": "hammer_strength_iso_lateral_high_row",
  "jalon iso lateral hammer": "hammer_strength_iso_lateral_lat_pulldown",
  "hammer strength iso lateral lat pulldown": "hammer_strength_iso_lateral_lat_pulldown",
  "remo sentado en maquina": "machine_seated_row",
  "machine seated row": "machine_seated_row",
  "remo maquina": "machine_seated_row",
  "dominadas asistidas": "assisted_pull_up",
  "assisted pull up": "assisted_pull_up",
  "assisted pull-up": "assisted_pull_up",
  "jalon de brazos rectos": "straight_arm_pulldown",
  "straight arm pulldown": "straight_arm_pulldown",
  "pullover en polea": "straight_arm_pulldown",
  "remo con apoyo en pecho": "chest_supported_row",
  "chest supported row": "chest_supported_row",
  "remo en t": "t_bar_row",
  "t bar row": "t_bar_row",
  "t-bar row": "t_bar_row",
  "press hombro hammer": "hammer_strength_shoulder_press",
  "hammer strength shoulder press": "hammer_strength_shoulder_press",
  "press hombro maquina": "machine_shoulder_press",
  "press hombro en maquina": "machine_shoulder_press",
  "machine shoulder press": "machine_shoulder_press",
  "elevaciones laterales en maquina": "machine_lateral_raise",
  "machine lateral raise": "machine_lateral_raise",
  "elevaciones laterales en polea": "cable_lateral_raise",
  "cable lateral raise": "cable_lateral_raise",
  "aperturas posteriores": "rear_delt_fly",
  "rear delt fly": "rear_delt_fly",
  pecos: "pec_deck",
  pajaros: "reverse_pec_deck",
  "pec deck invertido": "reverse_pec_deck",
  "reverse pec deck": "reverse_pec_deck",
  "deltoides posteriores maquina": "reverse_pec_deck",
  "curl predicador": "preacher_curl_machine",
  "curl predicador en maquina": "preacher_curl_machine",
  "preacher curl": "preacher_curl_machine",
  "preacher curl machine": "preacher_curl_machine",
  "curl en polea": "cable_curl",
  "cable curl": "cable_curl",
  "curl barra z": "ez_bar_curl",
  "curl con barra z": "ez_bar_curl",
  "ez bar curl": "ez_bar_curl",
  "ez-bar curl": "ez_bar_curl",
  "curl inclinado": "incline_db_curl",
  "incline dumbbell curl": "incline_db_curl",
  "fondos asistidos": "assisted_dip",
  "assisted dip": "assisted_dip",
  "extensiones de triceps en maquina": "machine_triceps_extension",
  "machine triceps extension": "machine_triceps_extension",
  "extensiones de triceps por encima": "overhead_cable_triceps_extension",
  "overhead cable triceps extension": "overhead_cable_triceps_extension",
  "rompecraneos": "skull_crusher",
  "skull crusher": "skull_crusher",
  "skullcrushers": "skull_crusher",
  "press banca agarre cerrado": "close_grip_bench_press",
  "close grip bench press": "close_grip_bench_press",
  "prensa 45": "leg_press_45",
  "prensa a 45": "leg_press_45",
  "45 leg press": "leg_press_45",
  "hack squat": "hack_squat",
  "sentadilla hack": "hack_squat",
  "hack squat lineal": "linear_hack_squat",
  "linear hack squat": "linear_hack_squat",
  "sentadilla en smith": "smith_machine_squat",
  "smith machine squat": "smith_machine_squat",
  "sentadilla bulgara": "bulgarian_split_squat",
  "bulgarian split squat": "bulgarian_split_squat",
  "extension de cuadriceps": "leg_extension",
  "extensiones de cuadriceps": "leg_extension",
  "leg extension": "leg_extension",
  "curl femoral sentado": "seated_leg_curl",
  "seated leg curl": "seated_leg_curl",
  "curl femoral acostado": "lying_leg_curl",
  "lying leg curl": "lying_leg_curl",
  "peso muerto rumano en smith": "smith_machine_rdl",
  "smith machine rdl": "smith_machine_rdl",
  "hip thrust en maquina": "hip_thrust_machine",
  "hip thrust machine": "hip_thrust_machine",
  "abductores": "hip_abduction_machine",
  "abductores en maquina": "hip_abduction_machine",
  "hip abduction": "hip_abduction_machine",
  "hip abduction machine": "hip_abduction_machine",
  "aductores": "hip_adduction_machine",
  "aductores en maquina": "hip_adduction_machine",
  "hip adduction machine": "hip_adduction_machine",
  "elevaciones de gemelos sentado": "seated_calf_raise",
  "seated calf raise": "seated_calf_raise",
  "gemelos en maquina": "standing_calf_machine",
  "standing calf machine": "standing_calf_machine",
  "crunch en maquina": "machine_crunch",
  "machine crunch": "machine_crunch",
  "abdominales en maquina": "machine_crunch",
  "elevaciones de piernas colgado": "hanging_leg_raise",
  "hanging leg raise": "hanging_leg_raise",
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
    (lift) =>
      foldName(libraryLiftName(lift)) === folded ||
      foldName(libraryLiftEsName(lift)) === folded,
  );
  if (byLabel) return byLabel.id;
  const aliased = ALIASES[folded];
  if (aliased) return aliased;
  return `custom:${folded.replace(/\s+/g, "_")}`;
}

/**
 * Canonical Muscle Intelligence groups the custom-name picker can pin.
 * Matches CLASSIFICATION_REGISTRY_V1 / Body Map ids. Forearms stay catalog-only.
 */
export const CUSTOM_PRIMARY_MUSCLES = [
  "chest",
  "back",
  "lats",
  "shoulders",
  "biceps",
  "triceps",
  "quads",
  "hamstrings",
  "glutes",
  "calves",
  "core",
] as const satisfies readonly MuscleGroup[];

export type CustomPrimaryMuscle = (typeof CUSTOM_PRIMARY_MUSCLES)[number];

const CUSTOM_PRIMARY_SET = new Set<string>(CUSTOM_PRIMARY_MUSCLES);

export function isCustomPrimaryMuscle(value: string | null | undefined): value is CustomPrimaryMuscle {
  return value != null && CUSTOM_PRIMARY_SET.has(value);
}

export function isKnownCatalogName(name: string): boolean {
  const key = resolveExerciseKey(name);
  return !key.startsWith("custom:") && isStampedExerciseKey(CLASSIFICATION_VERSION, key);
}

/**
 * Athlete-pinned primary for an unstamped custom name.
 * Catalog keys ignore this. Stored `target_muscles` order is never a
 * catalog primary; a single picker-group muscle on a custom snapshot is
 * recovery for routines/workouts that only persisted `target_muscles`.
 */
export function customPrimaryOf(input: {
  name: string;
  primaryMuscle?: MuscleGroup | string | null;
  muscleGroup?: MuscleGroup | string | null;
  storedMuscles?: readonly string[];
}): CustomPrimaryMuscle | null {
  if (isKnownCatalogName(input.name)) return null;
  const explicit = input.primaryMuscle ?? input.muscleGroup;
  if (typeof explicit === "string" && isCustomPrimaryMuscle(explicit)) return explicit;
  const stored = normalizeMuscleGroups(input.storedMuscles ?? []);
  if (stored.length === 1 && isCustomPrimaryMuscle(stored[0])) return stored[0];
  return null;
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

function customPinnedIdentity(key: string, primary: CustomPrimaryMuscle): ResolvedIdentity {
  return {
    exercise_key: key,
    exercise_class: "isolation",
    primary,
    secondary: [],
    laterality: "bilateral",
    load_convention: "total",
    classification_version: CLASSIFICATION_VERSION,
    classified: true,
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
 * names stay `"unknown"` laterality/load and earn 0 muscle credit (§2.5.4)
 * unless the athlete pinned an explicit custom `primaryMuscle`.
 */
export function resolveIdentity(input: {
  name: string;
  storedMuscles?: readonly string[];
  primaryMuscle?: MuscleGroup | string | null;
  muscleGroup?: MuscleGroup | string | null;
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
    const pinned = customPrimaryOf(input);
    if (pinned) {
      return {
        ...customPinnedIdentity(key, pinned),
        pending_resolution: input.pendingResolution === true,
      };
    }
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
