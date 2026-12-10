import { t } from "@/i18n";

import { WEEK_DAY_LETTERS } from "./splitVisual";
import { SPLIT_OPTIONS, type SplitKind } from "./types";

export type ActiveWeekDay = {
  /** Training day on this split's weekly map. */
  planned: boolean;
  /** Session already logged this week. */
  done: boolean;
  isToday: boolean;
};

/** Short focus line under the title — day count · split parts (mock-v2). */
export function activeRoutineSubtitle(kind: SplitKind | null | undefined, dayCount: number): string {
  const days = t("routines.days", { count: dayCount });
  if (!kind) return days;
  return `${days} · ${t(`routines.splits.${kind}Focus`)}`;
}

/** Build a Mon…Sun strip from the split's weekDays + optional done/today indexes. */
export function buildActiveWeekDays(
  kind: SplitKind | null | undefined,
  opts?: { todayIndex?: number; doneIndexes?: readonly number[] },
): ActiveWeekDay[] {
  const planned = new Set(SPLIT_OPTIONS.find((row) => row.kind === kind)?.weekDays ?? []);
  const done = new Set(opts?.doneIndexes ?? []);
  const today =
    opts?.todayIndex ??
    (() => {
      const d = new Date().getDay();
      return (d + 6) % 7; // Mon=0 … Sun=6
    })();
  return WEEK_DAY_LETTERS.map((_, index) => ({
    planned: planned.has(index),
    done: done.has(index),
    isToday: index === today,
  }));
}
