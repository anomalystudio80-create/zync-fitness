import { isTimedExercise } from "@/lib/exerciseLog";

/** Number of rotating pep-talk lines (`preWorkout.pep.0` … `preWorkout.pep.{n-1}` in i18n). */
export const PEP_TALK_COUNT = 5;

/**
 * Stable pick for the pre-workout pep line: same workout + same day → same line,
 * so it doesn't flicker on re-render, but it rotates across days/sessions.
 */
export function pepTalkIndex(seed: string, count = PEP_TALK_COUNT): number {
  if (count <= 0) return 0;
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % count;
}

export type PreviewExercise = {
  id: string;
  exercise_name: string;
  sets: number | null;
  reps: number | null;
  time_minutes: number | null;
  position?: number;
};

export type PreviewRow =
  | { id: string; name: string; kind: "lift"; sets: number; reps: number | null }
  | { id: string; name: string; kind: "timed"; minutes: number };

/** Exercises in plan order, skipping empty rows, shaped for the pre-workout card. */
export function previewRows(exercises: PreviewExercise[]): PreviewRow[] {
  return [...exercises]
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .flatMap<PreviewRow>((exercise) => {
      if (isTimedExercise(exercise)) {
        return [{ id: exercise.id, name: exercise.exercise_name, kind: "timed", minutes: exercise.time_minutes ?? 0 }];
      }
      const sets = exercise.sets ?? 0;
      if (sets <= 0 && (exercise.reps ?? 0) <= 0) return [];
      return [
        {
          id: exercise.id,
          name: exercise.exercise_name,
          kind: "lift",
          sets: Math.max(1, sets),
          reps: exercise.reps != null && exercise.reps > 0 ? exercise.reps : null,
        },
      ];
    });
}
