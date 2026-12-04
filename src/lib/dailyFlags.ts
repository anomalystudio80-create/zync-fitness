import AsyncStorage from "@react-native-async-storage/async-storage";

import type { DateString } from "@/types/database";

/** Per-user "already shown on this local day" flags (celebration, macros reward). */
export type DailyFlag = "today-celebration" | "macros-complete";

export function dailyFlagKey(userId: string, flag: DailyFlag): string {
  return `zync.daily.${flag}.${userId}`;
}

export async function readDailyFlag(userId: string, flag: DailyFlag): Promise<DateString | null> {
  try {
    return await AsyncStorage.getItem(dailyFlagKey(userId, flag));
  } catch {
    return null;
  }
}

export async function markDailyFlag(userId: string, flag: DailyFlag, date: DateString): Promise<void> {
  await AsyncStorage.setItem(dailyFlagKey(userId, flag), date).catch(() => undefined);
}
