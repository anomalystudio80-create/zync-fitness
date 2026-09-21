import type { PostgrestError, Session as AuthSession } from "@supabase/supabase-js";

import { today } from "@/lib/dates";
import { clampFatigue, clampGrowth } from "@/lib/fatigue";
import { normalizeMuscleGroups } from "@/lib/muscles";
import { hydrateProfile } from "@/lib/profilePrefs";
import type {
  Backend,
  MuscleStatePatch,
  ProfileDraft,
  Session,
  StreakResult,
  WorkoutDraft,
} from "@/services/backendTypes";
import { getSupabase } from "@/services/supabase";
import type {
  DateString,
  MuscleState,
  UserProfile,
  Workout,
  WorkoutExercise,
  WorkoutWithExercises,
} from "@/types/database";

function toSession(session: AuthSession | null): Session | null {
  if (!session?.user) return null;
  return {
    userId: session.user.id,
    email: session.user.email ?? null,
    isMock: false,
  };
}

function unwrap<T>(data: T | null, error: PostgrestError | null, context: string): T {
  if (error) throw new Error(`${context}: ${error.message}`);
  if (data === null) throw new Error(`${context}: no data returned`);
  return data;
}

/**
 * Real Supabase implementation. Row level security means every query here is
 * implicitly scoped to the signed-in user; the explicit `user_id` filters are
 * belt-and-braces and keep the queries index-friendly.
 */
class SupabaseBackend implements Backend {
  readonly isMock = false;

  // --- auth -----------------------------------------------------------------

  async getSession(): Promise<Session | null> {
    const { data, error } = await getSupabase().auth.getSession();
    if (error) throw new Error(`Failed to read session: ${error.message}`);
    return toSession(data.session);
  }

  async signIn(email: string, password: string): Promise<Session> {
    const { data, error } = await getSupabase().auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw new Error(error.message);

    const session = toSession(data.session);
    if (!session) throw new Error("Sign in succeeded but no session returned");
    return session;
  }

  async signUp(email: string, password: string): Promise<Session> {
    const { data, error } = await getSupabase().auth.signUp({ email, password });
    if (error) throw new Error(error.message);

    const session = toSession(data.session);
    if (!session) {
      // Email confirmation is on: there is no session until the link is used.
      throw new Error(
        "Account created. Confirm your email address, then sign in.",
      );
    }
    return session;
  }

  async signOut(): Promise<void> {
    const { error } = await getSupabase().auth.signOut();
    if (error) throw new Error(error.message);
  }

  onAuthStateChange(listener: (session: Session | null) => void): () => void {
    const { data } = getSupabase().auth.onAuthStateChange((_event, session) => {
      listener(toSession(session));
    });
    return () => data.subscription.unsubscribe();
  }

  // --- profile --------------------------------------------------------------

  async getProfile(userId: string): Promise<UserProfile | null> {
    const { data, error } = await getSupabase()
      .from("users")
      .select("*")
      .eq("id", userId)
      .maybeSingle();

    if (error) throw new Error(`Failed to load profile: ${error.message}`);
    return data ? hydrateProfile(data) : null;
  }

  async saveProfile(userId: string, draft: ProfileDraft): Promise<UserProfile> {
    // biological_sex is not on the live users table yet — keep it on the
    // returned row so the client store can persist it in local prefs.
    const { biological_sex, ...safeDraft } = draft;
    const { data, error } = await getSupabase()
      .from("users")
      .upsert({ id: userId, ...safeDraft }, { onConflict: "id" })
      .select("*")
      .single();

    const saved = hydrateProfile(unwrap(data, error, "Failed to save profile"));
    return {
      ...saved,
      biological_sex:
        biological_sex !== undefined ? biological_sex : saved.biological_sex,
    };
  }

  // --- muscle states --------------------------------------------------------

  async getMuscleStates(userId: string): Promise<MuscleState[]> {
    const { data, error } = await getSupabase()
      .from("muscle_states")
      .select("*")
      .eq("user_id", userId)
      .order("muscle_group", { ascending: true });

    return unwrap(data, error, "Failed to load muscle states");
  }

  async patchMuscleStates(
    userId: string,
    patches: MuscleStatePatch[],
  ): Promise<MuscleState[]> {
    if (patches.length === 0) return this.getMuscleStates(userId);

    const existing = await this.getMuscleStates(userId);
    const byMuscle = new Map(existing.map((state) => [state.muscle_group, state]));

    const rows = patches.map((patch) => {
      const current = byMuscle.get(patch.muscle_group);
      return {
        user_id: userId,
        muscle_group: patch.muscle_group,
        fatigue_level: clampFatigue(
          patch.fatigue_level ?? current?.fatigue_level ?? 0,
        ),
        growth_level: clampGrowth(patch.growth_level ?? current?.growth_level ?? 1),
        last_updated: new Date().toISOString(),
      };
    });

    const { error } = await getSupabase()
      .from("muscle_states")
      .upsert(rows, { onConflict: "user_id,muscle_group" });

    if (error) throw new Error(`Failed to update muscle states: ${error.message}`);
    return this.getMuscleStates(userId);
  }

  // --- workouts -------------------------------------------------------------

  private async fetchExercises(workoutIds: string[]): Promise<WorkoutExercise[]> {
    if (workoutIds.length === 0) return [];

    const { data, error } = await getSupabase()
      .from("workout_exercises")
      .select("*")
      .in("workout_id", workoutIds)
      .order("position", { ascending: true });

    return unwrap(data, error, "Failed to load exercises");
  }

  private async hydrate(workouts: Workout[]): Promise<WorkoutWithExercises[]> {
    const exercises = await this.fetchExercises(workouts.map((w) => w.id));
    const grouped = new Map<string, WorkoutExercise[]>();
    for (const exercise of exercises) {
      const list = grouped.get(exercise.workout_id) ?? [];
      list.push(exercise);
      grouped.set(exercise.workout_id, list);
    }
    return workouts.map((workout) => ({
      ...workout,
      exercises: grouped.get(workout.id) ?? [],
    }));
  }

  async getWorkoutForDate(
    userId: string,
    date: DateString,
  ): Promise<WorkoutWithExercises | null> {
    const { data, error } = await getSupabase()
      .from("workouts")
      .select("*")
      .eq("user_id", userId)
      .eq("date", date)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw new Error(`Failed to load workout: ${error.message}`);
    if (!data) return null;

    const [hydrated] = await this.hydrate([data]);
    return hydrated ?? null;
  }

  async getRecentWorkouts(
    userId: string,
    limit = 14,
  ): Promise<WorkoutWithExercises[]> {
    const { data, error } = await getSupabase()
      .from("workouts")
      .select("*")
      .eq("user_id", userId)
      .order("date", { ascending: false })
      .limit(limit);

    return this.hydrate(unwrap(data, error, "Failed to load workout history"));
  }

  async getWorkoutsInRange(
    userId: string,
    from: DateString,
    to: DateString,
  ): Promise<WorkoutWithExercises[]> {
    const { data, error } = await getSupabase()
      .from("workouts")
      .select("*")
      .eq("user_id", userId)
      .gte("date", from)
      .lte("date", to)
      .order("date", { ascending: false });

    return this.hydrate(unwrap(data, error, "Failed to load workout range"));
  }

  async createWorkout(
    userId: string,
    draft: WorkoutDraft,
  ): Promise<WorkoutWithExercises> {
    const supabase = getSupabase();
    const date = draft.date ?? today();

    // Replace any existing plan for the day; cascade removes its exercises.
    const { error: deleteError } = await supabase
      .from("workouts")
      .delete()
      .eq("user_id", userId)
      .eq("date", date);
    if (deleteError) {
      throw new Error(`Failed to clear existing plan: ${deleteError.message}`);
    }

    const { data: workout, error: insertError } = await supabase
      .from("workouts")
      .insert({
        user_id: userId,
        type: draft.type,
        status: draft.status ?? "Pending",
        date,
        user_feedback: draft.user_feedback ?? null,
      })
      .select("*")
      .single();

    const created = unwrap(workout, insertError, "Failed to create workout");

    if (draft.exercises.length > 0) {
      const { error: exerciseError } = await supabase
        .from("workout_exercises")
        .insert(
          draft.exercises.map((exercise, index) => ({
            workout_id: created.id,
            exercise_name: exercise.exercise_name,
            sets: exercise.sets ?? null,
            reps: exercise.reps ?? null,
            weight_used: exercise.weight_used ?? null,
            time_minutes: exercise.time_minutes ?? null,
            // The check constraint rejects unknown muscles, so normalize first.
            target_muscles: normalizeMuscleGroups(exercise.target_muscles),
            position: index,
          })),
        );

      if (exerciseError) {
        throw new Error(`Failed to save exercises: ${exerciseError.message}`);
      }
    }

    const [hydrated] = await this.hydrate([created]);
    return hydrated!;
  }

  async updateWorkout(
    workoutId: string,
    patch: Partial<Pick<Workout, "status" | "user_feedback">>,
  ): Promise<Workout> {
    const { data, error } = await getSupabase()
      .from("workouts")
      .update(patch)
      .eq("id", workoutId)
      .select("*")
      .single();

    return unwrap(data, error, "Failed to update workout");
  }

  async updateExercise(
    exerciseId: string,
    patch: Partial<
      Pick<WorkoutExercise, "sets" | "reps" | "weight_used" | "time_minutes">
    >,
  ): Promise<WorkoutExercise> {
    const { data, error } = await getSupabase()
      .from("workout_exercises")
      .update(patch)
      .eq("id", exerciseId)
      .select("*")
      .single();

    return unwrap(data, error, "Failed to update exercise");
  }

  // --- streaks --------------------------------------------------------------

  async recordStreakCheckin(
    userId: string,
    date: DateString,
  ): Promise<StreakResult> {
    const before = await this.getProfile(userId);

    // Runs the whole read-modify-write in one statement so two devices
    // checking in at once cannot double-count a day.
    const { data, error } = await getSupabase().rpc("record_streak_checkin", {
      p_user_id: userId,
      p_date: date,
    });

    if (error) throw new Error(`Failed to record check-in: ${error.message}`);

    const result = Array.isArray(data) ? data[0] : data;
    if (!result) throw new Error("Check-in returned no streak data");

    return {
      current_streak: result.current_streak,
      last_streak_date: result.last_streak_date,
      incremented: before?.last_streak_date !== date,
    };
  }
}

export const supabaseBackend = new SupabaseBackend();
