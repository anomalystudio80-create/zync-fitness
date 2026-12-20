import { endOfLocalWeek, startOfLocalWeek } from "@/lib/calendar";
import type { DateString } from "@/types/database";
import { DEFAULT_TIMEZONE } from "@/lib/muscleIntelligence/versions";

export type ResolvedTimezone = {
  timezone: string;
  timezone_fallback: boolean;
};

/**
 * DI-15: never silently default a missing/invalid zone without a marker.
 * Callers that omit timezone get DEFAULT_TIMEZONE and `timezone_fallback: true`.
 */
export function resolveTimezone(timezone?: string | null): ResolvedTimezone {
  const trimmed = typeof timezone === "string" ? timezone.trim() : "";
  if (!trimmed) {
    return { timezone: DEFAULT_TIMEZONE, timezone_fallback: true };
  }
  try {
    Intl.DateTimeFormat("en-CA", { timeZone: trimmed }).format(new Date());
    return { timezone: trimmed, timezone_fallback: false };
  } catch {
    return { timezone: DEFAULT_TIMEZONE, timezone_fallback: true };
  }
}

/**
 * Sunday–Saturday local weeks, computed on read (DI-15). Never persist a
 * week bucket — timezone or a late offline event would make it lie.
 */
export function localDateInZone(
  at: Date | string,
  timeZone?: string,
): DateString {
  const { timezone } = resolveTimezone(timeZone);
  const date = typeof at === "string" ? new Date(at) : at;
  if (!Number.isFinite(date.getTime())) {
    return startOfLocalWeek("1970-01-04");
  }
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const year = parts.find((part) => part.type === "year")?.value;
    const month = parts.find((part) => part.type === "month")?.value;
    const day = parts.find((part) => part.type === "day")?.value;
    if (year && month && day) return `${year}-${month}-${day}`;
  } catch {
    // Invalid IANA already folded by resolveTimezone; host local is last resort.
  }
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function weekBounds(
  localDate: DateString,
): { from: DateString; to: DateString } {
  return {
    from: startOfLocalWeek(localDate),
    to: endOfLocalWeek(localDate),
  };
}

export function inLocalWeek(localDate: DateString, onDate: DateString): boolean {
  const week = weekBounds(onDate);
  return localDate >= week.from && localDate <= week.to;
}
