import AsyncStorage from "@react-native-async-storage/async-storage";

import { today } from "@/lib/dates";
import { normalizeMuscleGroups, type MuscleGroup } from "@/lib/muscles";
import type { DateString } from "@/types/database";

const KEY = (userId: string) => `zync.todayTargets.v1.${userId}`;

type StoredTargets = {
  date: DateString;
  muscles: MuscleGroup[];
};

/** Pins for the local calendar day only — a new day starts empty. */
export async function readTodayTargets(userId: string): Promise<MuscleGroup[]> {
  const raw = await AsyncStorage.getItem(KEY(userId));
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw) as Partial<StoredTargets>;
    if (parsed.date !== today() || !Array.isArray(parsed.muscles)) return [];
    return normalizeMuscleGroups(parsed.muscles.map((muscle) => String(muscle)));
  } catch {
    return [];
  }
}

export async function writeTodayTargets(
  userId: string,
  muscles: MuscleGroup[],
): Promise<MuscleGroup[]> {
  const next = normalizeMuscleGroups(muscles);
  const payload: StoredTargets = { date: today(), muscles: next };
  await AsyncStorage.setItem(KEY(userId), JSON.stringify(payload));
  return next;
}
