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

/**
 * Prefer a clean two-line title: "<Split>" / "de Pedro".
 * Returned as separate lines so each can `numberOfLines={1}` + autofit
 * (a single Text with `\n` still soft-wraps the first line into the budget).
 */
export function formatActiveRoutineTitle(name: string): { primary: string; secondary?: string } {
  const trimmed = name.trim();
  const match = /^(.*?)\s+(de\s+\S+)$/iu.exec(trimmed);
  if (match?.[1] && match[2]) {
    return { primary: match[1], secondary: match[2] };
  }
  return { primary: trimmed };
}

/**
 * Planned Mon=0…Sun=6 indexes for a split, capped to the actual routine
 * day count (so Full Body 2-day shows two dots, not the template's three).
 * Custom / unknown kinds get the first N weekdays.
 */
export function plannedWeekdayIndexes(
  kind: SplitKind | null | undefined,
  trainingDays?: number,
): number[] {
  const option = kind ? SPLIT_OPTIONS.find((row) => row.kind === kind) : undefined;
  const base = option ? [...option.weekDays] : [];
  const count = Math.max(
    0,
    Math.min(7, trainingDays ?? option?.defaultDays ?? base.length),
  );
  if (count === 0) return [];

  if (base.length > 0) {
    if (base.length >= count) return base.slice(0, count);
    const out = [...base];
    for (let day = 0; day < 7 && out.length < count; day += 1) {
      if (!out.includes(day)) out.push(day);
    }
    return out.slice(0, count).sort((a, b) => a - b);
  }

  return Array.from({ length: count }, (_, index) => index);
}

/** Build a Mon…Sun strip from the routine's day count + optional done/today. */
export function buildActiveWeekDays(
  kind: SplitKind | null | undefined,
  opts?: {
    todayIndex?: number;
    doneIndexes?: readonly number[];
    /** Actual routine day count — trims/extends the template week map. */
    trainingDays?: number;
    /** Explicit Mon=0…Sun=6 planned indexes (wins over kind template). */
    plannedIndexes?: readonly number[];
  },
): ActiveWeekDay[] {
  const planned = new Set(
    opts?.plannedIndexes ?? plannedWeekdayIndexes(kind, opts?.trainingDays),
  );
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
