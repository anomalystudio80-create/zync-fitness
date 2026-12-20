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
  setLoggedEvent,
  setVoidedEvent,
  workoutCompletedEvent,
  workoutVoidedEvent,
  identityOverrideEvent,
} from "@/lib/muscleIntelligence/ledger";

export {
  resolveExerciseKey,
  resolveIdentity,
  foldName,
  isUnilateralExercise,
  lateralityOfName,
} from "@/lib/muscleIntelligence/identity";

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
  buildMuscleIntelligence,
  intelligenceFromLogs,
  snapshotJson,
} from "@/lib/muscleIntelligence/snapshot";

export { formatMuscleIntelligence } from "@/lib/muscleIntelligence/coach";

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
