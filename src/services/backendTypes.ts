import type { MuscleGroup } from "@/lib/muscles";
import type { LedgerEvent } from "@/lib/muscleIntelligence/types";
import type {
  BiologicalSex,
  DateString,
  Equipment,
  ExperienceLevel,
  MuscleState,
  Objective,
  SessionMinutes,
  UserProfile,
  Workout,
  WorkoutExercise,
  WorkoutSet,
  WorkoutSetDraft,
  WorkoutStatus,
  WorkoutType,
  WorkoutWithExercises,
  CoachMessage,
  FuelEntry,
  FuelSlot,
  FuelSource,
  FuelTarget,
  SleepNight,
} from "@/types/database";

export type Session = {
  userId: string;
  email: string | null;
  /** True when served by the offline mock backend. Surfaced in the UI. */
  isMock: boolean;
};

export type ProfileDraft = {
  objective: Objective;
  biological_sex?: BiologicalSex | null;
  age: number | null;
  weight_kg: number | null;
  height_cm: number | null;
  display_name?: string | null;
  experience?: ExperienceLevel;
  equipment?: Equipment[];
  session_minutes?: SessionMinutes;
};

export type MuscleStatePatch = {
  muscle_group: MuscleGroup;
  fatigue_level?: number;
  growth_level?: number;
};

export type ExerciseDraft = {
  exercise_name: string;
  sets?: number | null;
  reps?: number | null;
  weight_used?: number | null;
  time_minutes?: number | null;
  target_muscles: MuscleGroup[];
  /** Custom-name primary. Catalog lifts leave this unset. */
  primaryMuscle?: MuscleGroup | null;
};

export type WorkoutDraft = {
  type: WorkoutType;
  status?: WorkoutStatus;
  date?: DateString;
  user_feedback?: string | null;
  exercises: ExerciseDraft[];
};

export type FuelTargetDraft = {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
};

export type FuelEntryDraft = {
  date: DateString;
  slot: FuelSlot;
  name: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  grams?: number | null;
  source?: FuelSource;
};

export type StreakResult = {
  current_streak: number;
  last_streak_date: DateString;
  /** False when the user had already checked in for this date. */
  incremented: boolean;
};

/**
 * Both the Supabase and mock implementations satisfy this contract, so screens
 * and hooks never branch on which one is live.
 */
export type Backend = {
  readonly isMock: boolean;

  // --- auth -----------------------------------------------------------------
  getSession(): Promise<Session | null>;
  signIn(email: string, password: string): Promise<Session>;
  signUp(email: string, password: string): Promise<Session>;
  /** Native Sign in with Apple: exchanges Apple's identity token for a session. */
  signInWithApple(
    identityToken: string,
    rawNonce: string,
    fullName?: string | null,
  ): Promise<Session>;
  signOut(): Promise<void>;
  /** Permanently delete the signed-in account and all of its data. */
  deleteAccount(): Promise<void>;
  onAuthStateChange(listener: (session: Session | null) => void): () => void;

  // --- profile --------------------------------------------------------------
  getProfile(userId: string): Promise<UserProfile | null>;
  saveProfile(userId: string, draft: ProfileDraft): Promise<UserProfile>;

  // --- muscle states --------------------------------------------------------
  getMuscleStates(userId: string): Promise<MuscleState[]>;
  patchMuscleStates(
    userId: string,
    patches: MuscleStatePatch[],
  ): Promise<MuscleState[]>;

  // --- workouts -------------------------------------------------------------
  getWorkoutForDate(
    userId: string,
    date: DateString,
  ): Promise<WorkoutWithExercises | null>;
  getRecentWorkouts(
    userId: string,
    limit?: number,
  ): Promise<WorkoutWithExercises[]>;
  getWorkoutsInRange(
    userId: string,
    from: DateString,
    to: DateString,
  ): Promise<WorkoutWithExercises[]>;
  createWorkout(
    userId: string,
    draft: WorkoutDraft,
  ): Promise<WorkoutWithExercises>;
  updateWorkout(
    workoutId: string,
    patch: Partial<Pick<Workout, "status" | "user_feedback">>,
  ): Promise<Workout>;
  updateExercise(
    exerciseId: string,
    patch: Partial<
      Pick<WorkoutExercise, "sets" | "reps" | "weight_used" | "time_minutes">
    >,
  ): Promise<WorkoutExercise>;
  /**
   * Insert confirmed working sets. Finish never deletes first, so a failed
   * insert cannot wipe rows. Throws on error — the finish path must not mark
   * the workout Completed when this fails. Unique-index retries are no-ops.
   */
  insertWorkoutSets(
    userId: string,
    workoutId: string,
    rows: WorkoutSetDraft[],
  ): Promise<void>;
  getWorkoutSets(workoutId: string): Promise<WorkoutSet[]>;
  getMuscleIntelligenceEvents(userId: string): Promise<LedgerEvent[]>;

  // --- streaks --------------------------------------------------------------
  recordStreakCheckin(userId: string, date: DateString): Promise<StreakResult>;

  // --- coach thread ---------------------------------------------------------
  fetchChatHistory(userId: string, limit?: number): Promise<CoachMessage[]>;
  saveMessage(
    userId: string,
    role: CoachMessage["role"],
    content: string,
  ): Promise<CoachMessage>;
  clearChatHistory(userId: string): Promise<void>;

  // --- fuel -----------------------------------------------------------------
  getFuelTarget(userId: string): Promise<FuelTarget | null>;
  saveFuelTarget(userId: string, draft: FuelTargetDraft): Promise<FuelTarget>;
  getFuelEntries(userId: string, date: DateString): Promise<FuelEntry[]>;
  getFuelEntriesInRange(
    userId: string,
    from: DateString,
    to: DateString,
  ): Promise<FuelEntry[]>;
  addFuelEntry(userId: string, draft: FuelEntryDraft): Promise<FuelEntry>;
  /** All-or-nothing meal insert. Empty drafts are a no-op. */
  addFuelEntries(userId: string, drafts: FuelEntryDraft[]): Promise<FuelEntry[]>;
  deleteFuelEntry(entryId: string): Promise<void>;

  // --- sleep ----------------------------------------------------------------
  getSleepCheck(userId: string, date: DateString): Promise<SleepNight | null>;
  saveSleepCheck(userId: string, date: DateString, night: SleepNight): Promise<void>;
  clearSleepChecks(userId: string): Promise<void>;
};
