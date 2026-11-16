import { daysBetween, today } from "@/lib/dates";
import type { DateString, UserProfile } from "@/types/database";
import { t } from "@/i18n";

/**
 * Smart streaks: a completed workout and a checked-in rest day are the same
 * event. The counter only breaks when a local calendar day passes with no
 * check-in of either kind.
 */

export type StreakCheckinStatus = "checked-in" | "due" | "broken";

export type StreakView = {
  count: number;
  status: StreakCheckinStatus;
  checkedInToday: boolean;
  /** Short label for the header chip. */
  badge: string;
  /** One-line status under the count. */
  hint: string;
};

export function hasCheckedInOn(
  profile: Pick<UserProfile, "last_streak_date"> | null,
  date: DateString = today(),
): boolean {
  return profile?.last_streak_date === date;
}

export function streakStatus(
  profile: Pick<UserProfile, "last_streak_date" | "current_streak"> | null,
  date: DateString = today(),
): StreakCheckinStatus {
  const last = profile?.last_streak_date ?? null;
  if (last === date) return "checked-in";
  if (last && daysBetween(last, date) === 1) return "due";
  return "broken";
}

export function describeStreak(
  profile: UserProfile | null,
  date: DateString = today(),
): StreakView {
  const count = profile?.current_streak ?? 0;
  const status = streakStatus(profile, date);

  if (status === "checked-in") {
    return {
      count,
      status,
      checkedInToday: true,
      badge: t("streak.badgeIn"),
      hint: count === 1 ? t("streak.checkedToday") : t("streak.dayLogged", { count }),
    };
  }

  if (status === "due") {
    return {
      count,
      status,
      checkedInToday: false,
      badge: t("streak.badgeDue"),
      hint: t("streak.dueToday"),
    };
  }

  return {
    count,
    status,
    checkedInToday: false,
    badge: t("streak.badgeOpen"),
    hint: count > 0 ? t("streak.missed") : t("streak.start"),
  };
}
