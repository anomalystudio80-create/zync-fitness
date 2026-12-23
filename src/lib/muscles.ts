import { t } from "@/i18n";
/**
 * The muscle catalog is the contract between three subsystems:
 *  - the database (`muscle_states.muscle_group`)
 *  - the 3D avatar (each id maps to a mesh in the anatomical model)
 *  - the AI prompt (the model may only reference these ids)
 *
 * Adding a muscle here means adding a mesh with the same id in the avatar.
 */

export const MUSCLE_GROUPS = [
  "chest",
  "back",
  "lats",
  "shoulders",
  "biceps",
  "triceps",
  "forearms",
  "core",
  "glutes",
  "quads",
  "hamstrings",
  "calves",
] as const;

export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export type MuscleMeta = {
  label: string;
  /**
   * Hours of rest this group typically needs to go from fully fatigued back to
   * fresh. Large muscles recover more slowly than small ones, which is what
   * makes the heatmap drain at different rates per body part.
   */
  fullRecoveryHours: number;
  /** Broad region, used for grouping in the UI and for AI phrasing. */
  region: "upper" | "core" | "lower";
};

export const MUSCLE_META: Record<MuscleGroup, MuscleMeta> = {
  chest: { label: "Chest", fullRecoveryHours: 72, region: "upper" },
  back: { label: "Upper Back", fullRecoveryHours: 72, region: "upper" },
  lats: { label: "Lats", fullRecoveryHours: 72, region: "upper" },
  shoulders: { label: "Shoulders", fullRecoveryHours: 60, region: "upper" },
  biceps: { label: "Biceps", fullRecoveryHours: 48, region: "upper" },
  triceps: { label: "Triceps", fullRecoveryHours: 48, region: "upper" },
  forearms: { label: "Forearms", fullRecoveryHours: 36, region: "upper" },
  core: { label: "Core", fullRecoveryHours: 48, region: "core" },
  glutes: { label: "Glutes", fullRecoveryHours: 72, region: "lower" },
  quads: { label: "Quads", fullRecoveryHours: 84, region: "lower" },
  hamstrings: { label: "Hamstrings", fullRecoveryHours: 84, region: "lower" },
  calves: { label: "Calves", fullRecoveryHours: 48, region: "lower" },
};

const MUSCLE_GROUP_SET = new Set<string>(MUSCLE_GROUPS);

export function isMuscleGroup(value: string): value is MuscleGroup {
  return MUSCLE_GROUP_SET.has(value);
}

/**
 * The AI and any hand-written exercise data are allowed to be loose about
 * naming ("pecs", "hamstring", "abs"). Normalize before touching the database
 * so an unknown label can never corrupt a `muscle_states` row.
 */
const MUSCLE_ALIASES: Record<string, MuscleGroup> = {
  pecs: "chest",
  pectorals: "chest",
  "upper chest": "chest",
  "upper back": "back",
  rhomboids: "back",
  traps: "back",
  trapezius: "back",
  lat: "lats",
  latissimus: "lats",
  delts: "shoulders",
  deltoids: "shoulders",
  shoulder: "shoulders",
  bicep: "biceps",
  tricep: "triceps",
  forearm: "forearms",
  grip: "forearms",
  abs: "core",
  abdominals: "core",
  obliques: "core",
  "lower back": "core",
  glute: "glutes",
  quad: "quads",
  quadriceps: "quads",
  hamstring: "hamstrings",
  hams: "hamstrings",
  calf: "calves",
};

export function normalizeMuscleGroup(value: string): MuscleGroup | null {
  const key = value.trim().toLowerCase();
  if (isMuscleGroup(key)) return key;
  return MUSCLE_ALIASES[key] ?? null;
}

export function normalizeMuscleGroups(values: readonly string[]): MuscleGroup[] {
  const seen = new Set<MuscleGroup>();
  for (const value of values) {
    const muscle = normalizeMuscleGroup(value);
    if (muscle) seen.add(muscle);
  }
  return [...seen];
}

export function muscleLabel(muscle: MuscleGroup): string {
  return t(`labels.muscle.${muscle}`, { defaultValue: MUSCLE_META[muscle].label });
}

/**
 * A tap on either arm mesh opens the same “Arms” sheet so biceps and
 * triceps stay one decision, matching how people talk about them.
 */
export function tapTargets(muscle: MuscleGroup): MuscleGroup[] {
  if (muscle === "biceps" || muscle === "triceps") return ["biceps", "triceps"];
  return [muscle];
}

export function tapGroupLabel(muscles: readonly MuscleGroup[]): string {
  if (
    muscles.length === 2 &&
    muscles.includes("biceps") &&
    muscles.includes("triceps")
  ) {
    return t("labels.muscle.arms", { defaultValue: "Arms" });
  }
  return muscles[0] ? muscleLabel(muscles[0]) : t("labels.muscle.generic");
}
