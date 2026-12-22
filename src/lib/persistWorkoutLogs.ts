import { t } from "@/i18n";
import { isUniqueSetConflictError } from "@/lib/muscleIntelligence/writeProtocol";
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
    "[session] workout_sets persist failed; workout was not marked Completed",
    message,
  );
}

/** LatAm Spanish copy for a failed confirm / sets write. Retry is safe. */
export function sessionFinishErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (
    /Failed to save sets|confirm_workout_sets|workout_sets persist|AS-64|INVALID_CONFIRMATION|NOT_OWNER|NOT_AUTHENTICATED/i.test(
      message,
    )
  ) {
    return t("session.setsSaveError");
  }
  return error instanceof Error ? error.message : t("session.logError");
}

/**
 * Finish-path writes: the per-exercise summary is required, then confirmed
 * `workout_sets` + Muscle Intelligence events. A failed confirm must fail the
 * finish — never mark the workout Completed with 0 persisted sets.
 *
 * Unique-index conflicts on `(workout_exercise_id, set_index, COALESCE(side, ''))`
 * are treated as success so a retry after a dropped response is idempotent.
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
    if (isUniqueSetConflictError(error)) return updated;
    (io.onSetsError ?? logWorkoutSetsPersistError)(error);
    throw error instanceof Error ? error : new Error(String(error));
  }

  return updated;
}
