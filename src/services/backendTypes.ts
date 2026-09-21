import type { MuscleGroup } from "@/lib/muscles";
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
  WorkoutStatus,
  WorkoutType,
  WorkoutWithExercises,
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
};

export type WorkoutDraft = {
  type: WorkoutType;
  status?: WorkoutStatus;
  date?: DateString;
  user_feedback?: string | null;
  exercises: ExerciseDraft[];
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
  signOut(): Promise<void>;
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

  // --- streaks --------------------------------------------------------------
  recordStreakCheckin(userId: string, date: DateString): Promise<StreakResult>;
};
