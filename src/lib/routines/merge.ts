import type { CustomRoutine, RoutinesState } from "./types";

/** Pure merge: keep the newer routine by updatedAt; active id from newer prefs clock. */
export function mergeRoutinesNewestWins(
  local: RoutinesState,
  remote: RoutinesState,
  clocks?: { localPrefsAt?: string | null; remotePrefsAt?: string | null },
): RoutinesState {
  const map = new Map<string, CustomRoutine>();
  for (const routine of local.routines) map.set(routine.id, routine);
  for (const routine of remote.routines) {
    const existing = map.get(routine.id);
    if (!existing || Date.parse(routine.updatedAt) >= Date.parse(existing.updatedAt)) {
      map.set(routine.id, routine);
    }
  }
  const routines = [...map.values()].sort(
    (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
  );

  const localAt = clocks?.localPrefsAt ? Date.parse(clocks.localPrefsAt) : 0;
  const remoteAt = clocks?.remotePrefsAt ? Date.parse(clocks.remotePrefsAt) : 0;
  const activeRoutineId =
    remoteAt > localAt
      ? remote.activeRoutineId
      : local.activeRoutineId ?? remote.activeRoutineId;

  const active =
    activeRoutineId && routines.some((routine) => routine.id === activeRoutineId)
      ? activeRoutineId
      : null;

  return { version: 1, routines, activeRoutineId: active };
}
