import { useEffect, useMemo, useState } from "react";

import {
  beatLastSession,
  insightsFromLogs,
  type BeatLastSessionCue,
  type MuscleInsightsSnapshot,
} from "@/lib/muscleIntelligence/insights";
import { readLocalPrefs } from "@/services/localPrefs";
import {
  fetchCompletedWorkoutSets,
  fetchMuscleIntelligenceEvents,
} from "@/services/database";
import type { WeightUnit } from "@/lib/units";
import type { WorkoutExercise, WorkoutSet, WorkoutWithExercises } from "@/types/database";

export function useMuscleInsights(
  userId: string | null,
  workouts: readonly WorkoutWithExercises[],
  pending?: WorkoutWithExercises | null,
) {
  const [insights, setInsights] = useState<MuscleInsightsSnapshot | null>(null);
  const [cues, setCues] = useState<Record<string, BeatLastSessionCue>>({});
  const [unit, setUnit] = useState<WeightUnit>("kg");

  const historyKey = useMemo(
    () => workouts.map((workout) => `${workout.id}:${workout.status}:${workout.date}`).join("|"),
    [workouts],
  );
  const pendingKey = pending
    ? `${pending.id}:${pending.exercises.map((exercise) => exercise.id).join(",")}`
    : "";

  useEffect(() => {
    if (!userId) {
      setInsights(null);
      setCues({});
      return;
    }
    let live = true;
    void (async () => {
      const [sets, prefs, persisted] = await Promise.all([
        fetchCompletedWorkoutSets(workouts),
        readLocalPrefs(userId),
        fetchMuscleIntelligenceEvents(userId).catch(() => []),
      ]);
      if (!live) return;
      setInsights(
        insightsFromLogs({
          userId,
          workouts,
          sets,
          persistedEvents: persisted,
        }),
      );
      setUnit(prefs.weightUnit);
      setCues(
        pending
          ? cuesForExercises(pending.exercises, workouts, sets, prefs.weightUnit, pending.id, userId)
          : {},
      );
    })();
    return () => {
      live = false;
    };
    // historyKey / pendingKey capture identity; workouts & pending are read inside.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, historyKey, pendingKey]);

  return { insights, cues, unit };
}

export function cuesForExercises(
  exercises: readonly WorkoutExercise[],
  workouts: readonly WorkoutWithExercises[],
  sets: readonly WorkoutSet[],
  unit: WeightUnit,
  currentWorkoutId?: string,
  userId?: string,
): Record<string, BeatLastSessionCue> {
  const next: Record<string, BeatLastSessionCue> = {};
  for (const exercise of exercises) {
    const cue = beatLastSession({
      exerciseName: exercise.exercise_name,
      workouts,
      sets,
      currentWorkoutId,
      unit,
      plannedReps: exercise.reps,
      userId,
    });
    if (cue) next[exercise.id] = cue;
  }
  return next;
}
