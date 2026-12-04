import { getLanguage, t } from "@/i18n";
import type { DateString } from "@/types/database";

export {
  addDays,
  addMonths,
  dayNumber,
  daysBetween,
  endOfMonth,
  hoursAgo,
  isConsecutiveDay,
  isFuture,
  isPast,
  isPlanableDate,
  isSameMonth,
  monthGrid,
  parseDateString,
  PLAN_HORIZON_MONTHS,
  planHorizonEnd,
  recentDates,
  startOfMonth,
  streakGrid,
  toDateString,
  today,
} from "@/lib/calendar";

import {
  addDays,
  parseDateString,
  today,
} from "@/lib/calendar";

function dateLocale(): string {
  return getLanguage() === "es" ? "es-419" : "en-US";
}

export function formatSessionDate(value: DateString): string {
  if (value === today()) return t("dates.today");
  if (value === addDays(today(), -1)) return t("dates.yesterday");
  if (value === addDays(today(), 1)) return t("dates.tomorrow");
  return parseDateString(value).toLocaleDateString(dateLocale(), {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

/** Compact day + month, e.g. "29 nov" / "Nov 29". */
export function formatShortDate(value: DateString): string {
  return parseDateString(value).toLocaleDateString(dateLocale(), {
    month: "short",
    day: "numeric",
  });
}

export function weekdayLetter(value: DateString): string {
  return parseDateString(value).toLocaleDateString(dateLocale(), {
    weekday: "narrow",
  });
}

export function formatHudDate(value: DateString = today()): string {
  return parseDateString(value).toLocaleDateString(dateLocale(), {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function formatMonthTitle(value: DateString): string {
  return parseDateString(value).toLocaleDateString(dateLocale(), {
    month: "long",
    year: "numeric",
  });
}

export function sundayWeekdayLetters(): string[] {
  return Array.from({ length: 7 }, (_, index) =>
    new Date(2026, 8, 6 + index).toLocaleDateString(dateLocale(), {
      weekday: "narrow",
    }),
  );
}
