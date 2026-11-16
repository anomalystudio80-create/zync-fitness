import type { MuscleGroup } from "@/lib/muscles";
import type { TrainerExercise } from "@/services/ai/types";
import type { Equipment } from "@/types/database";

export type SwapGear = "barbell" | "dumbbell" | "bodyweight";

export type SwapLift = {
  exercise_name: string;
  target_muscles: MuscleGroup[];
  sets: number;
  reps: number;
  gear: SwapGear;
};

/** Small catalog for retargeting and for swapping cooked lifts. Not recovery. */
const SWAP_LIFTS: SwapLift[] = [
  { exercise_name: "Goblet Squat", target_muscles: ["quads", "glutes", "core"], sets: 3, reps: 10, gear: "dumbbell" },
  { exercise_name: "Bodyweight Squat", target_muscles: ["quads", "glutes", "core"], sets: 3, reps: 12, gear: "bodyweight" },
  { exercise_name: "Romanian Deadlift", target_muscles: ["hamstrings", "glutes"], sets: 3, reps: 8, gear: "barbell" },
  { exercise_name: "Dumbbell Romanian Deadlift", target_muscles: ["hamstrings", "glutes"], sets: 3, reps: 8, gear: "dumbbell" },
  { exercise_name: "Walking Lunge", target_muscles: ["quads", "glutes"], sets: 3, reps: 10, gear: "bodyweight" },
  { exercise_name: "Hip Thrust", target_muscles: ["glutes", "hamstrings"], sets: 3, reps: 10, gear: "dumbbell" },
  { exercise_name: "Standing Calf Raise", target_muscles: ["calves"], sets: 3, reps: 12, gear: "bodyweight" },
  { exercise_name: "Incline Dumbbell Press", target_muscles: ["chest", "shoulders"], sets: 3, reps: 10, gear: "dumbbell" },
  { exercise_name: "Push-Up", target_muscles: ["chest", "triceps", "shoulders"], sets: 3, reps: 10, gear: "bodyweight" },
  { exercise_name: "Overhead Press", target_muscles: ["shoulders", "triceps"], sets: 3, reps: 8, gear: "barbell" },
  { exercise_name: "Dumbbell Overhead Press", target_muscles: ["shoulders", "triceps"], sets: 3, reps: 8, gear: "dumbbell" },
  { exercise_name: "Pike Push-Up", target_muscles: ["shoulders", "triceps"], sets: 3, reps: 8, gear: "bodyweight" },
  { exercise_name: "Lateral Raise", target_muscles: ["shoulders"], sets: 3, reps: 12, gear: "dumbbell" },
  { exercise_name: "Pull-Up", target_muscles: ["lats", "biceps", "back"], sets: 3, reps: 8, gear: "bodyweight" },
  { exercise_name: "Chest-Supported Row", target_muscles: ["back", "lats", "biceps"], sets: 3, reps: 10, gear: "barbell" },
  { exercise_name: "Dumbbell Row", target_muscles: ["back", "lats", "biceps"], sets: 3, reps: 10, gear: "dumbbell" },
  { exercise_name: "Inverted Row", target_muscles: ["back", "lats", "biceps"], sets: 3, reps: 10, gear: "bodyweight" },
  { exercise_name: "Lat Pulldown", target_muscles: ["lats", "biceps"], sets: 3, reps: 10, gear: "barbell" },
  { exercise_name: "Barbell Curl", target_muscles: ["biceps"], sets: 3, reps: 10, gear: "barbell" },
  { exercise_name: "Dumbbell Curl", target_muscles: ["biceps"], sets: 3, reps: 10, gear: "dumbbell" },
  { exercise_name: "Cable Triceps Pushdown", target_muscles: ["triceps"], sets: 3, reps: 12, gear: "barbell" },
  { exercise_name: "Dumbbell Triceps Extension", target_muscles: ["triceps"], sets: 3, reps: 12, gear: "dumbbell" },
  { exercise_name: "Close-Grip Push-Up", target_muscles: ["triceps", "chest"], sets: 3, reps: 12, gear: "bodyweight" },
  { exercise_name: "Hanging Knee Raise", target_muscles: ["core"], sets: 3, reps: 12, gear: "bodyweight" },
];

export function liftFitsEquipment(gear: SwapGear, equipment: Equipment[] | undefined): boolean {
  if (!equipment || equipment.length === 0 || equipment.includes("full_gym")) return true;
  if (gear === "barbell") return false;
  if (gear === "dumbbell") return equipment.includes("dumbbells");
  return true;
}

function hitsAvoid(muscles: MuscleGroup[], avoid: Set<MuscleGroup>): boolean {
  return muscles.some((muscle) => avoid.has(muscle));
}

function overlapScore(lift: SwapLift, prefer: MuscleGroup[]): number {
  if (prefer.length === 0) return 0;
  return lift.target_muscles.filter((muscle) => prefer.includes(muscle)).length;
}

export function pickSwapLift(
  prefer: MuscleGroup[],
  avoid: Set<MuscleGroup>,
  usedNames: Set<string>,
  equipment?: Equipment[],
): SwapLift | null {
  const ranked = SWAP_LIFTS.filter(
    (lift) =>
      !hitsAvoid(lift.target_muscles, avoid) &&
      !usedNames.has(lift.exercise_name.toLowerCase()) &&
      liftFitsEquipment(lift.gear, equipment),
  ).sort((a, b) => overlapScore(b, prefer) - overlapScore(a, prefer));

  if (prefer.length > 0) {
    const matched = ranked.find((lift) => overlapScore(lift, prefer) > 0);
    if (matched) return matched;
  }
  return ranked[0] ?? null;
}

/**
 * Replace cooked lifts. Never collapses a training plan into the canned
 * walk/mobility recovery — that path is only for an explicit rest request.
 */
export function swapBlockedExercises(
  exercises: TrainerExercise[],
  avoid: Set<MuscleGroup>,
  prefer: MuscleGroup[] = [],
): TrainerExercise[] {
  if (avoid.size === 0) return exercises.slice(0, 5);

  const used = new Set<string>();
  const next: TrainerExercise[] = [];

  for (const exercise of exercises) {
    if (!hitsAvoid(exercise.target_muscles, avoid)) {
      next.push(exercise);
      used.add(exercise.exercise_name.toLowerCase());
      continue;
    }

    const preferHere = prefer.length
      ? prefer
      : exercise.target_muscles.filter((muscle) => !avoid.has(muscle));
    const swap = pickSwapLift(preferHere, avoid, used);
    if (!swap) continue;

    next.push({
      exercise_name: swap.exercise_name,
      sets: exercise.sets ?? swap.sets,
      reps: exercise.reps ?? swap.reps,
      time_minutes: null,
      target_muscles: swap.target_muscles,
    });
    used.add(swap.exercise_name.toLowerCase());
  }

  if (next.length > 0) return next.slice(0, 5);
  return exercises.slice(0, 5);
}
