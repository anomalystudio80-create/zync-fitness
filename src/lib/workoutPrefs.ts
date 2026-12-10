import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Device-local workout preferences. No Supabase / migration — remembered on
 * this phone for every future session.
 */
const KEY = (userId: string) => `zync.workoutPrefs.v1.${userId}`;

export type WorkoutPrefs = {
  /** When true, Serie hecha opens the rest timer. Default on. */
  restTimerEnabled: boolean;
};

const FALLBACK: WorkoutPrefs = {
  restTimerEnabled: true,
};

export async function readWorkoutPrefs(userId: string): Promise<WorkoutPrefs> {
  try {
    const raw = await AsyncStorage.getItem(KEY(userId));
    if (!raw) return { ...FALLBACK };
    const parsed = JSON.parse(raw) as Partial<WorkoutPrefs>;
    return {
      restTimerEnabled:
        typeof parsed.restTimerEnabled === "boolean" ? parsed.restTimerEnabled : true,
    };
  } catch {
    return { ...FALLBACK };
  }
}

export async function writeWorkoutPrefs(
  userId: string,
  patch: Partial<WorkoutPrefs>,
): Promise<WorkoutPrefs> {
  const current = await readWorkoutPrefs(userId);
  const next: WorkoutPrefs = {
    restTimerEnabled:
      patch.restTimerEnabled !== undefined ? patch.restTimerEnabled : current.restTimerEnabled,
  };
  await AsyncStorage.setItem(KEY(userId), JSON.stringify(next));
  return next;
}

/**
 * After logging a set with more sets remaining: show rest UI only when the
 * preference is on. Pure helper for tests + call sites.
 */
export function shouldEnterRestAfterSet(restTimerEnabled: boolean): boolean {
  return restTimerEnabled;
}
