import type { MuscleGroup } from "@/lib/muscles";
import type {
  DateString,
  ExperienceLevel,
  Objective,
  TimestampString,
  WorkoutType,
} from "@/types/database";
import type {
  ClassificationVersion,
  RuleSetVersion,
} from "@/lib/muscleIntelligence/versions";

/**
 * Player-captured set kind (v1.0-rc5). Missing this field means the set is
 * not evidence. Never `warm_up` — the enum is `warmup`.
 */
export const SET_TYPES = ["working", "warmup", "other", "unclassified"] as const;
export type SetType = (typeof SET_TYPES)[number];

export const SET_SIDES = ["left", "right", "unknown"] as const;
export type SetSide = (typeof SET_SIDES)[number];

/**
 * Who wrote the fact. Only `player_confirmed` can become completed volume
 * (PD-2 / PRIN-11). Coach, import, and legacy never count.
 */
export const LEDGER_SOURCES = [
  "player_confirmed",
  "coach",
  "import",
  "legacy",
  "ai",
  "system",
] as const;
export type LedgerSource = (typeof LEDGER_SOURCES)[number];

export const LEDGER_EVENT_TYPES = [
  "set_logged",
  "set_voided",
  "workout_completed",
  "workout_voided",
  "identity_override",
  "pending_resolution",
  "resolution_applied",
  "resolution_not_applied",
  "pending_cleared_by_override",
] as const;
export type LedgerEventType = (typeof LEDGER_EVENT_TYPES)[number];

export const EXERCISE_CLASSES = [
  "compound_upper",
  "compound_lower",
  "isolation",
  "bodyweight",
  "timed",
] as const;
export type ExerciseClass = (typeof EXERCISE_CLASSES)[number];

export const LATERALITY = ["bilateral", "unilateral", "unknown"] as const;
export type Laterality = (typeof LATERALITY)[number];

/** How the logged kg should be read. Unknown blocks a load jump (PD-5). */
export const LOAD_CONVENTIONS = ["total", "per_side", "unknown"] as const;
export type LoadConvention = (typeof LOAD_CONVENTIONS)[number];

export const PROGRESSION_BLOCKED_REASONS = [
  "pending_resolution",
  "conflict_unknown",
  "unknown_load_convention",
  "insufficient_working_sets",
  "unequal_exposure",
  "missing_planned_range",
] as const;
export type ProgressionBlockedReason = (typeof PROGRESSION_BLOCKED_REASONS)[number];

export type EffortKind = "rir" | "rpe" | "none";

export type EffortInput =
  | { kind: "rir"; value: number }
  | { kind: "rpe"; value: number }
  | { kind: "none" };

export type RepRange = { min: number; max: number };

export type CompletionEvidence = {
  /** Player tapped confirm on this set in the runner. */
  confirmed: true;
  captured_at: TimestampString;
};

export type LedgerEnvelope<T extends LedgerEventType, P> = {
  event_id: string;
  user_id: string;
  event_type: T;
  /** When the server stored it. Replay order is `(recorded_at, seq)`. */
  recorded_at: TimestampString;
  /** Monotonic per user. Breaks ties when `recorded_at` collides. */
  seq: number;
  idempotency_key: string;
  local_date: DateString;
  timezone: string;
  /** DI-15: true when timezone was missing/invalid and DEFAULT_TIMEZONE was used. */
  timezone_fallback: boolean;
  source: LedgerSource;
  payload: P;
};

export type SetLoggedPayload = {
  workout_id: string;
  workout_exercise_id: string;
  exercise_instance_id: string;
  exercise_name: string;
  set_index: number;
  /** Required for completed volume. Omitted / null is a PD-5 miss. */
  set_type: SetType | null;
  reps: number | null;
  weight_kg: number | null;
  time_seconds: number | null;
  effort: EffortInput;
  side: SetSide | null;
  /** Pinned on the parent workout (PD-3). */
  rule_set_version: RuleSetVersion;
  /** Pinned on this exercise instance (PD-3). */
  classification_version: ClassificationVersion;
  completion_evidence: CompletionEvidence | null;
  /**
   * Athlete-pinned primary for an unstamped custom name. Catalog lifts omit
   * this; identity still comes from CLASSIFICATION_REGISTRY_V1.
   */
  primary_muscle?: MuscleGroup | null;
};

export type SetVoidedPayload = {
  workout_id: string;
  workout_exercise_id: string;
  voided_event_id: string;
  reason: string;
};

export type WorkoutCompletedPayload = {
  workout_id: string;
  type: WorkoutType;
  rule_set_version: RuleSetVersion;
  user_feedback: string | null;
};

export type WorkoutVoidedPayload = {
  workout_id: string;
  reason: string;
};

export type IdentityOverridePayload = {
  /** Applies to every set on this instance (DI-6). */
  exercise_instance_id: string;
  primary: MuscleGroup | null;
  secondary: MuscleGroup[];
  laterality: Laterality;
  load_convention: LoadConvention;
  exercise_class: ExerciseClass | null;
  /** K-3: a conflict was marked unknown — V1 volume credit is 0. */
  conflict_unknown: boolean;
  classification_version: ClassificationVersion;
};

/** K-2: identity is waiting on a player/coach pin. Not K-3. */
export type PendingResolutionPayload = {
  exercise_instance_id: string;
  workout_id: string | null;
  reason: string;
  classification_version: ClassificationVersion;
};

export type ResolutionAppliedPayload = {
  exercise_instance_id: string;
  pending_event_id: string;
  primary: MuscleGroup | null;
  secondary: MuscleGroup[];
  laterality: Laterality;
  load_convention: LoadConvention;
  exercise_class: ExerciseClass | null;
  classification_version: ClassificationVersion;
};

export type ResolutionNotAppliedPayload = {
  exercise_instance_id: string;
  pending_event_id: string;
  reason: string;
};

export type PendingClearedByOverridePayload = {
  exercise_instance_id: string;
  pending_event_id: string;
  override_event_id: string;
};

export type SetLoggedEvent = LedgerEnvelope<"set_logged", SetLoggedPayload>;
export type SetVoidedEvent = LedgerEnvelope<"set_voided", SetVoidedPayload>;
export type WorkoutCompletedEvent = LedgerEnvelope<
  "workout_completed",
  WorkoutCompletedPayload
>;
export type WorkoutVoidedEvent = LedgerEnvelope<"workout_voided", WorkoutVoidedPayload>;
export type IdentityOverrideEvent = LedgerEnvelope<
  "identity_override",
  IdentityOverridePayload
>;
export type PendingResolutionEvent = LedgerEnvelope<
  "pending_resolution",
  PendingResolutionPayload
>;
export type ResolutionAppliedEvent = LedgerEnvelope<
  "resolution_applied",
  ResolutionAppliedPayload
>;
export type ResolutionNotAppliedEvent = LedgerEnvelope<
  "resolution_not_applied",
  ResolutionNotAppliedPayload
>;
export type PendingClearedByOverrideEvent = LedgerEnvelope<
  "pending_cleared_by_override",
  PendingClearedByOverridePayload
>;

export type LedgerEvent =
  | SetLoggedEvent
  | SetVoidedEvent
  | WorkoutCompletedEvent
  | WorkoutVoidedEvent
  | IdentityOverrideEvent
  | PendingResolutionEvent
  | ResolutionAppliedEvent
  | ResolutionNotAppliedEvent
  | PendingClearedByOverrideEvent;

export type VolumeStatus = "below_mev" | "productive" | "high" | "over_mrv" | "none";

export type VolumeLandmarks = {
  mev: number;
  mav_low: number;
  mav_high: number;
  mrv: number;
};

export type MuscleVolumeRow = {
  muscle_group: MuscleGroup;
  effective_sets: number;
  primary_sets: number;
  secondary_sets: number;
  volume_status: VolumeStatus;
  landmarks: VolumeLandmarks;
  lagging: boolean;
};

export type ProgressionAction =
  | "increase_load"
  | "build_reps"
  | "hold"
  | "deload"
  | "blocked";

export type ProgressionExplain = {
  rule_set_version: RuleSetVersion;
  source_workout_ids: string[];
  trigger_metric: string;
  recommended_delta: string | null;
  rationale_code: string;
};

export type NextTarget = {
  sets: number;
  reps: number;
  weight_kg: number | null;
  action: ProgressionAction;
  rule_ids: string[];
  confidence: "high" | "medium" | "low";
  blocked_reason: ProgressionBlockedReason | null;
  explain: ProgressionExplain;
};

export type WorkingSetView = {
  set_index: number;
  side: SetSide | null;
  reps: number | null;
  weight_kg: number | null;
  rir: number | null;
};

export type ExerciseProgression = {
  exercise_instance_id: string;
  exercise_key: string;
  exercise_name: string;
  exercise_class: ExerciseClass;
  laterality: Laterality;
  load_convention: LoadConvention;
  rep_range: RepRange;
  last_exposure: {
    local_date: DateString;
    workout_id: string;
    working_sets: WorkingSetView[];
  } | null;
  next_target: NextTarget;
  flags: string[];
};

export type AdherenceView = {
  planned_sessions_14d: number;
  completed_sessions_14d: number;
  missed_sessions_7d: number;
  planned_rest_days_7d: number;
};

export type EngineRecommendation = {
  recommendation_id: string;
  kind: "load_change" | "volume_change" | "deload" | "hold";
  rule_ids: string[];
  summary_es: string;
  requires_confirmation: true;
  state: "presented";
  explain: ProgressionExplain;
};

export type MuscleIntelligenceMuscle = {
  muscle_group: MuscleGroup;
  fatigue_level: number;
  body_map_band: "ready" | "recovering" | "loaded" | "cooked";
  hours_until_ready: number;
  effective_sets_7d: number;
  volume_status: VolumeStatus;
  landmarks: VolumeLandmarks;
  volume_warning: boolean;
  lagging: boolean;
  growth_level: number;
};

export type MuscleIntelligenceSnapshot = {
  schema_version: number;
  ruleset_version: RuleSetVersion;
  as_of: string;
  local_date: DateString;
  timezone: string;
  timezone_fallback: boolean;
  week: { from: DateString; to: DateString };
  profile: {
    objective: Objective | null;
    experience: ExperienceLevel | null;
  };
  muscles: MuscleIntelligenceMuscle[];
  volume: MuscleVolumeRow[];
  exercises: ExerciseProgression[];
  adherence: AdherenceView;
  recommendations: EngineRecommendation[];
  coach_rules: {
    numbers_source: "engine_only";
    may_change_routine_without_confirmation: false;
    may_write_completion_ledger: false;
  };
};
