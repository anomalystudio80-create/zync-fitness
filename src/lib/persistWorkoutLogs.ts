import type { ExerciseLog } from "@/lib/exerciseLog";
import type { WorkoutExercise, WorkoutSetDraft } from "@/types/database";

export type PersistWorkoutLogIo = {
  writeSummary: (log: ExerciseLog) => Promise<WorkoutExercise>;
  writeSets: (rows: WorkoutSetDraft[]) => Promise<void>;
  onSetsError?: (error: unknown) => void;
};

export function logWorkoutSetsPersistError(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  console.warn(
    "[session] workout_sets persist failed; exercise summary was saved",
    message,
  );
}

/**
 * Finish-path writes: the per-exercise summary is required. Per-set rows are
 * best-effort — a failed insert (RLS, network, unique, …) must not fail the
 * session. Summaries are always flushed before any sets write is attempted.
 */
export async function persistLoggedExercises(
  logs: ExerciseLog[],
  setRows: WorkoutSetDraft[],
  io: PersistWorkoutLogIo,
): Promise<WorkoutExercise[]> {
  if (logs.length === 0) return [];

  const updated = await Promise.all(logs.map((log) => io.writeSummary(log)));

  if (setRows.length === 0) return updated;

  try {
    await io.writeSets(setRows);
  } catch (error) {
    (io.onSetsError ?? logWorkoutSetsPersistError)(error);
  }

  return updated;
}
