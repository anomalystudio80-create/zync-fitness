import { t } from "@/i18n";
import { daysBetween, toDateString } from "@/lib/calendar";
import { FATIGUE, hoursUntilRecovered } from "@/lib/fatigue";
import { resolveIdentity } from "@/lib/muscleIntelligence/identity";
import { MUSCLE_GROUPS, muscleLabel, tapGroupLabel, tapTargets, type MuscleGroup } from "@/lib/muscles";
import type { MuscleStateMap } from "@/services/database";
import type { WorkoutWithExercises } from "@/types/database";

export type BodyFacing = "front" | "back";

/**
 * The side each group is best seen from; picking one from the chip list turns
 * the body to it. Shoulders, forearms and calves read on both.
 */
export const FACE_MUSCLES: Record<BodyFacing, readonly MuscleGroup[]> = {
  front: ["shoulders", "chest", "biceps", "forearms", "core", "quads", "calves"],
  back: ["shoulders", "back", "lats", "triceps", "forearms", "glutes", "hamstrings", "calves"],
};

/**
 * Every group the body art draws on each side, smaller appearances included:
 * the upper traps and the edge of the lats show from the front, the lower back
 * and obliques from behind.
 */
/**
 * Union of visible zones across male/female for each facing (minimal v3).
 * Prefer `visibleMuscles(viewId(...))` when sex is known — male front has no lats.
 */
export const FACE_DRAWN: Record<BodyFacing, readonly MuscleGroup[]> = {
  front: ["chest", "lats", "shoulders", "biceps", "triceps", "forearms", "core", "quads", "calves"],
  back: ["back", "lats", "shoulders", "biceps", "triceps", "forearms", "glutes", "hamstrings", "calves"],
};

/** On-body callout card, in points. */
export const CALLOUT = { width: 112, height: 80, margin: 8, gap: 10 } as const;

export type CalloutLayout = {
  /** How far the figure slides left so the card clears it. */
  shift: number;
  /** The point on the muscle the leader line starts from. */
  dotX: number;
  dotY: number;
  cardLeft: number;
  cardTop: number;
};

/**
 * Places the callout card on the right edge of the stage, level with the
 * muscle, and slides the figure left just enough that the card never covers
 * it. `box` is the art's viewBox and the art fills the stage height; `anchor`
 * and `bodyLeft` / `bodyRight` are in the same canvas units.
 */
export function calloutLayout({
  stageWidth,
  stageHeight,
  box,
  bodyLeft,
  bodyRight,
  anchor,
}: {
  stageWidth: number;
  stageHeight: number;
  box: { x: number; y: number; width: number; height: number };
  bodyLeft: number;
  bodyRight: number;
  anchor: { x: number; y: number };
}): CalloutLayout | null {
  if (!(stageWidth > 0) || !(stageHeight > 0)) return null;
  const scale = stageHeight / box.height;
  const artLeft = (stageWidth - box.width * scale) / 2;
  const toX = (x: number) => artLeft + (x - box.x) * scale;
  const cardLeft = stageWidth - CALLOUT.margin - CALLOUT.width;
  const room = Math.max(0, toX(bodyLeft) - 4);
  const shift = Math.min(room, Math.max(0, toX(bodyRight) + CALLOUT.gap - cardLeft));
  const dotY = (anchor.y - box.y) * scale;
  const cardTop = Math.min(
    Math.max(CALLOUT.margin, stageHeight - CALLOUT.margin - CALLOUT.height),
    Math.max(CALLOUT.margin, dotY - CALLOUT.height / 2),
  );
  return { shift, dotX: toX(anchor.x) - shift, dotY, cardLeft, cardTop };
}

export type BodyModelChoice = "male" | "female";

export function parseBodyModel(value: unknown): BodyModelChoice | null {
  return value === "male" || value === "female" ? value : null;
}

/** Saved choice first, then the profile's biological sex, otherwise male. */
export function resolveBodyModel(saved: unknown, profileSex: unknown): BodyModelChoice {
  return parseBodyModel(saved) ?? parseBodyModel(profileSex) ?? "male";
}

const MIN_BODY = 320;
const MAX_BODY = 560;

/**
 * Body-map height for a window: a bit over half the screen, clamped, so the
 * v3 figure (taller framing) still fits from iPhone SE to Pro Max.
 */
export function bodyHeightFor(windowHeight: number): number {
  const height = Number.isFinite(windowHeight) ? windowHeight : 0;
  return Math.round(Math.min(MAX_BODY, Math.max(MIN_BODY, height * 0.54)));
}

/**
 * Four readable bands on top of the continuous colour ramp, cut on the shared
 * FATIGUE thresholds (never hardcoded numbers).
 */
export type RecoveryBand = "ready" | "recovering" | "loaded" | "cooked";

export function recoveryBand(fatigueLevel: number): RecoveryBand {
  if (fatigueLevel > FATIGUE.AI_AVOID) return "cooked";
  if (fatigueLevel > FATIGUE.HEATMAP) return "loaded";
  if (fatigueLevel > FATIGUE.FRESH_MAX) return "recovering";
  return "ready";
}

export function recoveryPercent(fatigueLevel: number): number {
  const fatigue = Number.isFinite(fatigueLevel) ? fatigueLevel : 0;
  return Math.round(100 - Math.min(100, Math.max(0, fatigue)));
}

/** Muscles that pulse on the map: under 40 % recovered, i.e. above AI_AVOID. */
export function shouldPulse(fatigueLevel: number): boolean {
  return fatigueLevel > FATIGUE.AI_AVOID;
}

export function fatigueOf(states: Partial<MuscleStateMap>, muscle: MuscleGroup): number {
  const value = states[muscle]?.fatigue_level ?? 0;
  return Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;
}

/** Worst reading across a tap group (arms = biceps + triceps). */
export function groupFatigue(states: Partial<MuscleStateMap>, muscles: readonly MuscleGroup[]): number {
  return muscles.reduce((worst, muscle) => Math.max(worst, fatigueOf(states, muscle)), 0);
}

export type BodyMapSummary = { cooked: number; recovering: number; ready: number };

/** Header counts over all 12 groups. A group with no row yet counts as ready. */
export function bodyMapSummary(states: Partial<MuscleStateMap>): BodyMapSummary {
  const summary: BodyMapSummary = { cooked: 0, recovering: 0, ready: 0 };
  for (const muscle of MUSCLE_GROUPS) {
    const band = recoveryBand(fatigueOf(states, muscle));
    if (band === "cooked") summary.cooked += 1;
    else if (band === "ready") summary.ready += 1;
    else summary.recovering += 1;
  }
  return summary;
}

/**
 * Tap → selection. A tap expands through `tapTargets` (either arm selects
 * biceps + triceps); tapping the group that is already selected clears it.
 */
export function nextSelection(
  current: readonly MuscleGroup[] | null,
  tapped: MuscleGroup,
): MuscleGroup[] | null {
  const group = tapTargets(tapped);
  if (current && sameGroup(current, group)) return null;
  return group;
}

export function isSelected(selection: readonly MuscleGroup[] | null, muscle: MuscleGroup): boolean {
  return selection !== null && selection.includes(muscle);
}

function sameGroup(a: readonly MuscleGroup[], b: readonly MuscleGroup[]): boolean {
  return a.length === b.length && a.every((muscle) => b.includes(muscle));
}

/**
 * Side to show for a selection made off the body (the chip list): keep the
 * current side if it is a good view of any selected muscle, otherwise turn.
 */
export function facingForSelection(
  selection: readonly MuscleGroup[] | null,
  current: BodyFacing,
): BodyFacing {
  if (!selection || selection.length === 0) return current;
  if (selection.some((muscle) => FACE_MUSCLES[current].includes(muscle))) return current;
  const other: BodyFacing = current === "front" ? "back" : "front";
  return selection.some((muscle) => FACE_MUSCLES[other].includes(muscle)) ? other : current;
}

export type MuscleChip = {
  key: string;
  muscles: MuscleGroup[];
  label: string;
  fatigue: number;
  recovery: number;
};

/**
 * Every tap group (arms merged), most fatigued first. Doubles as the
 * accessible / big-target way to pick a muscle.
 */
export function rankedChips(states: Partial<MuscleStateMap>): MuscleChip[] {
  const seen = new Set<string>();
  const chips: MuscleChip[] = [];
  for (const muscle of MUSCLE_GROUPS) {
    const muscles = tapTargets(muscle);
    const key = muscles.join("+");
    if (seen.has(key)) continue;
    seen.add(key);
    const fatigue = groupFatigue(states, muscles);
    chips.push({ key, muscles, label: tapGroupLabel(muscles), fatigue, recovery: recoveryPercent(fatigue) });
  }
  return chips
    .map((chip, order) => ({ chip, order }))
    .sort((a, b) => b.chip.fatigue - a.chip.fatigue || a.order - b.order)
    .map(({ chip }) => chip);
}

export type LastTrained =
  | { kind: "workout"; daysAgo: number }
  | { kind: "logged"; hoursAgo: number }
  | null;

export type MuscleTip = "ready" | "readyTarget" | "recovering" | "loaded" | "cooked";

export type MuscleDetail = {
  muscles: MuscleGroup[];
  label: string;
  /** Per-muscle recovery when a tap group has more than one muscle (arms). */
  members: { muscle: MuscleGroup; label: string; recovery: number }[];
  fatigue: number;
  recovery: number;
  band: RecoveryBand;
  /** Hours until back under FATIGUE.HEATMAP (same line the readiness sheet uses). */
  hoursUntilReady: number;
  lastTrained: LastTrained;
  targeted: boolean;
  tip: MuscleTip;
};

/**
 * Everything the detail panel shows for a tapped group. `states` are the
 * snapshot rows, already decayed to now while `last_updated` still holds the
 * stored reading's time, so the ready-in maths must not decay them again.
 */
export function muscleDetail({
  muscles,
  states,
  workouts = [],
  targeted = [],
  now = new Date(),
}: {
  muscles: readonly MuscleGroup[];
  states: Partial<MuscleStateMap>;
  workouts?: readonly WorkoutWithExercises[];
  targeted?: readonly MuscleGroup[];
  now?: Date;
}): MuscleDetail {
  const fatigue = groupFatigue(states, muscles);
  const band = recoveryBand(fatigue);
  const isTargeted = muscles.some((muscle) => targeted.includes(muscle));

  let hoursUntilReady = 0;
  for (const muscle of muscles) {
    const state = states[muscle];
    if (!state) continue;
    const asOfReading = new Date(state.last_updated);
    const hours = hoursUntilRecovered(
      state,
      Number.isFinite(asOfReading.getTime()) ? asOfReading : now,
    );
    hoursUntilReady = Math.max(hoursUntilReady, hours);
  }

  return {
    muscles: [...muscles],
    label: tapGroupLabel(muscles),
    members:
      muscles.length > 1
        ? muscles.map((muscle) => ({
            muscle,
            label: muscleLabel(muscle),
            recovery: recoveryPercent(fatigueOf(states, muscle)),
          }))
        : [],
    fatigue,
    recovery: recoveryPercent(fatigue),
    band,
    hoursUntilReady,
    lastTrained: lastTrainedFor(muscles, states, workouts, now, fatigue),
    targeted: isTargeted,
    tip: band === "ready" ? (isTargeted ? "readyTarget" : "ready") : band,
  };
}

function lastTrainedFor(
  muscles: readonly MuscleGroup[],
  states: Partial<MuscleStateMap>,
  workouts: readonly WorkoutWithExercises[],
  now: Date,
  fatigue: number,
): LastTrained {
  let latest: string | null = null;
  for (const workout of workouts) {
    if (workout.status !== "Completed") continue;
    const hit = workout.exercises.some((exercise) => {
      const identity = resolveIdentity({
        name: exercise.exercise_name,
        storedMuscles: exercise.target_muscles,
        primaryMuscle: exercise.primaryMuscle,
        weightKg: exercise.weight_used,
      });
      const tagged = identity.primary
        ? [identity.primary, ...identity.secondary]
        : exercise.target_muscles;
      return tagged.some((muscle) => muscles.includes(muscle));
    });
    if (hit && (latest === null || workout.date > latest)) latest = workout.date;
  }
  if (latest) {
    return { kind: "workout", daysAgo: Math.max(0, daysBetween(latest, toDateString(now))) };
  }

  // No session in the recent history, but the muscle still carries load
  // (a manual "sore" tap or onboarding seed): fall back to the reading's age.
  if (fatigue <= FATIGUE.FRESH_MAX) return null;
  let newest = Number.NEGATIVE_INFINITY;
  for (const muscle of muscles) {
    const at = new Date(states[muscle]?.last_updated ?? "").getTime();
    if (Number.isFinite(at)) newest = Math.max(newest, at);
  }
  if (!Number.isFinite(newest)) return null;
  return { kind: "logged", hoursAgo: Math.max(0, (now.getTime() - newest) / 3_600_000) };
}

export function lastTrainedLabel(last: LastTrained): string {
  if (!last) return t("muscleSheet.noneLogged");
  if (last.kind === "logged") {
    const hours = Math.round(last.hoursAgo);
    if (hours < 24) return t("muscleSheet.hoursAgo", { count: Math.max(1, hours) });
    return t("muscleSheet.daysAgo", { count: Math.round(hours / 24) });
  }
  if (last.daysAgo === 0) return t("muscleSheet.today");
  if (last.daysAgo === 1) return t("muscleSheet.yesterday");
  return t("muscleSheet.daysAgo", { count: last.daysAgo });
}

export function readyInLabel(detail: Pick<MuscleDetail, "hoursUntilReady" | "band">): string {
  if (detail.hoursUntilReady > 0) {
    if (detail.hoursUntilReady < 1) return t("muscleSheet.readyLessHour");
    return t("muscleSheet.readyHours", { count: Math.round(detail.hoursUntilReady) });
  }
  return detail.band === "recovering" ? t("muscleSheet.readyLight") : t("muscleSheet.readyNow");
}

/** Third line of the on-body callout: "listo en ~18 h", "listo", "solo ligero". */
export function calloutReadyLabel(detail: Pick<MuscleDetail, "hoursUntilReady" | "band">): string {
  if (detail.hoursUntilReady > 0) return t("avatar.calloutReadyIn", { time: readyInLabel(detail) });
  return detail.band === "recovering" ? t("avatar.calloutLight") : t("avatar.calloutReady");
}

export function bandLabel(band: RecoveryBand): string {
  return t(`muscleSheet.band.${band}`);
}

export function tipLabel(tip: MuscleTip): string {
  return t(`muscleSheet.tip.${tip}`);
}

export function muscleA11yLabel(muscles: readonly MuscleGroup[], states: Partial<MuscleStateMap>): string {
  const name = muscles.length === 1 && muscles[0] ? muscleLabel(muscles[0]) : tapGroupLabel(muscles);
  return t("avatar.muscleA11y", { name, percent: recoveryPercent(groupFatigue(states, muscles)) });
}
