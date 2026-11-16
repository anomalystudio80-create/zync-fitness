import { MUSCLE_META, muscleLabel, type MuscleGroup } from "@/lib/muscles";
import { exerciseTonnage } from "@/lib/progress";
import type { FatigueSnapshot } from "@/services/database";
import type { WorkoutWithExercises } from "@/types/database";

const FRONT_GROUPS: MuscleGroup[] = [
  "chest",
  "shoulders",
  "biceps",
  "core",
  "quads",
  "calves",
  "forearms",
];

const BACK_GROUPS: MuscleGroup[] = [
  "back",
  "lats",
  "triceps",
  "glutes",
  "hamstrings",
  "calves",
  "shoulders",
  "forearms",
];

const FRONT_SET = new Set<MuscleGroup>(FRONT_GROUPS);
const BACK_SET = new Set<MuscleGroup>(BACK_GROUPS);

export type FlexCardData = {
  title: string;
  volumeKg: number;
  durationMin: number;
  streak: number;
  readinessBefore: number;
  readinessAfter: number;
  frontMuscles: MuscleGroup[];
  backMuscles: MuscleGroup[];
  insight: string;
  isRecovery: boolean;
  recapLines?: string[];
};

/** Viral session name from the muscles that actually got loaded. */
export function flexSessionTitle(workout: WorkoutWithExercises): string {
  if (workout.type === "Active Recovery") return "Active Recovery";

  const muscles = loadedMuscles(workout);
  if (muscles.length === 0) return "Session Complete";

  const lower = muscles.filter((muscle) => MUSCLE_META[muscle].region === "lower");
  const upper = muscles.filter((muscle) => MUSCLE_META[muscle].region === "upper");
  const core = muscles.filter((muscle) => MUSCLE_META[muscle].region === "core");

  const parts: string[] = [];
  if (lower.length > 0) parts.push("Legs");
  if (upper.length > 0) {
    const push = upper.some(
      (muscle) => muscle === "chest" || muscle === "shoulders" || muscle === "triceps",
    );
    const pull = upper.some(
      (muscle) => muscle === "back" || muscle === "lats" || muscle === "biceps",
    );
    if (push && !pull) parts.push("Push");
    else if (pull && !push) parts.push("Pull");
    else parts.push("Upper");
  }
  if (core.length > 0) parts.push("Core");

  if (parts.length === 0) {
    return muscles
      .slice(0, 2)
      .map((muscle) => muscleLabel(muscle))
      .join(" & ");
  }
  if (parts.length === 1) return `Heavy ${parts[0]}`;
  return `Heavy ${parts[0]} & ${parts.slice(1).join(" & ")}`;
}

export function flexDurationMinutes(workout: WorkoutWithExercises): number {
  const timed = workout.exercises.reduce(
    (sum, exercise) => sum + (exercise.time_minutes ?? 0),
    0,
  );
  if (timed > 0) return timed;

  const sets = workout.exercises.reduce(
    (sum, exercise) => sum + (exercise.sets ?? 0),
    0,
  );
  if (sets > 0) return Math.max(15, Math.round(sets * 2.5));
  return 20;
}

export function flexVolumeKg(workout: WorkoutWithExercises): number {
  return workout.exercises.reduce((sum, exercise) => sum + exerciseTonnage(exercise), 0);
}

export function readinessScore(snapshot: FatigueSnapshot | null | undefined): number {
  if (!snapshot) return 0;
  return Math.round(100 - snapshot.averageFatigue);
}

export function toFlexCardData(
  workout: WorkoutWithExercises,
  after: FatigueSnapshot,
  streak: number,
  before: FatigueSnapshot | null = null,
): FlexCardData {
  const targeted = loadedMuscles(workout);
  const preserved = (before?.heated ?? [])
    .map((state) => state.muscle_group)
    .filter((muscle) => !targeted.includes(muscle));

  return {
    title: flexSessionTitle(workout),
    volumeKg: Math.round(flexVolumeKg(workout)),
    durationMin: flexDurationMinutes(workout),
    streak,
    readinessBefore: readinessScore(before ?? after),
    readinessAfter: readinessScore(after),
    frontMuscles: targeted.filter((muscle) => FRONT_SET.has(muscle)),
    backMuscles: targeted.filter((muscle) => BACK_SET.has(muscle)),
    insight: flexInsight(workout, targeted, preserved),
    isRecovery: workout.type === "Active Recovery",
  };
}

function flexInsight(
  workout: WorkoutWithExercises,
  targeted: MuscleGroup[],
  preserved: MuscleGroup[],
): string {
  if (workout.type === "Active Recovery") {
    return "Recovery logged. Streak intact.";
  }

  const preservedName = preserved[0] ? muscleLabel(preserved[0]) : null;
  const targetedName = targeted[0] ? muscleLabel(targeted[0]) : null;

  if (preservedName && targetedName) {
    return `${preservedName} preserved. ${targetedName} targeted.`;
  }
  if (targetedName) return `${targetedName} targeted.`;
  return "Session complete.";
}

function loadedMuscles(workout: WorkoutWithExercises): MuscleGroup[] {
  const seen = new Set<MuscleGroup>();
  for (const exercise of workout.exercises) {
    for (const muscle of exercise.target_muscles) seen.add(muscle);
  }
  return [...seen];
}
