import { today } from "@/lib/dates";
import {
  isBioProfileComplete,
  isProfileComplete,
} from "@/lib/profileComplete";
import { FATIGUE, withDecayedFatigue } from "@/lib/fatigue";
import type { MuscleGroup } from "@/lib/muscles";
import type { LedgerEvent } from "@/lib/muscleIntelligence/types";
import type {
  Backend,
  FuelEntryDraft,
  FuelTargetDraft,
  MuscleStatePatch,
  ProfileDraft,
  StreakResult,
  WorkoutDraft,
} from "@/services/backendTypes";
import { mockBackend } from "@/services/mockBackend";
import { isSupabaseConfigured } from "@/services/supabase";
import { supabaseBackend } from "@/services/supabaseBackend";
import type {
  DateString,
  MuscleState,
  UserProfile,
  Workout,
  WorkoutExercise,
  WorkoutSet,
  WorkoutSetDraft,
  WorkoutWithExercises,
  CoachMessage,
  FuelEntry,
  FuelTarget,
  SleepNight,
} from "@/types/database";

/**
 * The single switch between offline and live data. Add Supabase credentials to
 * `.env` and every function below starts hitting Postgres instead.
 */
export const backend: Backend = isSupabaseConfigured
  ? supabaseBackend
  : mockBackend;

export const isUsingMockData = backend.isMock;

/** Wipe the offline demo back to its seeded state. No-op on live Supabase. */
export async function resetMockDatabase(): Promise<void> {
  if (!backend.isMock) return;
  await mockBackend.reset();
}

// --- profile ----------------------------------------------------------------

export function fetchProfile(userId: string): Promise<UserProfile | null> {
  return backend.getProfile(userId);
}

export function saveProfile(
  userId: string,
  draft: ProfileDraft,
): Promise<UserProfile> {
  return backend.saveProfile(userId, draft);
}

export { isBioProfileComplete, isProfileComplete };

// --- muscle states ----------------------------------------------------------

export type MuscleStateMap = Record<MuscleGroup, MuscleState>;

export type FatigueSnapshot = {
  states: MuscleState[];
  /** Keyed lookup for the 3D avatar, which resolves per mesh. */
  byMuscle: Partial<MuscleStateMap>;
  /** Above the heatmap threshold (>50): injected into the trainer prompt. */
  heated: MuscleState[];
  /** Above the AI avoid threshold (>60): the model must not load these. */
  fatigued: MuscleState[];
  /** Between fresh and heatmap: light work only. */
  recovering: MuscleState[];
  /** Under the fresh ceiling: safe to load today. */
  fresh: MuscleState[];
  /** Mean fatigue across all groups, for the dashboard readiness figure. */
  averageFatigue: number;
};

/**
 * Stored fatigue is a reading from the last session, so every read ages it
 * forward before anything downstream sees it.
 */
export async function fetchMuscleStates(userId: string): Promise<MuscleState[]> {
  const states = await backend.getMuscleStates(userId);
  const now = new Date();
  return states.map((state) => withDecayedFatigue(state, now));
}

export async function fetchFatigueSnapshot(
  userId: string,
): Promise<FatigueSnapshot> {
  const states = await fetchMuscleStates(userId);

  const byMuscle: Partial<MuscleStateMap> = {};
  for (const state of states) byMuscle[state.muscle_group] = state;

  const total = states.reduce((sum, state) => sum + state.fatigue_level, 0);

  return {
    states,
    byMuscle,
    heated: states
      .filter((state) => state.fatigue_level > FATIGUE.HEATMAP)
      .sort((a, b) => b.fatigue_level - a.fatigue_level),
    fatigued: states
      .filter((state) => state.fatigue_level > FATIGUE.AI_AVOID)
      .sort((a, b) => b.fatigue_level - a.fatigue_level),
    recovering: states
      .filter(
        (state) =>
          state.fatigue_level > FATIGUE.FRESH_MAX &&
          state.fatigue_level <= FATIGUE.HEATMAP,
      )
      .sort((a, b) => b.fatigue_level - a.fatigue_level),
    fresh: states
      .filter((state) => state.fatigue_level <= FATIGUE.FRESH_MAX)
      .sort((a, b) => a.fatigue_level - b.fatigue_level),
    averageFatigue: states.length > 0 ? total / states.length : 0,
  };
}

export function patchMuscleStates(
  userId: string,
  patches: MuscleStatePatch[],
): Promise<MuscleState[]> {
  return backend.patchMuscleStates(userId, patches);
}

// --- workouts ---------------------------------------------------------------

export function fetchWorkoutForDate(
  userId: string,
  date: DateString = today(),
): Promise<WorkoutWithExercises | null> {
  return backend.getWorkoutForDate(userId, date);
}

export function fetchTodayWorkout(
  userId: string,
): Promise<WorkoutWithExercises | null> {
  return backend.getWorkoutForDate(userId, today());
}

export function fetchRecentWorkouts(
  userId: string,
  limit = 14,
): Promise<WorkoutWithExercises[]> {
  return backend.getRecentWorkouts(userId, limit);
}

export function fetchWorkoutsInRange(
  userId: string,
  from: DateString,
  to: DateString,
): Promise<WorkoutWithExercises[]> {
  return backend.getWorkoutsInRange(userId, from, to);
}

export function createWorkout(
  userId: string,
  draft: WorkoutDraft,
): Promise<WorkoutWithExercises> {
  return backend.createWorkout(userId, draft);
}

export function updateWorkout(
  workoutId: string,
  patch: Partial<Pick<Workout, "status" | "user_feedback">>,
): Promise<Workout> {
  return backend.updateWorkout(workoutId, patch);
}

export function updateExercise(
  exerciseId: string,
  patch: Partial<
    Pick<WorkoutExercise, "sets" | "reps" | "weight_used" | "time_minutes">
  >,
): Promise<WorkoutExercise> {
  return backend.updateExercise(exerciseId, patch);
}

export function insertWorkoutSets(
  userId: string,
  workoutId: string,
  rows: WorkoutSetDraft[],
): Promise<void> {
  return backend.insertWorkoutSets(userId, workoutId, rows);
}

export function fetchWorkoutSets(workoutId: string): Promise<WorkoutSet[]> {
  return backend.getWorkoutSets(workoutId);
}

/** Confirmed `workout_sets` for completed sessions only. Empty on fetch errors. */
export async function fetchCompletedWorkoutSets(
  workouts: readonly WorkoutWithExercises[],
): Promise<WorkoutSet[]> {
  const completed = workouts.filter((workout) => workout.status === "Completed");
  if (completed.length === 0) return [];
  const batches = await Promise.all(
    completed.map((workout) => fetchWorkoutSets(workout.id).catch(() => [] as WorkoutSet[])),
  );
  return batches.flat();
}

export function fetchMuscleIntelligenceEvents(
  userId: string,
): Promise<LedgerEvent[]> {
  return backend.getMuscleIntelligenceEvents(userId);
}

// --- streaks ----------------------------------------------------------------

/**
 * Called for a completed workout *and* for a checked-in rest day. That shared
 * path is the entire smart-streak feature: see `lib/streaks`.
 */
export function recordStreakCheckin(
  userId: string,
  date: DateString = today(),
): Promise<StreakResult> {
  return backend.recordStreakCheckin(userId, date);
}

// --- coach thread -----------------------------------------------------------

export function fetchChatHistory(
  userId: string,
  limit?: number,
): Promise<CoachMessage[]> {
  return backend.fetchChatHistory(userId, limit);
}

export function saveMessage(
  userId: string,
  role: CoachMessage["role"],
  content: string,
): Promise<CoachMessage> {
  return backend.saveMessage(userId, role, content);
}

export function clearChatHistory(userId: string): Promise<void> {
  return backend.clearChatHistory(userId);
}

export function fetchFuelTarget(userId: string): Promise<FuelTarget | null> {
  return backend.getFuelTarget(userId);
}

export function saveFuelTarget(
  userId: string,
  draft: FuelTargetDraft,
): Promise<FuelTarget> {
  return backend.saveFuelTarget(userId, draft);
}

export function fetchFuelEntries(
  userId: string,
  date: DateString,
): Promise<FuelEntry[]> {
  return backend.getFuelEntries(userId, date);
}

export function fetchFuelEntriesInRange(
  userId: string,
  from: DateString,
  to: DateString,
): Promise<FuelEntry[]> {
  return backend.getFuelEntriesInRange(userId, from, to);
}

export function addFuelEntry(
  userId: string,
  draft: FuelEntryDraft,
): Promise<FuelEntry> {
  return backend.addFuelEntry(userId, draft);
}

export function addFuelEntries(
  userId: string,
  drafts: FuelEntryDraft[],
): Promise<FuelEntry[]> {
  return backend.addFuelEntries(userId, drafts);
}

export function deleteFuelEntry(entryId: string): Promise<void> {
  return backend.deleteFuelEntry(entryId);
}

export function fetchSleepCheck(
  userId: string,
  date: DateString,
): Promise<SleepNight | null> {
  return backend.getSleepCheck(userId, date);
}

export function saveSleepCheck(
  userId: string,
  date: DateString,
  night: SleepNight,
): Promise<void> {
  return backend.saveSleepCheck(userId, date, night);
}

export function clearSleepChecks(userId: string): Promise<void> {
  return backend.clearSleepChecks(userId);
}
