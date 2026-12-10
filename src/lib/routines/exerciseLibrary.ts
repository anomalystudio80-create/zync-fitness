import type { MuscleGroup } from "@/lib/muscles";
import { liftFitsEquipment, type SwapGear } from "@/lib/liftSwaps";
import type { Equipment } from "@/types/database";

export type LibraryLift = {
  name: string;
  target_muscles: MuscleGroup[];
  gear: SwapGear;
  defaultSets: number;
  defaultReps: string;
};

/**
 * Curated library for the Premium routine builder.
 * Every lift maps to the 12 muscle ids so the body map / fatigue stay valid.
 */
export const EXERCISE_LIBRARY: readonly LibraryLift[] = [
  { name: "Barbell Bench Press", target_muscles: ["chest", "triceps", "shoulders"], gear: "barbell", defaultSets: 4, defaultReps: "6-10" },
  { name: "Incline Dumbbell Press", target_muscles: ["chest", "shoulders"], gear: "dumbbell", defaultSets: 3, defaultReps: "8-12" },
  { name: "Push-Up", target_muscles: ["chest", "triceps", "shoulders"], gear: "bodyweight", defaultSets: 3, defaultReps: "10-15" },
  { name: "Cable Fly", target_muscles: ["chest"], gear: "barbell", defaultSets: 3, defaultReps: "12-15" },
  { name: "Overhead Press", target_muscles: ["shoulders", "triceps"], gear: "barbell", defaultSets: 4, defaultReps: "6-10" },
  { name: "Dumbbell Overhead Press", target_muscles: ["shoulders", "triceps"], gear: "dumbbell", defaultSets: 3, defaultReps: "8-12" },
  { name: "Lateral Raise", target_muscles: ["shoulders"], gear: "dumbbell", defaultSets: 3, defaultReps: "12-15" },
  { name: "Pike Push-Up", target_muscles: ["shoulders", "triceps"], gear: "bodyweight", defaultSets: 3, defaultReps: "8-12" },
  { name: "Barbell Row", target_muscles: ["back", "lats", "biceps"], gear: "barbell", defaultSets: 4, defaultReps: "6-10" },
  { name: "Dumbbell Row", target_muscles: ["back", "lats", "biceps"], gear: "dumbbell", defaultSets: 3, defaultReps: "8-12" },
  { name: "Pull-Up", target_muscles: ["lats", "biceps", "back"], gear: "bodyweight", defaultSets: 3, defaultReps: "6-10" },
  { name: "Lat Pulldown", target_muscles: ["lats", "biceps"], gear: "barbell", defaultSets: 3, defaultReps: "8-12" },
  { name: "Seated Cable Row", target_muscles: ["back", "lats"], gear: "barbell", defaultSets: 3, defaultReps: "8-12" },
  { name: "Face Pull", target_muscles: ["shoulders", "back"], gear: "barbell", defaultSets: 3, defaultReps: "12-15" },
  { name: "Barbell Curl", target_muscles: ["biceps"], gear: "barbell", defaultSets: 3, defaultReps: "8-12" },
  { name: "Dumbbell Curl", target_muscles: ["biceps"], gear: "dumbbell", defaultSets: 3, defaultReps: "10-12" },
  { name: "Hammer Curl", target_muscles: ["biceps", "forearms"], gear: "dumbbell", defaultSets: 3, defaultReps: "10-12" },
  { name: "Cable Triceps Pushdown", target_muscles: ["triceps"], gear: "barbell", defaultSets: 3, defaultReps: "10-15" },
  { name: "Dumbbell Triceps Extension", target_muscles: ["triceps"], gear: "dumbbell", defaultSets: 3, defaultReps: "10-12" },
  { name: "Close-Grip Push-Up", target_muscles: ["triceps", "chest"], gear: "bodyweight", defaultSets: 3, defaultReps: "10-15" },
  { name: "Back Squat", target_muscles: ["quads", "glutes", "core"], gear: "barbell", defaultSets: 4, defaultReps: "5-8" },
  { name: "Goblet Squat", target_muscles: ["quads", "glutes", "core"], gear: "dumbbell", defaultSets: 3, defaultReps: "8-12" },
  { name: "Bodyweight Squat", target_muscles: ["quads", "glutes", "core"], gear: "bodyweight", defaultSets: 3, defaultReps: "12-15" },
  { name: "Romanian Deadlift", target_muscles: ["hamstrings", "glutes"], gear: "barbell", defaultSets: 3, defaultReps: "6-10" },
  { name: "Dumbbell Romanian Deadlift", target_muscles: ["hamstrings", "glutes"], gear: "dumbbell", defaultSets: 3, defaultReps: "8-12" },
  { name: "Walking Lunge", target_muscles: ["quads", "glutes"], gear: "bodyweight", defaultSets: 3, defaultReps: "10-12" },
  { name: "Hip Thrust", target_muscles: ["glutes", "hamstrings"], gear: "dumbbell", defaultSets: 3, defaultReps: "8-12" },
  { name: "Leg Press", target_muscles: ["quads", "glutes"], gear: "barbell", defaultSets: 3, defaultReps: "8-12" },
  { name: "Leg Curl", target_muscles: ["hamstrings"], gear: "barbell", defaultSets: 3, defaultReps: "10-15" },
  { name: "Standing Calf Raise", target_muscles: ["calves"], gear: "bodyweight", defaultSets: 3, defaultReps: "12-15" },
  { name: "Hanging Knee Raise", target_muscles: ["core"], gear: "bodyweight", defaultSets: 3, defaultReps: "10-15" },
  { name: "Cable Crunch", target_muscles: ["core"], gear: "barbell", defaultSets: 3, defaultReps: "12-15" },
  { name: "Plank", target_muscles: ["core"], gear: "bodyweight", defaultSets: 3, defaultReps: "30-45s" },
  { name: "Farmer Carry", target_muscles: ["forearms", "core"], gear: "dumbbell", defaultSets: 3, defaultReps: "30-40s" },
] as const;

export function libraryForEquipment(equipment: Equipment[] | undefined): LibraryLift[] {
  return EXERCISE_LIBRARY.filter((lift) => liftFitsEquipment(lift.gear, equipment));
}

export function findLibraryLift(name: string): LibraryLift | undefined {
  const key = name.trim().toLowerCase();
  return EXERCISE_LIBRARY.find((lift) => lift.name.toLowerCase() === key);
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
        return bHit - aHit || a.name.localeCompare(b.name);
      });

  const picked: LibraryLift[] = [];
  const used = new Set<string>();

  // Round-robin primary focus muscles so Chest+Back does not collapse into all rows.
  let guard = 0;
  while (picked.length < count && focus.length > 0 && guard < count * focus.length * 2) {
    const muscle = focus[guard % focus.length]!;
    guard += 1;
    const candidate = byMuscle(muscle).find((lift) => !used.has(lift.name));
    if (!candidate) continue;
    picked.push(candidate);
    used.add(candidate.name);
  }

  if (picked.length < count) {
    const scored = pool
      .map((lift) => ({
        lift,
        score: lift.target_muscles.filter((m) => focus.includes(m)).length,
      }))
      .filter((row) => row.score > 0)
      .sort((a, b) => b.score - a.score || a.lift.name.localeCompare(b.lift.name));
    for (const row of scored) {
      if (picked.length >= count) break;
      if (used.has(row.lift.name)) continue;
      picked.push(row.lift);
      used.add(row.lift.name);
    }
  }

  // Fill with any remaining equipment-fit lifts if focus was too narrow.
  if (picked.length < count) {
    for (const lift of pool) {
      if (picked.length >= count) break;
      if (used.has(lift.name)) continue;
      picked.push(lift);
      used.add(lift.name);
    }
  }
  return picked;
}
