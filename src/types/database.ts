import type { MuscleGroup } from "@/lib/muscles";

/** `YYYY-MM-DD`, matching Postgres `date`. */
export type DateString = string;
/** ISO-8601 timestamp, matching Postgres `timestamptz`. */
export type TimestampString = string;

export const OBJECTIVES = [
  "Hypertrophy",
  "Strength",
  "Marathon",
  "Fat Loss",
  "General Health",
] as const;

export type Objective = (typeof OBJECTIVES)[number];

export const EXPERIENCE_LEVELS = [
  "beginner",
  "intermediate",
  "advanced",
] as const;

export type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number];

export const BIOLOGICAL_SEXES = ["male", "female"] as const;
export type BiologicalSex = (typeof BIOLOGICAL_SEXES)[number];

export const EQUIPMENT_OPTIONS = [
  "full_gym",
  "dumbbells",
  "bodyweight",
] as const;

export type Equipment = (typeof EQUIPMENT_OPTIONS)[number];

export const SESSION_MINUTES = [30, 45, 60] as const;
export type SessionMinutes = (typeof SESSION_MINUTES)[number];

export const WORKOUT_TYPES = ["Workout", "Active Recovery"] as const;
export type WorkoutType = (typeof WORKOUT_TYPES)[number];

export const WORKOUT_STATUSES = ["Pending", "Completed", "Skipped"] as const;
export type WorkoutStatus = (typeof WORKOUT_STATUSES)[number];

export type UserProfile = {
  id: string;
  objective: Objective;
  biological_sex: BiologicalSex | null;
  weight_kg: number | null;
  height_cm: number | null;
  age: number | null;
  display_name: string | null;
  experience: ExperienceLevel;
  equipment: Equipment[];
  session_minutes: SessionMinutes;
  current_streak: number;
  last_streak_date: DateString | null;
  created_at: TimestampString;
};

export type MuscleState = {
  id: string;
  user_id: string;
  muscle_group: MuscleGroup;
  /** 0 = fresh, 100 = fully cooked. Drives the avatar heatmap. */
  fatigue_level: number;
  /** 1.0 = baseline size. Drives the avatar mesh scale. */
  growth_level: number;
  last_updated: TimestampString;
};

export type Workout = {
  id: string;
  user_id: string;
  type: WorkoutType;
  status: WorkoutStatus;
  date: DateString;
  user_feedback: string | null;
  created_at: TimestampString;
  /** RF-2. Set when the workout is saved/completed. */
  locked_at?: TimestampString | null;
};

export type WorkoutExercise = {
  id: string;
  workout_id: string;
  exercise_name: string;
  sets: number | null;
  reps: number | null;
  weight_used: number | null;
  time_minutes: number | null;
  target_muscles: MuscleGroup[];
  /** Display order within the workout; batch inserts tie on created_at. */
  position: number;
  /**
   * Client overlay from the active routine day. Not a `workout_exercises`
   * column — rest falls back to 90s when this is missing.
   */
  restSeconds?: number | null;
  /**
   * Athlete-chosen primary for a custom (unstamped) name. Mirrored into
   * `target_muscles` so a DB snapshot can recover it. Catalog lifts ignore
   * this field.
   */
  primaryMuscle?: MuscleGroup | null;
};

export const WORKOUT_SET_SIDES = ["left", "right", "unknown"] as const;
export type WorkoutSetSide = (typeof WORKOUT_SET_SIDES)[number];

/** v1.0-rc5 set kinds. Never `warm_up`. */
export const WORKOUT_SET_TYPES = [
  "working",
  "warmup",
  "other",
  "unclassified",
] as const;
export type WorkoutSetType = (typeof WORKOUT_SET_TYPES)[number];

export const WORKOUT_SET_SOURCES = ["player", "coach", "import", "legacy"] as const;
export type WorkoutSetSource = (typeof WORKOUT_SET_SOURCES)[number];

export const WORKOUT_SET_CONFIRMATION_STATES = ["confirmed", "unconfirmed"] as const;
export type WorkoutSetConfirmationState =
  (typeof WORKOUT_SET_CONFIRMATION_STATES)[number];

export const WORKOUT_SET_VALUE_ORIGINS = [
  "typed",
  "edited",
  "accepted_prefill",
] as const;
export type WorkoutSetValueOrigin = (typeof WORKOUT_SET_VALUE_ORIGINS)[number];

export const WORKOUT_SET_LOAD_CONVENTIONS = ["total", "per_side", "unknown"] as const;
export type WorkoutSetLoadConvention =
  (typeof WORKOUT_SET_LOAD_CONVENTIONS)[number];

/** One confirmed working set in `public.workout_sets`. */
export type WorkoutSet = {
  id: string;
  user_id: string;
  workout_id: string;
  workout_exercise_id: string;
  /** 1-based planned order within the exercise. */
  set_index: number;
  reps: number | null;
  weight_kg: number | null;
  /** Optional reps-in-reserve. Null when the runner did not capture effort. */
  rir: number | null;
  /** Unilateral L/R/unknown. Null when the lift is bilateral. */
  side: WorkoutSetSide | null;
  /** Phase 3. Null on legacy rows (PD-5). */
  set_type: WorkoutSetType | null;
  /** Who wrote the row. Player confirms as `player`. */
  source: WorkoutSetSource | null;
  confirmation_state: WorkoutSetConfirmationState | null;
  confirmed_at: TimestampString | null;
  /** Who tapped confirm. Player rows store `"player"`. */
  confirmed_by: string | null;
  /** How the logged numbers were produced. Null on legacy rows. */
  value_origin: WorkoutSetValueOrigin | null;
  load_convention: WorkoutSetLoadConvention | null;
  assistance_kg: number | null;
  created_at: TimestampString;
  updated_at: TimestampString;
};

/** Client payload for replacing the sets of one workout. */
export type WorkoutSetDraft = {
  workout_exercise_id: string;
  set_index: number;
  reps?: number | null;
  weight_kg?: number | null;
  rir?: number | null;
  side?: WorkoutSetSide | null;
  set_type?: WorkoutSetType | null;
  source?: WorkoutSetSource | null;
  confirmation_state?: WorkoutSetConfirmationState | null;
  confirmed_at?: TimestampString | null;
  confirmed_by?: string | null;
  value_origin?: WorkoutSetValueOrigin | null;
  load_convention?: WorkoutSetLoadConvention | null;
  assistance_kg?: number | null;
};

/** A workout joined with its exercises, which is how the UI consumes it. */
export type WorkoutWithExercises = Workout & {
  exercises: WorkoutExercise[];
};

export const CHAT_ROLES = ["user", "assistant"] as const;
export type ChatRole = (typeof CHAT_ROLES)[number];

/** One row in `public.messages` — the persistent Coach thread. */
export type CoachMessage = {
  id: string;
  user_id: string;
  role: ChatRole;
  content: string;
  created_at: TimestampString;
};

export const FUEL_SLOTS = [
  "breakfast",
  "lunch",
  "dinner",
  "snack",
  "pre_workout",
  "post_workout",
] as const;
export type FuelSlot = (typeof FUEL_SLOTS)[number];

export const FUEL_SOURCES = ["text", "template", "manual", "photo"] as const;
export type FuelSource = (typeof FUEL_SOURCES)[number];

/** Saved custom target. A missing row means the app still computes from profile. */
export type FuelTarget = {
  user_id: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  updated_at: TimestampString;
};

export const SLEEP_NIGHTS = ["well", "ok", "rough"] as const;
export type SleepNight = (typeof SLEEP_NIGHTS)[number];

/** One local-day sleep tap. Missing row means the athlete has not answered. */
export type SleepCheck = {
  user_id: string;
  date: DateString;
  night: SleepNight;
  updated_at: TimestampString;
};

export type FuelEntry = {
  id: string;
  user_id: string;
  date: DateString;
  slot: FuelSlot;
  name: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  grams: number | null;
  source: FuelSource;
  created_at: TimestampString;
};

type Relationship = {
  foreignKeyName: string;
  columns: string[];
  isOneToOne?: boolean;
  referencedRelation: string;
  referencedColumns: string[];
};

/**
 * Minimal hand-written equivalent of `supabase gen types`. The `Relationships`
 * arrays are required by postgrest-js's generic schema, and are what let it
 * type-check embedded selects. Regenerate with the CLI once the project is
 * linked (see supabase/README.md).
 */
export type Database = {
  public: {
    Tables: {
      users: {
        Row: UserProfile;
        // Everything except `id` has a database default or is nullable.
        Insert: { id: string } & Partial<Omit<UserProfile, "id">>;
        Update: Partial<Omit<UserProfile, "id">>;
        Relationships: [
          {
            foreignKeyName: "users_id_fkey";
            columns: ["id"];
            isOneToOne: true;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      muscle_states: {
        Row: MuscleState;
        Insert: Omit<MuscleState, "id" | "last_updated"> & {
          id?: string;
          last_updated?: TimestampString;
        };
        Update: Partial<Omit<MuscleState, "id" | "user_id">>;
        Relationships: [
          {
            foreignKeyName: "muscle_states_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      workouts: {
        Row: Workout;
        Insert: Omit<Workout, "id" | "created_at"> & {
          id?: string;
          created_at?: TimestampString;
        };
        Update: Partial<Omit<Workout, "id" | "user_id">>;
        Relationships: [
          {
            foreignKeyName: "workouts_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      workout_exercises: {
        Row: WorkoutExercise;
        Insert: Omit<WorkoutExercise, "id" | "position"> & {
          id?: string;
          position?: number;
        };
        Update: Partial<Omit<WorkoutExercise, "id" | "workout_id">>;
        Relationships: [
          {
            foreignKeyName: "workout_exercises_workout_id_fkey";
            columns: ["workout_id"];
            isOneToOne: false;
            referencedRelation: "workouts";
            referencedColumns: ["id"];
          },
        ];
      };
      workout_sets: {
        Row: WorkoutSet;
        Insert: Omit<
          WorkoutSet,
          | "id"
          | "created_at"
          | "updated_at"
          | "rir"
          | "side"
          | "set_type"
          | "source"
          | "confirmation_state"
          | "confirmed_at"
          | "confirmed_by"
          | "value_origin"
          | "load_convention"
          | "assistance_kg"
        > & {
          id?: string;
          created_at?: TimestampString;
          updated_at?: TimestampString;
          rir?: number | null;
          side?: WorkoutSetSide | null;
          set_type?: WorkoutSetType | null;
          source?: WorkoutSetSource | null;
          confirmation_state?: WorkoutSetConfirmationState | null;
          confirmed_at?: TimestampString | null;
          confirmed_by?: string | null;
          value_origin?: WorkoutSetValueOrigin | null;
          load_convention?: WorkoutSetLoadConvention | null;
          assistance_kg?: number | null;
        };
        Update: Partial<Omit<WorkoutSet, "id" | "user_id" | "workout_id" | "workout_exercise_id">>;
        Relationships: [
          {
            foreignKeyName: "workout_sets_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workout_sets_workout_id_fkey";
            columns: ["workout_id"];
            isOneToOne: false;
            referencedRelation: "workouts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workout_sets_workout_exercise_id_fkey";
            columns: ["workout_exercise_id"];
            isOneToOne: false;
            referencedRelation: "workout_exercises";
            referencedColumns: ["id"];
          },
        ];
      };
      messages: {
        Row: CoachMessage;
        Insert: Omit<CoachMessage, "id" | "created_at"> & {
          id?: string;
          created_at?: TimestampString;
        };
        Update: Partial<Omit<CoachMessage, "id" | "user_id">>;
        Relationships: [
          {
            foreignKeyName: "messages_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      fuel_targets: {
        Row: FuelTarget;
        Insert: Omit<FuelTarget, "updated_at"> & { updated_at?: TimestampString };
        Update: Partial<Omit<FuelTarget, "user_id">>;
        Relationships: [
          {
            foreignKeyName: "fuel_targets_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      sleep_checks: {
        Row: SleepCheck;
        Insert: Omit<SleepCheck, "updated_at"> & { updated_at?: TimestampString };
        Update: Partial<Omit<SleepCheck, "user_id" | "date">>;
        Relationships: [
          {
            foreignKeyName: "sleep_checks_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      muscle_intelligence_events: {
        Row: {
          event_id: string;
          user_id: string;
          event_type: string;
          recorded_at: TimestampString;
          seq: number;
          idempotency_key: string;
          local_date: DateString;
          timezone: string;
          source: string;
          rule_set_version: string | null;
          classification_version: string | null;
          payload: Record<string, unknown>;
        };
        Insert: {
          event_id: string;
          user_id: string;
          event_type: string;
          recorded_at: TimestampString;
          seq: number;
          idempotency_key: string;
          local_date: DateString;
          timezone: string;
          source: string;
          rule_set_version?: string | null;
          classification_version?: string | null;
          payload?: Record<string, unknown>;
        };
        Update: Partial<{
          event_type: string;
          recorded_at: TimestampString;
          seq: number;
          payload: Record<string, unknown>;
        }>;
        Relationships: [
          {
            foreignKeyName: "muscle_intelligence_events_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      fuel_entries: {
        Row: FuelEntry;
        Insert: Omit<FuelEntry, "id" | "created_at" | "grams" | "source"> & {
          id?: string;
          created_at?: TimestampString;
          grams?: number | null;
          source?: FuelSource;
        };
        Update: Partial<Omit<FuelEntry, "id" | "user_id">>;
        Relationships: [
          {
            foreignKeyName: "fuel_entries_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: {
      record_streak_checkin: {
        Args: { p_user_id: string; p_date: DateString };
        Returns: { current_streak: number; last_streak_date: DateString }[];
      };
      confirm_workout_sets: {
        Args: { p_payload: Record<string, unknown> };
        Returns: Record<string, unknown>;
      };
      void_workout_set: {
        Args: {
          p_voided_event_id: string;
          p_reason: string;
          p_idempotency_key: string;
          p_workout_id: string;
        };
        Returns: Record<string, unknown>;
      };
      append_muscle_intelligence_event: {
        Args: { p_event: Record<string, unknown> };
        Returns: Record<string, unknown>;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type { Relationship };
