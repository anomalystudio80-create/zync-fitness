import type { DateString } from "@/types/database";

/**
 * Streaks are judged in the user's local calendar days, not UTC — training at
 * 11pm and again at 8am must read as two days, and a late-night session must
 * not roll into tomorrow.
 */
export function toDateString(date: Date = new Date()): DateString {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function today(): DateString {
  return toDateString();
}

export function parseDateString(value: DateString): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year!, (month ?? 1) - 1, day ?? 1);
}

export function addDays(value: DateString, days: number): DateString {
  const date = parseDateString(value);
  date.setDate(date.getDate() + days);
  return toDateString(date);
}

/** Whole calendar days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: DateString, to: DateString): number {
  const ms = parseDateString(to).getTime() - parseDateString(from).getTime();
  return Math.round(ms / 86_400_000);
}

export function isConsecutiveDay(
  previous: DateString,
  current: DateString,
): boolean {
  return daysBetween(previous, current) === 1;
}

/** Newest last. `count` local calendar days ending on `end`. */
export function recentDates(count: number, end: DateString = today()): DateString[] {
  return Array.from({ length: count }, (_, index) =>
    addDays(end, index - (count - 1)),
  );
}

export function formatSessionDate(value: DateString): string {
  if (value === today()) return "Today";
  if (value === addDays(today(), -1)) return "Yesterday";
  if (value === addDays(today(), 1)) return "Tomorrow";
  return parseDateString(value).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function isFuture(value: DateString, onDate: DateString = today()): boolean {
  return value > onDate;
}

export function isPast(value: DateString, onDate: DateString = today()): boolean {
  return value < onDate;
}

/** How far ahead the Progress calendar can page and accept a planned session. */
export const PLAN_HORIZON_MONTHS = 3;

export function planHorizonEnd(onDate: DateString = today()): DateString {
  return endOfMonth(addMonths(startOfMonth(onDate), PLAN_HORIZON_MONTHS));
}

export function isPlanableDate(
  value: DateString,
  onDate: DateString = today(),
): boolean {
  return value >= onDate && value <= planHorizonEnd(onDate);
}

/** Four Sunday-first weeks that contain `end` (Duolingo-style streak grid). */
export function streakGrid(end: DateString = today()): DateString[] {
  const saturday = addDays(end, 6 - parseDateString(end).getDay());
  const first = addDays(saturday, -27);
  return Array.from({ length: 28 }, (_, index) => addDays(first, index));
}

export function weekdayLetter(value: DateString): string {
  return parseDateString(value).toLocaleDateString(undefined, {
    weekday: "narrow",
  });
}

export function dayNumber(value: DateString): string {
  return `${parseDateString(value).getDate()}`;
}

/** Short local date for the protocol HUD, e.g. "Thu, Sep 17". */
export function formatHudDate(value: DateString = today()): string {
  return parseDateString(value).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function hoursAgo(hours: number, now: Date = new Date()): string {
  return new Date(now.getTime() - hours * 3_600_000).toISOString();
}

export function startOfMonth(value: DateString = today()): DateString {
  const date = parseDateString(value);
  date.setDate(1);
  return toDateString(date);
}

export function endOfMonth(value: DateString = today()): DateString {
  const date = parseDateString(startOfMonth(value));
  date.setMonth(date.getMonth() + 1);
  date.setDate(0);
  return toDateString(date);
}

export function addMonths(value: DateString, months: number): DateString {
  const date = parseDateString(startOfMonth(value));
  date.setMonth(date.getMonth() + months);
  return toDateString(date);
}

export function isSameMonth(a: DateString, b: DateString): boolean {
  return a.slice(0, 7) === b.slice(0, 7);
}

export function formatMonthTitle(value: DateString): string {
  return parseDateString(value).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
}

/** Sunday-first narrow weekday labels, locale-aware. */
export function sundayWeekdayLetters(): string[] {
  return Array.from({ length: 7 }, (_, index) =>
    new Date(2026, 8, 6 + index).toLocaleDateString(undefined, {
      weekday: "narrow",
    }),
  );
}

/** Six weeks, Sunday-first, padded with neighbouring months. */
export function monthGrid(month: DateString): DateString[] {
  const start = startOfMonth(month);
  const pad = parseDateString(start).getDay();
  const first = addDays(start, -pad);
  return Array.from({ length: 42 }, (_, index) => addDays(first, index));
}
