import { FATIGUE, hoursUntilRecovered } from "@/lib/fatigue";
import { muscleLabel, type MuscleGroup } from "@/lib/muscles";
import {
  protocolDayMuscleGroups,
  protocolDayMuscles,
} from "@/lib/protocolSession";
import type { ProtocolDay, TrainingProtocol } from "@/services/aiCoach";
import type { FatigueSnapshot } from "@/services/database";
import type { WorkoutWithExercises } from "@/types/database";
import type { SleepNight } from "@/lib/sleepCheck";
import { ZYNC } from "@/lib/theme";
import { t } from "@/i18n";

export type ReadinessKind = "loading" | "baseline" | "clear" | "around" | "hold";

/** Accent for the Today readiness pill icon + score by verdict. */
export function readinessAccent(kind: ReadinessKind): string {
  switch (kind) {
    case "hold":
      return ZYNC.ember;
    case "around":
      return ZYNC.orange;
    case "baseline":
      return ZYNC.steel;
    case "clear":
      return ZYNC.orange;
    case "loading":
    default:
      return ZYNC.ghost;
  }
}

export type ReadinessBandItem = {
  muscle: MuscleGroup;
  label: string;
  /** Recovery clock, already formatted ("~18h" or "<1h"). */
  eta?: string;
};

export type ReadinessView = {
  kind: ReadinessKind;
  headline: string;
  score: number | null;
  load: ReadinessBandItem[];
  wait: ReadinessBandItem[];
  avoid: ReadinessBandItem[];
  protocolLine: string | null;
  /** Another split day with more fresh focus muscles than the one on screen. */
  switchTo: ProtocolDay | null;
  sleep: SleepNight | null;
};

/**
 * Turns the single readiness number into a training decision.
 * 100 is "nothing is still sore," not a performance grade.
 */
export function describeReadiness(input: {
  snapshot: FatigueSnapshot | null;
  protocol: TrainingProtocol | null;
  selectedDay: number;
  recent: WorkoutWithExercises[];
  sleep?: SleepNight | null;
}): ReadinessView {
  const { snapshot, protocol, selectedDay, recent } = input;
  const sleep = input.sleep ?? null;
  if (!snapshot) {
    return {
      kind: "loading",
      headline: t("readinessLib.loading"),
      score: null,
      load: [],
      wait: [],
      avoid: [],
      protocolLine: null,
      switchTo: null,
      sleep,
    };
  }

  const day =
    protocol?.split.find((entry) => entry.day === selectedDay) ??
    protocol?.split[0] ??
    null;
  const focus = day ? protocolDayMuscleGroups(day) : [];
  const score = Math.round(100 - snapshot.averageFatigue);
  const load = focus
    .filter((muscle) => fatigueOf(snapshot, muscle) <= FATIGUE.FRESH_MAX)
    .map(band);
  const wait = snapshot.states
    .filter((state) => hoursUntilRecovered(state) > 0)
    .map((state) => ({
      ...band(state.muscle_group),
      eta: etaLabel(hoursUntilRecovered(state)),
    }));
  const avoid = snapshot.states
    .filter((state) => state.fatigue_level > FATIGUE.AI_AVOID)
    .map((state) => band(state.muscle_group));

  const completed = recent.some((workout) => workout.status === "Completed");
  const baseline = !completed && snapshot.averageFatigue <= 1;
  const hot = focus.filter((muscle) => fatigueOf(snapshot, muscle) > FATIGUE.FRESH_MAX);
  const cooked = focus.filter((muscle) => fatigueOf(snapshot, muscle) > FATIGUE.AI_AVOID);
  const open = focus.filter((muscle) => fatigueOf(snapshot, muscle) <= FATIGUE.FRESH_MAX);

  let kind: ReadinessKind = "clear";
  let headline = t("readinessLib.clear");
  if (baseline) {
    kind = "baseline";
    headline = t("readinessLib.baseline");
  } else if (focus.length > 0 && cooked.length * 2 > focus.length) {
    kind = "hold";
    headline = t("readinessLib.hold");
  } else if (hot.length > 0) {
    kind = "around";
    headline = sentence(aroundHeadline(hot, open));
  }

  const adjusted = applySleep(kind, headline, sleep);
  kind = adjusted.kind;
  headline = adjusted.headline;

  return {
    kind,
    headline,
    score,
    load,
    wait,
    avoid,
    protocolLine: day
      ? `${t("common.day", { n: day.day })} · ${day.title} · ${protocolDayMuscles(day)}`
      : null,
    switchTo:
      kind === "around" && protocol && day
        ? fresherDay(protocol, day, snapshot)
        : null,
    sleep,
  };
}

function applySleep(
  kind: ReadinessKind,
  headline: string,
  sleep: SleepNight | null,
): { kind: ReadinessKind; headline: string } {
  if (!sleep || sleep === "well" || kind === "loading") return { kind, headline };
  if (sleep === "ok") {
    if (kind === "clear") {
      return { kind, headline: t("readinessLib.okClear") };
    }
    if (kind === "baseline") {
      return { kind, headline: t("readinessLib.okBaseline") };
    }
    return { kind, headline };
  }
  if (kind === "clear" || kind === "baseline") {
    return { kind: "around", headline: t("readinessLib.roughClear") };
  }
  if (kind === "hold") {
    return {
      kind,
      headline: t("readinessLib.roughHold"),
    };
  }
  return { kind, headline };
}

function fatigueOf(snapshot: FatigueSnapshot, muscle: MuscleGroup): number {
  return snapshot.byMuscle[muscle]?.fatigue_level ?? 0;
}

function band(muscle: MuscleGroup): ReadinessBandItem {
  return { muscle, label: muscleLabel(muscle).toLowerCase() };
}

function etaLabel(hours: number): string {
  if (hours < 1) return "<1h";
  return `~${Math.round(hours)}h`;
}

function sentence(text: string): string {
  if (!text) return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function aroundHeadline(hot: MuscleGroup[], open: MuscleGroup[]): string {
  const hotLine = t("readinessLib.stillHot", { names: joinLabels(hot), count: hot.length });
  if (open.length === 0) return hotLine;
  return `${hotLine} ${t("readinessLib.open", { names: joinLabels(open), count: open.length })}`;
}

function joinLabels(muscles: MuscleGroup[]): string {
  const names = muscles.map((muscle) => muscleLabel(muscle).toLowerCase());
  if (names.length <= 1) return names[0] ?? t("readinessLib.thoseGroups");
  if (names.length === 2) return `${names[0]} ${t("common.and")} ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}${t("common.listAnd")}${names[names.length - 1]}`;
}

function fresherDay(
  protocol: TrainingProtocol,
  current: ProtocolDay,
  snapshot: FatigueSnapshot,
): ProtocolDay | null {
  const score = (day: ProtocolDay) =>
    protocolDayMuscleGroups(day).filter(
      (muscle) => fatigueOf(snapshot, muscle) <= FATIGUE.FRESH_MAX,
    ).length;
  const currentScore = score(current);
  let best: ProtocolDay | null = null;
  let bestScore = currentScore;
  for (const day of protocol.split) {
    if (day.day === current.day) continue;
    const next = score(day);
    if (next > bestScore) {
      best = day;
      bestScore = next;
    }
  }
  return best;
}
