import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  markMomentShown,
  markMomentSkipped,
  momentStorageKey,
  parseMomentState,
  type MomentState,
  type RecordedMoment,
} from "@/lib/paywallMoments";

export async function loadMomentState(userId: string): Promise<MomentState> {
  try {
    return parseMomentState(await AsyncStorage.getItem(momentStorageKey(userId)));
  } catch {
    return parseMomentState(null);
  }
}

/** Persists the flag before the paywall opens, so a crash or reload can't show it twice. */
export async function recordMomentShown(
  userId: string,
  moment: RecordedMoment,
  now = new Date(),
): Promise<MomentState> {
  const next = markMomentShown(await loadMomentState(userId), moment, now);
  await AsyncStorage.setItem(momentStorageKey(userId), JSON.stringify(next)).catch(() => undefined);
  return next;
}

/** First workout inside the cooldown: consume the moment without showing it. */
export async function recordMomentSkipped(
  userId: string,
  moment: "first-workout" | "week-one",
  now = new Date(),
): Promise<MomentState> {
  const next = markMomentSkipped(await loadMomentState(userId), moment, now);
  await AsyncStorage.setItem(momentStorageKey(userId), JSON.stringify(next)).catch(() => undefined);
  return next;
}
