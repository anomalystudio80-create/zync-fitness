import { daysBetween, today } from "@/lib/dates";
import type { DateString, UserProfile } from "@/types/database";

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
      badge: "In",
      hint: count === 1 ? "Checked in today" : `Day ${count} · logged today`,
    };
  }

  if (status === "due") {
    return {
      count,
      status,
      checkedInToday: false,
      badge: "Due",
      hint: "Due today · rest still counts",
    };
  }

  return {
    count,
    status,
    checkedInToday: false,
    badge: "Open",
    hint: count > 0 ? "Missed a day · check in to restart" : "Check in to start a streak",
  };
}
