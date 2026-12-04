import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

import { DEFAULT_COACH_STYLE, parseCoachStyle, type CoachStyle } from "@/lib/coachStyle";
import { freeScanKey, parseFreeScansUsed } from "@/lib/fuel/freeScan";

/* Coach style: device-scoped, shared by the Coach header and chat bubbles. */
const COACH_STYLE_KEY = "zync.coachStyle.v1";
let coachStyle: CoachStyle = { ...DEFAULT_COACH_STYLE };
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function ensureLoaded() {
  if (loaded) return;
  loaded = true;
  void AsyncStorage.getItem(COACH_STYLE_KEY)
    .then((raw) => {
      if (!raw) return;
      coachStyle = parseCoachStyle(raw);
      emit();
    })
    .catch(() => undefined);
}

export function useCoachStyle(): CoachStyle {
  ensureLoaded();
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => coachStyle,
    () => coachStyle,
  );
}

export async function saveCoachStyle(next: CoachStyle): Promise<void> {
  coachStyle = { ...next };
  loaded = true;
  emit();
  await AsyncStorage.setItem(COACH_STYLE_KEY, JSON.stringify(coachStyle)).catch(() => undefined);
}

/* Free meal-photo scan counter, per user. */
export async function loadFreeScansUsed(userId: string | null): Promise<number> {
  if (!userId) return 0;
  try {
    return parseFreeScansUsed(await AsyncStorage.getItem(freeScanKey(userId)));
  } catch {
    return 0;
  }
}

export async function recordFreeScanUsed(userId: string | null): Promise<number> {
  if (!userId) return 0;
  const next = (await loadFreeScansUsed(userId)) + 1;
  await AsyncStorage.setItem(freeScanKey(userId), String(next)).catch(() => undefined);
  return next;
}
