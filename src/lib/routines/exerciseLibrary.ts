import { t } from "@/i18n";
import type { MuscleGroup } from "@/lib/muscles";
import { liftFitsEquipment, type SwapGear } from "@/lib/liftSwaps";
import type { Equipment } from "@/types/database";

export type LibraryLift = {
  /** Stable id → `routines.lifts.<id>` */
  id: string;
  target_muscles: MuscleGroup[];
  gear: SwapGear;
  defaultSets: number;
  defaultReps: string;
};

/**
 * Curated library for the Premium routine builder.
 * Every lift maps to the 12 muscle ids so the body map / fatigue stay valid.
 * Display names live in i18n (ES LatAm default).
 */
export const EXERCISE_LIBRARY: readonly LibraryLift[] = [
  { id: "barbell_bench_press", target_muscles: ["chest", "triceps", "shoulders"], gear: "barbell", defaultSets: 4, defaultReps: "6-10" },
  { id: "incline_db_press", target_muscles: ["chest", "shoulders"], gear: "dumbbell", defaultSets: 3, defaultReps: "8-12" },
  { id: "push_up", target_muscles: ["chest", "triceps", "shoulders"], gear: "bodyweight", defaultSets: 3, defaultReps: "10-15" },
  { id: "cable_fly", target_muscles: ["chest"], gear: "barbell", defaultSets: 3, defaultReps: "12-15" },
  { id: "overhead_press", target_muscles: ["shoulders", "triceps"], gear: "barbell", defaultSets: 4, defaultReps: "6-10" },
  { id: "db_overhead_press", target_muscles: ["shoulders", "triceps"], gear: "dumbbell", defaultSets: 3, defaultReps: "8-12" },
  { id: "lateral_raise", target_muscles: ["shoulders"], gear: "dumbbell", defaultSets: 3, defaultReps: "12-15" },
  { id: "pike_push_up", target_muscles: ["shoulders", "triceps"], gear: "bodyweight", defaultSets: 3, defaultReps: "8-12" },
  { id: "barbell_row", target_muscles: ["back", "lats", "biceps"], gear: "barbell", defaultSets: 4, defaultReps: "6-10" },
  { id: "db_row", target_muscles: ["back", "lats", "biceps"], gear: "dumbbell", defaultSets: 3, defaultReps: "8-12" },
  { id: "pull_up", target_muscles: ["lats", "biceps", "back"], gear: "bodyweight", defaultSets: 3, defaultReps: "6-10" },
  { id: "lat_pulldown", target_muscles: ["lats", "biceps"], gear: "barbell", defaultSets: 3, defaultReps: "8-12" },
  { id: "seated_cable_row", target_muscles: ["back", "lats"], gear: "barbell", defaultSets: 3, defaultReps: "8-12" },
  { id: "face_pull", target_muscles: ["shoulders", "back"], gear: "barbell", defaultSets: 3, defaultReps: "12-15" },
  { id: "barbell_curl", target_muscles: ["biceps"], gear: "barbell", defaultSets: 3, defaultReps: "8-12" },
  { id: "db_curl", target_muscles: ["biceps"], gear: "dumbbell", defaultSets: 3, defaultReps: "10-12" },
  { id: "hammer_curl", target_muscles: ["biceps", "forearms"], gear: "dumbbell", defaultSets: 3, defaultReps: "10-12" },
  { id: "triceps_pushdown", target_muscles: ["triceps"], gear: "barbell", defaultSets: 3, defaultReps: "10-15" },
  { id: "db_triceps_extension", target_muscles: ["triceps"], gear: "dumbbell", defaultSets: 3, defaultReps: "10-12" },
  { id: "close_grip_push_up", target_muscles: ["triceps", "chest"], gear: "bodyweight", defaultSets: 3, defaultReps: "10-15" },
  { id: "back_squat", target_muscles: ["quads", "glutes", "core"], gear: "barbell", defaultSets: 4, defaultReps: "5-8" },
  { id: "goblet_squat", target_muscles: ["quads", "glutes", "core"], gear: "dumbbell", defaultSets: 3, defaultReps: "8-12" },
  { id: "bodyweight_squat", target_muscles: ["quads", "glutes", "core"], gear: "bodyweight", defaultSets: 3, defaultReps: "12-15" },
  { id: "romanian_deadlift", target_muscles: ["hamstrings", "glutes"], gear: "barbell", defaultSets: 3, defaultReps: "6-10" },
  { id: "db_romanian_deadlift", target_muscles: ["hamstrings", "glutes"], gear: "dumbbell", defaultSets: 3, defaultReps: "8-12" },
  { id: "walking_lunge", target_muscles: ["quads", "glutes"], gear: "bodyweight", defaultSets: 3, defaultReps: "10-12" },
  { id: "hip_thrust", target_muscles: ["glutes", "hamstrings"], gear: "dumbbell", defaultSets: 3, defaultReps: "8-12" },
  { id: "leg_press", target_muscles: ["quads", "glutes"], gear: "barbell", defaultSets: 3, defaultReps: "8-12" },
  { id: "leg_curl", target_muscles: ["hamstrings"], gear: "barbell", defaultSets: 3, defaultReps: "10-15" },
  { id: "standing_calf_raise", target_muscles: ["calves"], gear: "bodyweight", defaultSets: 3, defaultReps: "12-15" },
  { id: "hanging_knee_raise", target_muscles: ["core"], gear: "bodyweight", defaultSets: 3, defaultReps: "10-15" },
  { id: "cable_crunch", target_muscles: ["core"], gear: "barbell", defaultSets: 3, defaultReps: "12-15" },
  { id: "plank", target_muscles: ["core"], gear: "bodyweight", defaultSets: 3, defaultReps: "30-45s" },
  { id: "farmer_carry", target_muscles: ["forearms", "core"], gear: "dumbbell", defaultSets: 3, defaultReps: "30-40s" },
] as const;

export function libraryLiftName(lift: LibraryLift | string): string {
  const id = typeof lift === "string" ? lift : lift.id;
  return t(`routines.lifts.${id}`);
}

export function libraryForEquipment(equipment: Equipment[] | undefined): LibraryLift[] {
  return EXERCISE_LIBRARY.filter((lift) => liftFitsEquipment(lift.gear, equipment));
}

export function findLibraryLift(nameOrId: string): LibraryLift | undefined {
  const key = nameOrId.trim().toLowerCase();
  const byId = EXERCISE_LIBRARY.find((lift) => lift.id === key);
  if (byId) return byId;
  return EXERCISE_LIBRARY.find((lift) => libraryLiftName(lift).toLowerCase() === key);
}

/** Pick N library lifts that hit preferred muscles and fit equipment. */
export function pickLiftsForFocus(
  focus: MuscleGroup[],
  equipment: Equipment[] | undefined,
  count: number,
): LibraryLift[] {
  const pool = libraryForEquipment(equipment);
  const byMuscle = (muscle: MuscleGroup) =>
    pool
      .filter((lift) => lift.target_muscles.includes(muscle))
      .sort((a, b) => {
        const aHit = a.target_muscles.filter((m) => focus.includes(m)).length;
        const bHit = b.target_muscles.filter((m) => focus.includes(m)).length;
        return bHit - aHit || a.id.localeCompare(b.id);
      });

  const picked: LibraryLift[] = [];
  const used = new Set<string>();

  // Round-robin primary focus muscles so Chest+Back does not collapse into all rows.
  let guard = 0;
  while (picked.length < count && focus.length > 0 && guard < count * focus.length * 2) {
    const muscle = focus[guard % focus.length]!;
    guard += 1;
    const candidate = byMuscle(muscle).find((lift) => !used.has(lift.id));
    if (!candidate) continue;
    picked.push(candidate);
    used.add(candidate.id);
  }

  if (picked.length < count) {
    const scored = pool
      .map((lift) => ({
        lift,
        score: lift.target_muscles.filter((m) => focus.includes(m)).length,
      }))
      .filter((row) => row.score > 0)
      .sort((a, b) => b.score - a.score || a.lift.id.localeCompare(b.lift.id));
    for (const row of scored) {
      if (picked.length >= count) break;
      if (used.has(row.lift.id)) continue;
      picked.push(row.lift);
      used.add(row.lift.id);
    }
  }

  // Fill with any remaining equipment-fit lifts if focus was too narrow.
  if (picked.length < count) {
    for (const lift of pool) {
      if (picked.length >= count) break;
      if (used.has(lift.id)) continue;
      picked.push(lift);
      used.add(lift.id);
    }
  }
  return picked;
}
