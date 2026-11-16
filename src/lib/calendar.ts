import type { DateString } from "@/types/database";

/**
 * Local calendar math. Kept free of i18n so tests and recap code can import
 * it without pulling React Native.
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

export function recentDates(count: number, end: DateString = today()): DateString[] {
  return Array.from({ length: count }, (_, index) =>
    addDays(end, index - (count - 1)),
  );
}

export function isFuture(value: DateString, onDate: DateString = today()): boolean {
  return value > onDate;
}

export function isPast(value: DateString, onDate: DateString = today()): boolean {
  return value < onDate;
}

export const PLAN_HORIZON_MONTHS = 3;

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

export function planHorizonEnd(onDate: DateString = today()): DateString {
  return endOfMonth(addMonths(startOfMonth(onDate), PLAN_HORIZON_MONTHS));
}

export function isPlanableDate(
  value: DateString,
  onDate: DateString = today(),
): boolean {
  return value >= onDate && value <= planHorizonEnd(onDate);
}

export function streakGrid(end: DateString = today()): DateString[] {
  const saturday = addDays(end, 6 - parseDateString(end).getDay());
  const first = addDays(saturday, -27);
  return Array.from({ length: 28 }, (_, index) => addDays(first, index));
}

export function dayNumber(value: DateString): string {
  return `${parseDateString(value).getDate()}`;
}

export function hoursAgo(hours: number, now: Date = new Date()): string {
  return new Date(now.getTime() - hours * 3_600_000).toISOString();
}

export function monthGrid(month: DateString): DateString[] {
  const start = startOfMonth(month);
  const pad = parseDateString(start).getDay();
  const first = addDays(start, -pad);
  return Array.from({ length: 42 }, (_, index) => addDays(first, index));
}

/** Local week: Sunday through Saturday. */
export function startOfLocalWeek(onDate: DateString): DateString {
  const date = parseDateString(onDate);
  date.setDate(date.getDate() - date.getDay());
  return toDateString(date);
}

export function endOfLocalWeek(onDate: DateString): DateString {
  return addDays(startOfLocalWeek(onDate), 6);
}
