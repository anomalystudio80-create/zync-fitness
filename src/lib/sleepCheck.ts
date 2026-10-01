import AsyncStorage from "@react-native-async-storage/async-storage";

import { today } from "@/lib/dates";
import { clearSleepChecks, fetchSleepCheck, saveSleepCheck } from "@/services/database";
import { SLEEP_NIGHTS, type DateString, type SleepNight } from "@/types/database";

export { SLEEP_NIGHTS, type SleepNight };

const KEY = (userId: string) => `zync.sleepCheck.v1.${userId}`;

type StoredSleep = {
  date: DateString;
  night: SleepNight;
};

function isNight(value: unknown): value is SleepNight {
  return value === "well" || value === "ok" || value === "rough";
}

async function readLocal(userId: string): Promise<SleepNight | null> {
  const raw = await AsyncStorage.getItem(KEY(userId));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredSleep>;
    if (parsed.date !== today() || !isNight(parsed.night)) return null;
    return parsed.night;
  } catch {
    return null;
  }
}

async function writeLocal(userId: string, night: SleepNight): Promise<void> {
  const payload: StoredSleep = { date: today(), night };
  await AsyncStorage.setItem(KEY(userId), JSON.stringify(payload));
}

/**
 * Morning check for the local day. A new day starts unanswered.
 * The device cache paints the sheet immediately. Supabase is the copy that
 * survives a reinstall; a missing table falls back to the cache.
 */
export async function readSleepCheck(userId: string): Promise<SleepNight | null> {
  const local = await readLocal(userId);
  try {
    const remote = await fetchSleepCheck(userId, today());
    if (remote) {
      if (remote !== local) await writeLocal(userId, remote);
      return remote;
    }
  } catch {
    return local;
  }
  return local;
}

export async function writeSleepCheck(
  userId: string,
  night: SleepNight,
): Promise<SleepNight> {
  await writeLocal(userId, night);
  try {
    await saveSleepCheck(userId, today(), night);
  } catch {
    // Local day still holds the tap until 0006 is applied.
  }
  return night;
}

export async function clearSleepCheck(userId: string): Promise<void> {
  await AsyncStorage.removeItem(KEY(userId));
  try {
    await clearSleepChecks(userId);
  } catch {
    // Local key is already gone.
  }
}
