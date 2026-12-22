import AsyncStorage from "@react-native-async-storage/async-storage";

import { clampFatigue, clampGrowth } from "@/lib/fatigue";
import { addDays, hoursAgo, isConsecutiveDay, today } from "@/lib/dates";
import { MUSCLE_GROUPS, type MuscleGroup } from "@/lib/muscles";
import {
  DEFAULT_EQUIPMENT,
  DEFAULT_EXPERIENCE,
  DEFAULT_SESSION_MINUTES,
  hydrateProfile,
  normalizeEquipment,
} from "@/lib/profilePrefs";
import type { LedgerEvent } from "@/lib/muscleIntelligence/types";
import {
  assertWorkoutLockFieldsImmutable,
  assertWorkoutUnlocked,
  confirmSetRpcItem,
  draftToConfirmInput,
  persistConfirmedSet,
  workoutSetConflictKey,
  type WorkoutLockState,
} from "@/lib/muscleIntelligence/writeProtocol";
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
  SleepCheck,
  SleepNight,
} from "@/types/database";

const STORAGE_KEY = "kinetic.mock.db.v2";
const SESSION_KEY = "kinetic.mock.session.v1";

export const DEMO_USER_ID = "11111111-1111-4111-8111-111111111111";
export const DEMO_EMAIL = "demo@zync.app";

type MockDb = {
  users: UserProfile[];
  muscle_states: MuscleState[];
  workouts: Workout[];
  workout_exercises: WorkoutExercise[];
  workout_sets: WorkoutSet[];
  muscle_intelligence_events: LedgerEvent[];
  messages: CoachMessage[];
  fuel_targets: FuelTarget[];
  fuel_entries: FuelEntry[];
  sleep_checks: SleepCheck[];
};

function createId(): string {
  const cryptoRef = globalThis.crypto as { randomUUID?: () => string } | undefined;
  if (typeof cryptoRef?.randomUUID === "function") return cryptoRef.randomUUID();

  // Hermes does not always expose randomUUID; this is mock-only data.
  return "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () =>
    Math.floor(Math.random() * 16).toString(16),
  );
}

/**
 * Seed fatigue is stored as the reading at the end of that session, with a
 * matching `last_updated`. The decay in `lib/fatigue` ages it forward, so the
 * demo opens on a believable state: chest, triceps and shoulders still cooked
 * from yesterday's push session, legs recovered from three days ago.
 */
const SEED_MUSCLE_STATES: Array<{
  muscle: MuscleGroup;
  fatigue: number;
  growth: number;
  hours: number;
}> = [
  { muscle: "chest", fatigue: 95, growth: 1.14, hours: 14 },
  { muscle: "triceps", fatigue: 92, growth: 1.09, hours: 14 },
  { muscle: "shoulders", fatigue: 78, growth: 1.06, hours: 14 },
  { muscle: "forearms", fatigue: 40, growth: 1.02, hours: 14 },
  { muscle: "core", fatigue: 55, growth: 1.05, hours: 20 },
  { muscle: "quads", fatigue: 88, growth: 1.18, hours: 62 },
  { muscle: "hamstrings", fatigue: 70, growth: 1.11, hours: 62 },
  { muscle: "glutes", fatigue: 75, growth: 1.13, hours: 62 },
  { muscle: "calves", fatigue: 50, growth: 1.03, hours: 62 },
  { muscle: "back", fatigue: 85, growth: 1.16, hours: 96 },
  { muscle: "lats", fatigue: 80, growth: 1.15, hours: 96 },
  { muscle: "biceps", fatigue: 72, growth: 1.1, hours: 96 },
];

function buildSeed(): MockDb {
  const now = new Date();
  const yesterday = addDays(today(), -1);

  const user: UserProfile = {
    id: DEMO_USER_ID,
    objective: "Hypertrophy",
    biological_sex: "male",
    weight_kg: 78,
    height_cm: 180,
    age: 29,
    display_name: "Demo",
    experience: DEFAULT_EXPERIENCE,
    equipment: [...DEFAULT_EQUIPMENT],
    session_minutes: DEFAULT_SESSION_MINUTES,
    // Yesterday's check-in means today's counts as day 5 rather than a reset,
    // which is what makes the smart-streak behaviour visible immediately.
    current_streak: 4,
    last_streak_date: yesterday,
    created_at: hoursAgo(24 * 40, now),
  };

  const muscleStates: MuscleState[] = SEED_MUSCLE_STATES.map((entry) => ({
    id: createId(),
    user_id: DEMO_USER_ID,
    muscle_group: entry.muscle,
    fatigue_level: entry.fatigue,
    growth_level: entry.growth,
    last_updated: hoursAgo(entry.hours, now),
  }));

  const workouts: Workout[] = [];
  const exercises: WorkoutExercise[] = [];

  const addWorkout = (
    dayOffset: number,
    type: Workout["type"],
    feedback: string | null,
    items: Array<Omit<WorkoutExercise, "id" | "workout_id" | "position">>,
    status: Workout["status"] = "Completed",
  ) => {
    const workoutId = createId();
    workouts.push({
      id: workoutId,
      user_id: DEMO_USER_ID,
      type,
      status,
      date: addDays(today(), dayOffset),
      user_feedback: feedback,
      created_at: hoursAgo(Math.max(1, 24 * Math.abs(dayOffset)), now),
    });
    items.forEach((item, index) => {
      exercises.push({
        ...item,
        id: createId(),
        workout_id: workoutId,
        position: index,
      });
    });
  };

  addWorkout(-1, "Workout", "Felt strong, last set of bench was a grind.", [
    {
      exercise_name: "Barbell Bench Press",
      sets: 4,
      reps: 8,
      weight_used: 82.5,
      time_minutes: null,
      target_muscles: ["chest", "triceps", "shoulders"],
    },
    {
      exercise_name: "Incline Dumbbell Press",
      sets: 3,
      reps: 10,
      weight_used: 30,
      time_minutes: null,
      target_muscles: ["chest", "shoulders"],
    },
    {
      exercise_name: "Cable Triceps Pushdown",
      sets: 3,
      reps: 12,
      weight_used: 35,
      time_minutes: null,
      target_muscles: ["triceps"],
    },
  ]);

  addWorkout(-2, "Active Recovery", "Easy day, hips felt tight at the start.", [
    {
      exercise_name: "Zone 2 Walk",
      sets: null,
      reps: null,
      weight_used: null,
      time_minutes: 35,
      target_muscles: ["calves"],
    },
    {
      exercise_name: "Hip Mobility Flow",
      sets: null,
      reps: null,
      weight_used: null,
      time_minutes: 12,
      target_muscles: ["glutes", "core"],
    },
  ]);

  addWorkout(-3, "Workout", "Legs cooked. Squats felt heavier than usual.", [
    {
      exercise_name: "Back Squat",
      sets: 5,
      reps: 5,
      weight_used: 115,
      time_minutes: null,
      target_muscles: ["quads", "glutes", "core"],
    },
    {
      exercise_name: "Romanian Deadlift",
      sets: 3,
      reps: 8,
      weight_used: 95,
      time_minutes: null,
      target_muscles: ["hamstrings", "glutes"],
    },
    {
      exercise_name: "Standing Calf Raise",
      sets: 4,
      reps: 15,
      weight_used: 60,
      time_minutes: null,
      target_muscles: ["calves"],
    },
  ]);

  addWorkout(-4, "Workout", null, [
    {
      exercise_name: "Weighted Pull-Up",
      sets: 4,
      reps: 6,
      weight_used: 10,
      time_minutes: null,
      target_muscles: ["lats", "biceps", "back"],
    },
    {
      exercise_name: "Chest-Supported Row",
      sets: 4,
      reps: 10,
      weight_used: 70,
      time_minutes: null,
      target_muscles: ["back", "lats", "biceps"],
    },
  ]);

  return {
    users: [user],
    muscle_states: muscleStates,
    workouts,
    workout_exercises: exercises,
    workout_sets: [],
    muscle_intelligence_events: [],
    messages: [],
    fuel_targets: [],
    fuel_entries: [],
    sleep_checks: [],
  };
}

/**
 * Offline stand-in for Supabase. It mirrors the same tables and the same
 * ownership rules, so swapping in real credentials changes nothing upstream.
 *
 * The whole mock database (profile, streak, muscle heatmap, workouts / rest
 * days) is written to AsyncStorage on every mutation and reloaded on cold start
 * so a physical iOS kill still restores progress.
 */
class MockBackend implements Backend {
  readonly isMock = true;

  private db: MockDb | null = null;
  private session: Session | null = null;
  private loaded = false;
  private listeners = new Set<(session: Session | null) => void>();

  private async load(): Promise<MockDb> {
    if (this.db) return this.db;

    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        this.db = this.normalizeDb(JSON.parse(raw) as MockDb);
      } catch {
        // Corrupt cache should never brick the app; fall back to a fresh seed.
        this.db = buildSeed();
      }
    } else {
      this.db = buildSeed();
    }

    await this.persist();
    return this.db!;
  }

  /** Fill defaults so a cold start on iOS never sees a half-shaped row. */
  private normalizeDb(db: MockDb): MockDb {
    return {
      users: (db.users ?? []).map((user) => hydrateProfile(user)),
      muscle_states: db.muscle_states ?? [],
      workouts: db.workouts ?? [],
      workout_exercises: db.workout_exercises ?? [],
      workout_sets: (db.workout_sets ?? []).map(hydrateWorkoutSet),
      muscle_intelligence_events: db.muscle_intelligence_events ?? [],
      messages: db.messages ?? [],
      fuel_targets: db.fuel_targets ?? [],
      fuel_entries: db.fuel_entries ?? [],
      sleep_checks: db.sleep_checks ?? [],
    };
  }

  private async persist(): Promise<void> {
    if (!this.db) return;
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(this.db));
  }

  private notify() {
    for (const listener of this.listeners) listener(this.session);
  }

  // --- auth -----------------------------------------------------------------

  async getSession(): Promise<Session | null> {
    if (!this.loaded) {
      await this.load();
      const raw = await AsyncStorage.getItem(SESSION_KEY);
      this.session = raw ? (JSON.parse(raw) as Session) : null;
      if (this.session?.email === "demo@kinetic.app") {
        this.session = { ...this.session, email: DEMO_EMAIL };
        await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(this.session));
      }
      this.loaded = true;
    }
    return this.session;
  }

  async signIn(email: string, _password?: string): Promise<Session> {
    await this.load();
    const session: Session = {
      userId: DEMO_USER_ID,
      email: email?.trim() || DEMO_EMAIL,
      isMock: true,
    };
    this.session = session;
    this.loaded = true;
    await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(session));
    this.notify();
    return session;
  }

  async signInWithApple(): Promise<Session> {
    // Apple sign-in is hidden in mock mode; fall back to the demo session.
    return this.signIn(DEMO_EMAIL);
  }

  async signUp(email: string, password: string): Promise<Session> {
    // A fresh mock account starts with an empty profile so onboarding shows.
    const db = await this.load();
    const user = db.users.find((candidate) => candidate.id === DEMO_USER_ID);
    if (user) {
      user.objective = "General Health";
      user.biological_sex = null;
      user.age = null;
      user.weight_kg = null;
      user.height_cm = null;
      user.experience = DEFAULT_EXPERIENCE;
      user.equipment = [...DEFAULT_EQUIPMENT];
      user.session_minutes = DEFAULT_SESSION_MINUTES;
    }
    await this.persist();
    return this.signIn(email, password);
  }

  async deleteAccount(): Promise<void> {
    // Mock mode has one local demo user: wipe the cached db and session.
    this.db = null;
    await AsyncStorage.multiRemove([STORAGE_KEY, SESSION_KEY]);
    await this.signOut();
  }

  async signOut(): Promise<void> {
    this.session = null;
    this.loaded = true;
    await AsyncStorage.removeItem(SESSION_KEY);
    this.notify();
  }

  onAuthStateChange(listener: (session: Session | null) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // --- profile --------------------------------------------------------------

  async getProfile(userId: string): Promise<UserProfile | null> {
    const db = await this.load();
    const user = db.users.find((candidate) => candidate.id === userId);
    // Always hand back a copy. Returning the stored object would let React see
    // the same reference after a mutation and skip the re-render — exactly what
    // a real network boundary would never do.
    return user ? hydrateProfile(user) : null;
  }

  async saveProfile(userId: string, draft: ProfileDraft): Promise<UserProfile> {
    const db = await this.load();
    const existing = db.users.find((user) => user.id === userId);

    if (existing) {
      Object.assign(existing, {
        ...draft,
        equipment: draft.equipment
          ? normalizeEquipment(draft.equipment)
          : existing.equipment,
      });
      await this.persist();
      return hydrateProfile(existing);
    }

    const created: UserProfile = {
      id: userId,
      objective: draft.objective,
      biological_sex: draft.biological_sex ?? null,
      age: draft.age,
      weight_kg: draft.weight_kg,
      height_cm: draft.height_cm,
      display_name: draft.display_name ?? null,
      experience: draft.experience ?? DEFAULT_EXPERIENCE,
      equipment: normalizeEquipment(draft.equipment),
      session_minutes: draft.session_minutes ?? DEFAULT_SESSION_MINUTES,
      current_streak: 0,
      last_streak_date: null,
      created_at: new Date().toISOString(),
    };
    db.users.push(created);
    await this.seedMuscleStates(userId);
    await this.persist();
    return { ...hydrateProfile(created) };
  }

  // --- muscle states --------------------------------------------------------

  private async seedMuscleStates(userId: string): Promise<void> {
    const db = await this.load();
    const now = new Date().toISOString();
    for (const muscle of MUSCLE_GROUPS) {
      const exists = db.muscle_states.some(
        (state) => state.user_id === userId && state.muscle_group === muscle,
      );
      if (exists) continue;
      db.muscle_states.push({
        id: createId(),
        user_id: userId,
        muscle_group: muscle,
        fatigue_level: 0,
        growth_level: 1,
        last_updated: now,
      });
    }
  }

  async getMuscleStates(userId: string): Promise<MuscleState[]> {
    const db = await this.load();
    await this.seedMuscleStates(userId);
    return db.muscle_states
      .filter((state) => state.user_id === userId)
      .sort(
        (a, b) =>
          MUSCLE_GROUPS.indexOf(a.muscle_group) -
          MUSCLE_GROUPS.indexOf(b.muscle_group),
      )
      .map((state) => ({ ...state }));
  }

  async patchMuscleStates(
    userId: string,
    patches: MuscleStatePatch[],
  ): Promise<MuscleState[]> {
    const db = await this.load();
    await this.seedMuscleStates(userId);
    const now = new Date().toISOString();

    for (const patch of patches) {
      const state = db.muscle_states.find(
        (candidate) =>
          candidate.user_id === userId &&
          candidate.muscle_group === patch.muscle_group,
      );
      if (!state) continue;

      if (patch.fatigue_level !== undefined) {
        state.fatigue_level = clampFatigue(patch.fatigue_level);
      }
      if (patch.growth_level !== undefined) {
        state.growth_level = clampGrowth(patch.growth_level);
      }
      state.last_updated = now;
    }

    await this.persist();
    return this.getMuscleStates(userId);
  }

  // --- workouts -------------------------------------------------------------

  private hydrate(workout: Workout, db: MockDb): WorkoutWithExercises {
    return {
      ...workout,
      exercises: db.workout_exercises
        .filter((exercise) => exercise.workout_id === workout.id)
        .sort((a, b) => a.position - b.position)
        .map((exercise) => ({ ...exercise })),
    };
  }

  async getWorkoutForDate(
    userId: string,
    date: DateString,
  ): Promise<WorkoutWithExercises | null> {
    const db = await this.load();
    const matches = db.workouts
      .filter((candidate) => candidate.user_id === userId && candidate.date === date)
      .sort((a, b) => {
        const byCreated = b.created_at.localeCompare(a.created_at);
        if (byCreated !== 0) return byCreated;
        if (a.status === "Pending" && b.status !== "Pending") return -1;
        if (b.status === "Pending" && a.status !== "Pending") return 1;
        return b.id.localeCompare(a.id);
      });
    const workout = matches[0];
    return workout ? this.hydrate(workout, db) : null;
  }

  async getRecentWorkouts(
    userId: string,
    limit = 14,
  ): Promise<WorkoutWithExercises[]> {
    const db = await this.load();
    return db.workouts
      .filter((workout) => workout.user_id === userId)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, limit)
      .map((workout) => this.hydrate(workout, db));
  }

  async getWorkoutsInRange(
    userId: string,
    from: DateString,
    to: DateString,
  ): Promise<WorkoutWithExercises[]> {
    const db = await this.load();
    return db.workouts
      .filter(
        (workout) =>
          workout.user_id === userId &&
          workout.date >= from &&
          workout.date <= to,
      )
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((workout) => this.hydrate(workout, db));
  }

  async createWorkout(
    userId: string,
    draft: WorkoutDraft,
  ): Promise<WorkoutWithExercises> {
    const db = await this.load();
    const date = draft.date ?? today();

    // RF-2 / AS-64: never cascade a hard delete onto a Completed workout
    // or its workout_sets. Plan-replace only clears Pending/Skipped rows.
    // A new proposal on a Completed day is persisted alongside it.
    const previous = db.workouts.filter(
      (workout) =>
        workout.user_id === userId &&
        workout.date === date &&
        (workout.status === "Pending" || workout.status === "Skipped"),
    );
    const staleIds = new Set(previous.map((workout) => workout.id));
    if (staleIds.size > 0) {
      db.workout_sets = db.workout_sets.filter(
        (set) => !staleIds.has(set.workout_id),
      );
      db.workout_exercises = db.workout_exercises.filter(
        (exercise) => !staleIds.has(exercise.workout_id),
      );
    }
    db.workouts = db.workouts.filter(
      (workout) => !staleIds.has(workout.id),
    );

    const status = draft.status ?? "Pending";
    const workout: Workout = {
      id: createId(),
      user_id: userId,
      type: draft.type,
      status,
      date,
      user_feedback: draft.user_feedback ?? null,
      created_at: new Date().toISOString(),
      locked_at: status === "Completed" ? new Date().toISOString() : null,
    };
    db.workouts.push(workout);

    draft.exercises.forEach((exercise, index) => {
      db.workout_exercises.push({
        id: createId(),
        workout_id: workout.id,
        exercise_name: exercise.exercise_name,
        sets: exercise.sets ?? null,
        reps: exercise.reps ?? null,
        weight_used: exercise.weight_used ?? null,
        time_minutes: exercise.time_minutes ?? null,
        target_muscles: exercise.target_muscles,
        position: index,
        ...(exercise.primaryMuscle ? { primaryMuscle: exercise.primaryMuscle } : {}),
      });
    });

    await this.persist();
    return this.hydrate(workout, db);
  }

  async updateWorkout(
    workoutId: string,
    patch: Partial<Pick<Workout, "status" | "user_feedback">>,
  ): Promise<Workout> {
    const db = await this.load();
    const workout = db.workouts.find((candidate) => candidate.id === workoutId);
    if (!workout) throw new Error(`Workout ${workoutId} not found`);

    const lock: WorkoutLockState = {
      id: workout.id,
      user_id: workout.user_id,
      status: workout.status,
      locked_at: workout.locked_at,
    };
    assertWorkoutLockFieldsImmutable(lock, patch);
    Object.assign(workout, patch);
    if (patch.status === "Completed") {
      workout.locked_at = workout.locked_at ?? new Date().toISOString();
    }
    await this.persist();
    return { ...workout };
  }

  async updateExercise(
    exerciseId: string,
    patch: Partial<
      Pick<WorkoutExercise, "sets" | "reps" | "weight_used" | "time_minutes">
    >,
  ): Promise<WorkoutExercise> {
    const db = await this.load();
    const exercise = db.workout_exercises.find(
      (candidate) => candidate.id === exerciseId,
    );
    if (!exercise) throw new Error(`Exercise ${exerciseId} not found`);

    Object.assign(exercise, patch);
    await this.persist();
    return { ...exercise };
  }

  async insertWorkoutSets(
    userId: string,
    workoutId: string,
    rows: WorkoutSetDraft[],
  ): Promise<void> {
    if (rows.length === 0) return;
    const db = await this.load();
    const now = new Date().toISOString();
    const workout = db.workouts.find((candidate) => candidate.id === workoutId);
    const lock: WorkoutLockState | undefined = workout
      ? {
          id: workout.id,
          user_id: workout.user_id,
          status: workout.status,
          locked_at: workout.locked_at,
        }
      : undefined;
    assertWorkoutUnlocked(lock);

    const names = new Map(
      db.workout_exercises
        .filter((exercise) => exercise.workout_id === workoutId)
        .map((exercise) => [exercise.id, exercise.exercise_name]),
    );

    let ledger = {
      events: [...(db.muscle_intelligence_events ?? [])],
    };

    for (const row of rows) {
      const duplicate = db.workout_sets.some(
        (set) => workoutSetConflictKey(set) === workoutSetConflictKey(row),
      );
      if (duplicate) {
        // ON CONFLICT (workout_exercise_id, set_index, COALESCE(side, ''))
        // DO NOTHING — left/right at the same set_index do not collide.
        if (row.confirmation_state === "confirmed") {
          const item = confirmSetRpcItem(
            draftToConfirmInput(
              row,
              { id: workoutId, date: workout?.date ?? now.slice(0, 10) },
              names.get(row.workout_exercise_id) ?? "",
            ),
          );
          ledger = persistConfirmedSet({
            ledger,
            userId,
            item,
            recordedAt: now,
          }).ledger;
        }
        continue;
      }

      if (row.confirmation_state === "confirmed") {
        const item = confirmSetRpcItem(
          draftToConfirmInput(
            row,
            { id: workoutId, date: workout?.date ?? now.slice(0, 10) },
            names.get(row.workout_exercise_id) ?? "",
          ),
        );
        const persisted = persistConfirmedSet({
          ledger,
          userId,
          item,
          recordedAt: now,
        });
        ledger = persisted.ledger;
        db.workout_sets.push({
          id: item.id,
          user_id: userId,
          workout_id: workoutId,
          workout_exercise_id: row.workout_exercise_id,
          set_index: row.set_index,
          reps: row.reps ?? null,
          weight_kg: row.weight_kg ?? null,
          rir: row.rir ?? null,
          side: row.side ?? null,
          set_type: row.set_type ?? null,
          source: row.source ?? "player",
          confirmation_state: "confirmed",
          confirmed_at: row.confirmed_at ?? now,
          confirmed_by: "player",
          value_origin: row.value_origin ?? null,
          load_convention: row.load_convention ?? null,
          assistance_kg: row.assistance_kg ?? null,
          created_at: now,
          updated_at: now,
        });
        continue;
      }

      db.workout_sets.push({
        id: createId(),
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
        created_at: now,
        updated_at: now,
      });
    }
    db.muscle_intelligence_events = ledger.events;
    await this.persist();
  }

  async getWorkoutSets(workoutId: string): Promise<WorkoutSet[]> {
    const db = await this.load();
    return db.workout_sets
      .filter((set) => set.workout_id === workoutId)
      .sort((a, b) => {
        if (a.workout_exercise_id === b.workout_exercise_id) {
          return a.set_index - b.set_index;
        }
        return a.workout_exercise_id.localeCompare(b.workout_exercise_id);
      })
      .map((set) => ({ ...set }));
  }

  async getMuscleIntelligenceEvents(userId: string): Promise<LedgerEvent[]> {
    const db = await this.load();
    return (db.muscle_intelligence_events ?? [])
      .filter((event) => event.user_id === userId)
      .map((event) => ({ ...event }));
  }

  // --- streaks --------------------------------------------------------------

  async recordStreakCheckin(
    userId: string,
    date: DateString,
  ): Promise<StreakResult> {
    const db = await this.load();
    const user = db.users.find((candidate) => candidate.id === userId);
    if (!user) throw new Error(`No profile for user ${userId}`);

    const last = user.last_streak_date;

    // Same day: already counted. Older day: a late check-in must not rewind
    // the streak. Both mirror `record_streak_checkin()` in the migration.
    if (last && date <= last) {
      return {
        current_streak: user.current_streak,
        last_streak_date: last,
        incremented: false,
      };
    }

    user.current_streak =
      last && isConsecutiveDay(last, date) ? user.current_streak + 1 : 1;
    user.last_streak_date = date;

    await this.persist();
    return {
      current_streak: user.current_streak,
      last_streak_date: date,
      incremented: true,
    };
  }

  // --- coach thread ---------------------------------------------------------

  async fetchChatHistory(
    userId: string,
    limit = 80,
  ): Promise<CoachMessage[]> {
    const db = await this.load();
    return db.messages
      .filter((message) => message.user_id === userId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .slice(-limit)
      .map((message) => ({ ...message }));
  }

  async saveMessage(
    userId: string,
    role: CoachMessage["role"],
    content: string,
  ): Promise<CoachMessage> {
    const trimmed = content.trim();
    if (!trimmed) throw new Error("Cannot save an empty coach message");

    const db = await this.load();
    const message: CoachMessage = {
      id: createId(),
      user_id: userId,
      role,
      content: trimmed,
      created_at: new Date().toISOString(),
    };
    db.messages.push(message);
    await this.persist();
    return { ...message };
  }

  async clearChatHistory(userId: string): Promise<void> {
    const db = await this.load();
    db.messages = db.messages.filter((message) => message.user_id !== userId);
    await this.persist();
  }

  // --- fuel -----------------------------------------------------------------

  async getFuelTarget(userId: string): Promise<FuelTarget | null> {
    const db = await this.load();
    const row = db.fuel_targets.find((target) => target.user_id === userId);
    return row ? { ...row } : null;
  }

  async saveFuelTarget(
    userId: string,
    draft: FuelTargetDraft,
  ): Promise<FuelTarget> {
    const db = await this.load();
    const existing = db.fuel_targets.find((target) => target.user_id === userId);
    if (existing) {
      existing.calories = draft.calories;
      existing.protein_g = draft.protein_g;
      existing.carbs_g = draft.carbs_g;
      existing.fat_g = draft.fat_g;
      existing.updated_at = new Date().toISOString();
      await this.persist();
      return { ...existing };
    }
    const created: FuelTarget = {
      user_id: userId,
      calories: draft.calories,
      protein_g: draft.protein_g,
      carbs_g: draft.carbs_g,
      fat_g: draft.fat_g,
      updated_at: new Date().toISOString(),
    };
    db.fuel_targets.push(created);
    await this.persist();
    return { ...created };
  }

  async getFuelEntries(userId: string, date: DateString): Promise<FuelEntry[]> {
    const db = await this.load();
    return db.fuel_entries
      .filter((entry) => entry.user_id === userId && entry.date === date)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((entry) => ({ ...entry }));
  }

  async getFuelEntriesInRange(
    userId: string,
    from: DateString,
    to: DateString,
  ): Promise<FuelEntry[]> {
    const db = await this.load();
    return db.fuel_entries
      .filter(
        (entry) =>
          entry.user_id === userId && entry.date >= from && entry.date <= to,
      )
      .sort((a, b) =>
        a.date === b.date
          ? a.created_at.localeCompare(b.created_at)
          : a.date.localeCompare(b.date),
      )
      .map((entry) => ({ ...entry }));
  }

  async addFuelEntry(userId: string, draft: FuelEntryDraft): Promise<FuelEntry> {
    const rows = await this.addFuelEntries(userId, [draft]);
    const row = rows[0];
    if (!row) throw new Error("Failed to log food");
    return row;
  }

  async addFuelEntries(userId: string, drafts: FuelEntryDraft[]): Promise<FuelEntry[]> {
    if (drafts.length === 0) return [];
    const db = await this.load();
    const stamp = new Date().toISOString();
    const entries: FuelEntry[] = drafts.map((draft) => ({
      id: createId(),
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
      created_at: stamp,
    }));
    db.fuel_entries.push(...entries);
    await this.persist();
    return entries.map((entry) => ({ ...entry }));
  }

  async deleteFuelEntry(entryId: string): Promise<void> {
    const db = await this.load();
    db.fuel_entries = db.fuel_entries.filter((entry) => entry.id !== entryId);
    await this.persist();
  }

  async getSleepCheck(userId: string, date: DateString): Promise<SleepNight | null> {
    const db = await this.load();
    const row = db.sleep_checks.find(
      (check) => check.user_id === userId && check.date === date,
    );
    return row?.night ?? null;
  }

  async saveSleepCheck(
    userId: string,
    date: DateString,
    night: SleepNight,
  ): Promise<void> {
    const db = await this.load();
    const existing = db.sleep_checks.find(
      (check) => check.user_id === userId && check.date === date,
    );
    if (existing) {
      existing.night = night;
      existing.updated_at = new Date().toISOString();
    } else {
      db.sleep_checks.push({
        user_id: userId,
        date,
        night,
        updated_at: new Date().toISOString(),
      });
    }
    await this.persist();
  }

  async clearSleepChecks(userId: string): Promise<void> {
    const db = await this.load();
    db.sleep_checks = db.sleep_checks.filter((check) => check.user_id !== userId);
    await this.persist();
  }

  /** Wipe persisted demo rows, then restore the seeded heatmap / streak / history. */
  async reset(): Promise<void> {
    await AsyncStorage.removeItem(STORAGE_KEY);
    this.db = buildSeed();
    await this.persist();
  }
}

function hydrateWorkoutSet(row: WorkoutSet): WorkoutSet {
  return {
    ...row,
    set_type: row.set_type ?? null,
    source: row.source ?? null,
    confirmation_state: row.confirmation_state ?? null,
    confirmed_at: row.confirmed_at ?? null,
    confirmed_by: row.confirmed_by ?? null,
    value_origin: row.value_origin ?? null,
    load_convention: row.load_convention ?? null,
    assistance_kg: row.assistance_kg ?? null,
    side: row.side ?? null,
    rir: row.rir ?? null,
  };
}

export const mockBackend = new MockBackend();
