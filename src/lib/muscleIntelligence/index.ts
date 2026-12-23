export {
  RULE_SET_VERSION,
  CLASSIFICATION_VERSION,
  SNAPSHOT_SCHEMA_VERSION,
  DEFAULT_TIMEZONE,
  DEFAULT_TARGET_RIR,
} from "@/lib/muscleIntelligence/versions";

export {
  emptyLedger,
  appendEvent,
  orderedEvents,
  nextSeq,
  liveSets,
  completedWorkoutIds,
  latestOverride,
  pendingResolutionState,
  isPendingResolutionOpen,
  workoutIdOf,
  setLoggedEvent,
  setVoidedEvent,
  workoutCompletedEvent,
  workoutVoidedEvent,
  identityOverrideEvent,
  pendingResolutionEvent,
  resolutionAppliedEvent,
  resolutionNotAppliedEvent,
  pendingClearedByOverrideEvent,
} from "@/lib/muscleIntelligence/ledger";

export {
  resolveExerciseKey,
  resolveIdentity,
  foldName,
  isUnilateralExercise,
  lateralityOfName,
  customPrimaryOf,
  isKnownCatalogName,
  isCustomPrimaryMuscle,
  CUSTOM_PRIMARY_MUSCLES,
} from "@/lib/muscleIntelligence/identity";
export type { CustomPrimaryMuscle } from "@/lib/muscleIntelligence/identity";

export {
  isCompletedVolumeSet,
  describeRejectedVolume,
  isSetType,
  isWarmUpSet,
} from "@/lib/muscleIntelligence/evidence";

export { SET_TYPES, SET_SIDES } from "@/lib/muscleIntelligence/types";
export type { SetType, SetSide } from "@/lib/muscleIntelligence/types";

export {
  unilateralCompletedSets,
  exerciseCompletedSets,
  weightedCompletedUnits,
  muscleCredits,
  bothSidesCleared,
  bothSidesClearedTop,
  unknownSideCount,
  PRIMARY_CREDIT,
  SECONDARY_CREDIT,
} from "@/lib/muscleIntelligence/credit";

export {
  volumeForLocalWeek,
  volumeTrailing7d,
  volumeInWindow,
  landmarksFor,
  volumeStatus,
  instanceBundles,
} from "@/lib/muscleIntelligence/volume";

export { nextTarget, parseRepRange, loadIncrement, lastExposures } from "@/lib/muscleIntelligence/progression";

export { engineFlags } from "@/lib/muscleIntelligence/flags";

export {
  eventsFromWorkouts,
  pinIdentityOverride,
  MISSING_SERVER_TIMESTAMP,
} from "@/lib/muscleIntelligence/fromWorkouts";
export type { SetLike, AdaptOptions } from "@/lib/muscleIntelligence/fromWorkouts";

export {
  CLASSIFICATION_REGISTRY_V1,
  lookupClassification,
  isStampedExerciseKey,
} from "@/lib/muscleIntelligence/classificationRegistry";

export {
  WorkoutWriteError,
  assertWorkoutUnlocked,
  assertWorkoutLockFieldsImmutable,
  assertAppendMuscleIntelligenceEvent,
  isWorkoutLocked,
  isAppendRpcEventType,
  isPostLockAppendEventType,
  validateConfirmSet,
  confirmSetsRpcPayload,
  persistConfirmedSet,
  persistSetVoid,
  persistPendingResolution,
  persistResolutionApplied,
  persistResolutionNotApplied,
  persistPendingClearedByOverride,
  eventsFromPersistedOrWorkouts,
  isMissingRpcError,
  isUniqueSetConflictError,
  workoutSetConflictKey,
  resolveAppendWorkoutId,
  CONFIRM_RPC_NAME,
  VOID_RPC_NAME,
  APPEND_EVENT_RPC_NAME,
  APPEND_RPC_EVENT_TYPES,
  POST_LOCK_APPEND_EVENT_TYPES,
} from "@/lib/muscleIntelligence/writeProtocol";

export {
  buildMuscleIntelligence,
  intelligenceFromLogs,
  snapshotJson,
} from "@/lib/muscleIntelligence/snapshot";

export { formatMuscleIntelligence } from "@/lib/muscleIntelligence/coach";

export {
  INSIGHT_MUSCLES,
  WEEKLY_VOLUME_BANDS,
  beatLastSession,
  buildMuscleInsights,
  classifyWeeklyVolume,
  formatInsightNames,
  formatRecoveryLine,
  formatVolumeLine,
  insightFor,
  insightsForGroup,
  insightsFromLogs,
  progressionCueFromWorkingSets,
  recoveryFromStimulus,
  recoveryWindowHours,
  weeklyBandFor,
} from "@/lib/muscleIntelligence/insights";
export type {
  BeatLastSessionCue,
  InsightMuscle,
  MuscleInsight,
  MuscleInsightsSnapshot,
  RecoveryInsightState,
  VolumeBandStatus,
  WeeklyVolumeBand,
} from "@/lib/muscleIntelligence/insights";

export {
  localDateInZone,
  weekBounds,
  inLocalWeek,
  resolveTimezone,
} from "@/lib/muscleIntelligence/weeks";

export type {
  LedgerEvent,
  MuscleIntelligenceSnapshot,
  ProgressionBlockedReason,
  NextTarget,
  MuscleVolumeRow,
} from "@/lib/muscleIntelligence/types";
