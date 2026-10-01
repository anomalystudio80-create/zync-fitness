import { today } from "@/lib/dates";
import { pickSwapLift } from "@/lib/liftSwaps";
import { normalizeMuscleGroups, muscleLabel, type MuscleGroup } from "@/lib/muscles";
import type { WorkoutDraft } from "@/services/backendTypes";
import type { ProtocolDay, TrainingProtocol } from "@/services/aiCoach";
import type { DateString, WorkoutWithExercises } from "@/types/database";

/** Unique local dates with a finished training session, strictly before `before`. */
export function completedTrainingDates(
  recent: WorkoutWithExercises[],
  before: DateString = today(),
): DateString[] {
  const dates = new Set<DateString>();
  for (const workout of recent) {
    if (
      workout.status === "Completed" &&
      workout.type === "Workout" &&
      workout.date < before
    ) {
      dates.add(workout.date);
    }
  }
  return [...dates].sort();
}

export function completedTrainingCount(
  recent: WorkoutWithExercises[],
  before: DateString = today(),
): number {
  return completedTrainingDates(recent, before).length;
}

/**
 * Next protocol day from finished training days in local calendar order.
 * Recovery check-ins and unfinished Pending rows do not advance the split.
 */
export function activeProtocolDay(
  protocol: TrainingProtocol,
  recent: WorkoutWithExercises[],
  onDate: DateString = today(),
): ProtocolDay {
  return protocol.split[completedTrainingCount(recent, onDate) % 3];
}

export function protocolDayMuscleGroups(day: ProtocolDay): MuscleGroup[] {
  return normalizeMuscleGroups(
    day.exercises.flatMap((exercise) => exercise.target_muscles),
  );
}

export function protocolDayMuscles(day: ProtocolDay): string {
  const labels = protocolDayMuscleGroups(day).map((muscle) => muscleLabel(muscle));
  if (labels.length > 0) return labels.join(" · ");
  return day.focus;
}

export function protocolToWorkoutDraft(
  day: ProtocolDay,
  date: DateString = today(),
): WorkoutDraft {
  return {
    type: "Workout",
    status: "Pending",
    date,
    exercises: day.exercises.map((exercise) => ({
      exercise_name: exercise.name,
      sets: exercise.sets,
      reps: parseReps(exercise.reps),
      target_muscles: normalizeMuscleGroups(exercise.target_muscles),
    })),
  };
}

function fingerprint(names: readonly string[]): string {
  return names
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean)
    .sort()
    .join("|");
}

/** Protocol split day whose lifts match this workout, if any. */
export function matchingProtocolDay(
  workout: WorkoutWithExercises,
  protocol: TrainingProtocol,
): ProtocolDay | null {
  if (workout.type !== "Workout") return null;
  const pendingFp = fingerprint(
    workout.exercises.map((exercise) => exercise.exercise_name),
  );
  if (!pendingFp) return null;
  return (
    protocol.split.find(
      (day) => fingerprint(day.exercises.map((exercise) => exercise.name)) === pendingFp,
    ) ?? null
  );
}

/** True when the pending plan is an unmodified older protocol day. */
export function pendingMatchesOlderProtocolDay(
  workout: WorkoutWithExercises,
  protocol: TrainingProtocol,
  activeDay: ProtocolDay,
): boolean {
  if (workout.status !== "Pending" || workout.type !== "Workout") return false;
  const match = matchingProtocolDay(workout, protocol);
  return Boolean(match && match.day !== activeDay.day);
}

/**
 * Protocol day as the base, user targets loaded first, cooked groups avoided.
 */
export function retargetProtocolDraft(
  day: ProtocolDay,
  targets: MuscleGroup[],
  avoid: MuscleGroup[],
  date: DateString = today(),
): WorkoutDraft {
  const avoidSet = new Set(avoid);
  const safeTargets = targets.filter((muscle) => !avoidSet.has(muscle));
  const base = protocolToWorkoutDraft(day, date);
  const kept = base.exercises.filter(
    (exercise) => !exercise.target_muscles.some((muscle) => avoidSet.has(muscle)),
  );

  const used = new Set(kept.map((exercise) => exercise.exercise_name.toLowerCase()));
  const extras = [];
  for (const muscle of safeTargets) {
    if (kept.some((exercise) => exercise.target_muscles.includes(muscle))) continue;
    const swap = pickSwapLift([muscle], avoidSet, used);
    if (!swap) continue;
    extras.push({
      exercise_name: swap.exercise_name,
      sets: swap.sets,
      reps: swap.reps,
      target_muscles: swap.target_muscles,
    });
    used.add(swap.exercise_name.toLowerCase());
  }

  const exercises = [...extras, ...kept].slice(0, 5);
  return {
    ...base,
    date,
    exercises: exercises.length > 0 ? exercises : base.exercises.slice(0, 5),
  };
}

function parseReps(reps: string): number | null {
  const match = reps.match(/\d+/);
  if (!match) return null;
  const parsed = Number.parseInt(match[0], 10);
  return Number.isFinite(parsed) ? parsed : null;
}
