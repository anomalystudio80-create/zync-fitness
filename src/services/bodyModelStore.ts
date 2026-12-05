import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

import { parseBodyModel, type BodyModelChoice } from "@/lib/bodyMap";

/**
 * Which body the recovery map draws. Device-scoped display choice: it never
 * writes to the profile, and until the athlete picks one the map follows the
 * profile's biological sex.
 */
export const BODY_MODEL_KEY = "zync.bodyMap.model.v1";

let choice: BodyModelChoice | null = null;
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function ensureLoaded() {
  if (loaded) return;
  loaded = true;
  void AsyncStorage.getItem(BODY_MODEL_KEY)
    .then((raw) => {
      const stored = parseBodyModel(raw);
      if (!stored || choice) return;
      choice = stored;
      emit();
    })
    .catch(() => undefined);
}

/** The saved choice, or null while nothing has been picked on this device. */
export function useBodyModelChoice(): BodyModelChoice | null {
  ensureLoaded();
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => choice,
    () => choice,
  );
}

export async function saveBodyModelChoice(next: BodyModelChoice): Promise<void> {
  choice = next;
  loaded = true;
  emit();
  await AsyncStorage.setItem(BODY_MODEL_KEY, next).catch(() => undefined);
}
