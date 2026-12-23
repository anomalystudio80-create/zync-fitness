import type { PostgrestError, Session as AuthSession } from "@supabase/supabase-js";

import { today } from "@/lib/dates";
import { clampFatigue, clampGrowth } from "@/lib/fatigue";
import { normalizeMuscleGroups } from "@/lib/muscles";
import { hydrateProfile } from "@/lib/profilePrefs";
import type {
  Backend,
  FuelEntryDraft,
  FuelTargetDraft,
  MuscleStatePatch,
  ProfileDraft,
  Session,
  StreakResult,
  WorkoutDraft,
} from "@/services/backendTypes";
import { appleRevocationCode } from "@/services/appleRevoke";
import { getSupabase } from "@/services/supabase";
import {
  APPEND_EVENT_RPC_NAME,
  CONFIRM_RPC_NAME,
  assertWorkoutUnlocked,
  confirmSetsRpcPayload,
  draftToConfirmInput,
  isMissingRpcError,
  isUniqueSetConflictError,
  ledgerEventFromRow,
  writeErrorFromRpc,
  type MuscleIntelligenceEventRow,
} from "@/lib/muscleIntelligence/writeProtocol";
import type { LedgerEvent } from "@/lib/muscleIntelligence/types";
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

  async signInWithApple(
    identityToken: string,
    rawNonce: string,
    fullName?: string | null,
  ): Promise<Session> {
    const supabase = getSupabase();
    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: "apple",
      token: identityToken,
      nonce: rawNonce,
    });
    if (error) throw new Error(error.message);

    const session = toSession(data.session);
    if (!session) throw new Error("Sign in succeeded but no session returned");

    // Apple only shares the name on the very first authorization; keep it.
    const name = fullName?.trim();
    if (name) {
      await supabase.auth
        .updateUser({ data: { full_name: name } })
        .catch(() => {});
      await supabase
        .from("users")
        .update({ display_name: name })
        .eq("id", session.userId)
        .is("display_name", null)
        .then(
          () => {},
          () => {},
        );
    }
    return session;
  }

  async signOut(): Promise<void> {
    const { error } = await getSupabase().auth.signOut();
    if (error) throw new Error(error.message);
  }

  async deleteAccount(): Promise<void> {
    const supabase = getSupabase();
    const body: Record<string, string> = {};
    // Off unless EXPO_PUBLIC_APPLE_REVOKE=1 is set for the build (see appleRevoke.ts).
    const { data: current } = await supabase.auth.getUser();
    const appleCode = await appleRevocationCode(current.user?.app_metadata?.providers);
    if (appleCode) body.apple_authorization_code = appleCode;
    const { error } = await supabase.functions.invoke("delete-account", { body });
    if (error) throw new Error("Could not delete your account. Try again.");
    // The auth user is gone server-side; clear the local session too.
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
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
    const { data, error } = await getSupabase()
      .from("users")
      .upsert({ id: userId, ...draft }, { onConflict: "id" })
      .select("*")
      .single();

    return hydrateProfile(unwrap(data, error, "Failed to save profile"));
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

    // RF-2 / AS-64: never cascade a hard delete onto a Completed workout
    // or its workout_sets. Plan-replace only clears Pending/Skipped rows.
    // Finish never takes this path — it updates exercise rows in place.
    // A new proposal on a Completed day is persisted alongside the
    // Completed row — never dropped, never used to wipe history.
    const { error: deleteError } = await supabase
      .from("workouts")
      .delete()
      .eq("user_id", userId)
      .eq("date", date)
      .in("status", ["Pending", "Skipped"]);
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

    if (error) {
      const mapped = writeErrorFromRpc(error);
      if (mapped) throw mapped;
    }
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

  async insertWorkoutSets(
    userId: string,
    workoutId: string,
    rows: WorkoutSetDraft[],
  ): Promise<void> {
    if (rows.length === 0) return;

    const supabase = getSupabase();
    const { data: workout, error: workoutError } = await supabase
      .from("workouts")
      .select("*")
      .eq("id", workoutId)
      .eq("user_id", userId)
      .maybeSingle();
    if (workoutError) {
      throw new Error(`Failed to load workout: ${workoutError.message}`);
    }
    assertWorkoutUnlocked(workout);

    const confirmed = rows.filter((row) => row.confirmation_state === "confirmed");
    const rest = rows.filter((row) => row.confirmation_state !== "confirmed");

    if (rest.length > 0) {
      await this.insertWorkoutSetRows(userId, workoutId, rest);
    }
    if (confirmed.length === 0) return;

    const exercises = await this.fetchExercises([workoutId]);
    const names = new Map(exercises.map((exercise) => [exercise.id, exercise.exercise_name]));
    const payload = confirmSetsRpcPayload(
      confirmed.map((row) =>
        draftToConfirmInput(
          row,
          { id: workoutId, date: workout?.date ?? new Date().toISOString().slice(0, 10) },
          names.get(row.workout_exercise_id) ?? "",
        ),
      ),
    );

    const { error } = await supabase.rpc(CONFIRM_RPC_NAME, {
      p_payload: payload,
    });
    if (!error) return;

    const mapped = writeErrorFromRpc(error);
    if (mapped) throw mapped;
    if (isMissingRpcError(error)) {
      await this.insertWorkoutSetRows(userId, workoutId, confirmed);
      return;
    }
    throw new Error(`Failed to save sets: ${error.message}`);
  }

  private async insertWorkoutSetRows(
    userId: string,
    workoutId: string,
    rows: WorkoutSetDraft[],
  ): Promise<void> {
    const now = new Date().toISOString();
    const { error } = await getSupabase()
      .from("workout_sets")
      .insert(
        rows.map((row) => ({
          user_id: userId,
          workout_id: workoutId,
          workout_exercise_id: row.workout_exercise_id,
          set_index: row.set_index,
          reps: row.reps ?? null,
          weight_kg: row.weight_kg ?? null,
          rir: row.rir ?? null,
          side: row.side ?? null,
          set_type: row.set_type ?? null,
          source: row.source ?? null,
          confirmation_state: row.confirmation_state ?? null,
          confirmed_at: row.confirmed_at ?? null,
          confirmed_by: row.confirmed_by ?? null,
          value_origin: row.value_origin ?? null,
          load_convention: row.load_convention ?? null,
          assistance_kg: row.assistance_kg ?? null,
          updated_at: now,
        })),
      );

    if (!error) return;
    // Idempotent retry: unique (workout_exercise_id, set_index, COALESCE(side, '')).
    if (isUniqueSetConflictError(error)) return;
    throw new Error(`Failed to save sets: ${error.message}`);
  }

  async getWorkoutSets(workoutId: string): Promise<WorkoutSet[]> {
    const { data, error } = await getSupabase()
      .from("workout_sets")
      .select("*")
      .eq("workout_id", workoutId)
      .order("set_index", { ascending: true });

    return unwrap(data, error, "Failed to load sets");
  }

  async getMuscleIntelligenceEvents(userId: string): Promise<LedgerEvent[]> {
    const { data, error } = await getSupabase()
      .from("muscle_intelligence_events")
      .select("*")
      .eq("user_id", userId)
      .order("recorded_at", { ascending: true })
      .order("seq", { ascending: true });

    if (error) throw new Error(`Failed to load muscle events: ${error.message}`);
    const rows = (data ?? []) as MuscleIntelligenceEventRow[];
    return rows
      .map((row) => ledgerEventFromRow(row))
      .filter((event): event is LedgerEvent => event != null);
  }

  async voidWorkoutSet(
    workoutId: string,
    voidedEventId: string,
    reason: string,
    idempotencyKey: string,
  ): Promise<void> {
    const { error } = await getSupabase().rpc("void_workout_set", {
      p_voided_event_id: voidedEventId,
      p_reason: reason,
      p_idempotency_key: idempotencyKey,
      p_workout_id: workoutId,
    });
    if (!error) return;
    const mapped = writeErrorFromRpc(error);
    if (mapped) throw mapped;
    throw new Error(`Failed to void set: ${error.message}`);
  }

  async appendMuscleIntelligenceEvent(event: Record<string, unknown>): Promise<void> {
    const { error } = await getSupabase().rpc(APPEND_EVENT_RPC_NAME, {
      p_event: event,
    });
    if (!error) return;
    const mapped = writeErrorFromRpc(error);
    if (mapped) throw mapped;
    throw new Error(`Failed to append event: ${error.message}`);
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

  // --- coach thread ---------------------------------------------------------

  async fetchChatHistory(
    userId: string,
    limit = 80,
  ): Promise<CoachMessage[]> {
    const { data, error } = await getSupabase()
      .from("messages")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(limit);

    const rows = unwrap(data, error, "Failed to load chat history");
    return [...rows].reverse();
  }

  async saveMessage(
    userId: string,
    role: CoachMessage["role"],
    content: string,
  ): Promise<CoachMessage> {
    const trimmed = content.trim();
    if (!trimmed) {
      throw new Error("Cannot save an empty coach message");
    }

    const { data, error } = await getSupabase()
      .from("messages")
      .insert({
        user_id: userId,
        role,
        content: trimmed,
      })
      .select("*")
      .single();

    return unwrap(data, error, "Failed to save message");
  }

  async clearChatHistory(userId: string): Promise<void> {
    const { error } = await getSupabase()
      .from("messages")
      .delete()
      .eq("user_id", userId);

    if (error) throw new Error(`Failed to clear chat history: ${error.message}`);
  }

  // --- fuel -----------------------------------------------------------------

  async getFuelTarget(userId: string): Promise<FuelTarget | null> {
    const { data, error } = await getSupabase()
      .from("fuel_targets")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) throw new Error(`Failed to load fuel target: ${error.message}`);
    return data;
  }

  async saveFuelTarget(
    userId: string,
    draft: FuelTargetDraft,
  ): Promise<FuelTarget> {
    const { data, error } = await getSupabase()
      .from("fuel_targets")
      .upsert(
        {
          user_id: userId,
          calories: draft.calories,
          protein_g: draft.protein_g,
          carbs_g: draft.carbs_g,
          fat_g: draft.fat_g,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      )
      .select("*")
      .single();

    return unwrap(data, error, "Failed to save fuel target");
  }

  async getFuelEntries(userId: string, date: DateString): Promise<FuelEntry[]> {
    const { data, error } = await getSupabase()
      .from("fuel_entries")
      .select("*")
      .eq("user_id", userId)
      .eq("date", date)
      .order("created_at", { ascending: true });

    return unwrap(data, error, "Failed to load fuel log");
  }

  async getFuelEntriesInRange(
    userId: string,
    from: DateString,
    to: DateString,
  ): Promise<FuelEntry[]> {
    const { data, error } = await getSupabase()
      .from("fuel_entries")
      .select("*")
      .eq("user_id", userId)
      .gte("date", from)
      .lte("date", to)
      .order("date", { ascending: true })
      .order("created_at", { ascending: true });

    return unwrap(data, error, "Failed to load fuel range");
  }

  async addFuelEntry(userId: string, draft: FuelEntryDraft): Promise<FuelEntry> {
    const rows = await this.addFuelEntries(userId, [draft]);
    const row = rows[0];
    if (!row) throw new Error("Failed to log food");
    return row;
  }

  async addFuelEntries(userId: string, drafts: FuelEntryDraft[]): Promise<FuelEntry[]> {
    if (drafts.length === 0) return [];
    const { data, error } = await getSupabase()
      .from("fuel_entries")
      .insert(
        drafts.map((draft) => ({
          user_id: userId,
          date: draft.date,
          slot: draft.slot,
          name: draft.name.trim(),
          calories: Math.max(0, Math.round(draft.calories)),
          protein_g: Math.max(0, Math.round(draft.protein_g)),
          carbs_g: Math.max(0, Math.round(draft.carbs_g)),
          fat_g: Math.max(0, Math.round(draft.fat_g)),
          grams: draft.grams ?? null,
          source: draft.source ?? "text",
        })),
      )
      .select("*");

    return unwrap(data, error, "Failed to log food");
  }

  async deleteFuelEntry(entryId: string): Promise<void> {
    const { error } = await getSupabase()
      .from("fuel_entries")
      .delete()
      .eq("id", entryId);

    if (error) throw new Error(`Failed to remove food: ${error.message}`);
  }

  async getSleepCheck(userId: string, date: DateString): Promise<SleepNight | null> {
    const { data, error } = await getSupabase()
      .from("sleep_checks")
      .select("night")
      .eq("user_id", userId)
      .eq("date", date)
      .maybeSingle();

    if (error) throw new Error(`Failed to load sleep check: ${error.message}`);
    const night = data?.night;
    if (night === "well" || night === "ok" || night === "rough") return night;
    return null;
  }

  async saveSleepCheck(
    userId: string,
    date: DateString,
    night: SleepNight,
  ): Promise<void> {
    const { error } = await getSupabase().from("sleep_checks").upsert(
      {
        user_id: userId,
        date,
        night,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,date" },
    );

    if (error) throw new Error(`Failed to save sleep check: ${error.message}`);
  }

  async clearSleepChecks(userId: string): Promise<void> {
    const { error } = await getSupabase()
      .from("sleep_checks")
      .delete()
      .eq("user_id", userId);

    if (error) throw new Error(`Failed to clear sleep checks: ${error.message}`);
  }
}

export const supabaseBackend = new SupabaseBackend();
