import AsyncStorage from "@react-native-async-storage/async-storage";

import { parseRoutinesState } from "./crud";
import { emptyRoutinesState, type RoutinesState } from "./types";

export function routinesStorageKey(userId: string): string {
  return `zync.routines.v1.${userId}`;
}

export async function readRoutinesState(userId: string): Promise<RoutinesState> {
  try {
    const raw = await AsyncStorage.getItem(routinesStorageKey(userId));
    if (!raw) return emptyRoutinesState();
    return parseRoutinesState(JSON.parse(raw));
  } catch {
    return emptyRoutinesState();
  }
}

export async function writeRoutinesState(userId: string, state: RoutinesState): Promise<RoutinesState> {
  const next: RoutinesState = {
    version: 1,
    routines: state.routines,
    activeRoutineId: state.activeRoutineId,
  };
  await AsyncStorage.setItem(routinesStorageKey(userId), JSON.stringify(next));
  return next;
}

export async function updateRoutinesState(
  userId: string,
  map: (state: RoutinesState) => RoutinesState,
): Promise<RoutinesState> {
  const current = await readRoutinesState(userId);
  const next = map(current);
  return writeRoutinesState(userId, next);
}
