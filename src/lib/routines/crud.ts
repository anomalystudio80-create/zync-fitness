import { t } from "@/i18n";
import { createId } from "@/lib/id";
import { normalizeMuscleGroups, type MuscleGroup } from "@/lib/muscles";

import type { CustomRoutine, RoutineDay, RoutineExercise, RoutinesState } from "./types";
import { emptyRoutinesState } from "./types";

function touch(routine: CustomRoutine, now: Date): CustomRoutine {
  return { ...routine, updatedAt: now.toISOString() };
}

export function addRoutine(state: RoutinesState, routine: CustomRoutine, activate = false): RoutinesState {
  return {
    ...state,
    routines: [...state.routines, routine],
    activeRoutineId: activate ? routine.id : state.activeRoutineId,
  };
}

/**
 * Activate a freshly generated split template: drop prior auto-generated
 * (`source: "template"`) routines so stale split days don't linger, keep every
 * user-created custom routine, and set the new one active.
 * Non-activating generates still append via `addRoutine`.
 */
export function replaceActiveTemplateRoutine(
  state: RoutinesState,
  routine: CustomRoutine,
): RoutinesState {
  if (routine.source !== "template") {
    return addRoutine(state, routine, true);
  }
  const kept = state.routines.filter((row) => row.source !== "template");
  return {
    ...state,
    routines: [...kept, routine],
    activeRoutineId: routine.id,
  };
}

/**
 * Replace one routine in place (editor Save). Always bumps `updatedAt` so
 * Today can resync the pending workout even when the athlete taps Save
 * without further edits.
 */
export function replaceRoutine(state: RoutinesState, routine: CustomRoutine, now = new Date()): RoutinesState {
  return patchRoutine(state, routine.id, () => touch(structuredClone(routine), now));
}

/** Stable snapshot of editor-visible fields — ignores timestamps. */
export function routineDraftFingerprint(routine: CustomRoutine): string {
  return JSON.stringify({
    name: routine.name.trim(),
    days: routine.days.map((day) => ({
      id: day.id,
      name: day.name,
      focus: day.focus,
      exercises: day.exercises.map((exercise) => ({
        id: exercise.id,
        name: exercise.name,
        sets: exercise.sets,
        reps: exercise.reps,
        restSeconds: exercise.restSeconds,
        rpe: exercise.rpe,
        weightKg: exercise.weightKg,
        target_muscles: exercise.target_muscles,
        primaryMuscle: exercise.primaryMuscle ?? null,
      })),
    })),
  });
}

export function renameRoutine(state: RoutinesState, routineId: string, name: string, now = new Date()): RoutinesState {
  const trimmed = name.trim();
  if (!trimmed) return state;
  return {
    ...state,
    routines: state.routines.map((routine) =>
      routine.id === routineId ? touch({ ...routine, name: trimmed }, now) : routine,
    ),
  };
}

export function duplicateRoutine(state: RoutinesState, routineId: string, now = new Date()): RoutinesState {
  const source = state.routines.find((routine) => routine.id === routineId);
  if (!source) return state;
  const stamp = now.toISOString();
  const copy: CustomRoutine = {
    ...structuredClone(source),
    id: createId(),
    name: `${source.name} (copia)`,
    source: "custom",
    createdAt: stamp,
    updatedAt: stamp,
    days: source.days.map((day) => ({
      ...structuredClone(day),
      id: createId(),
      exercises: day.exercises.map((exercise) => ({ ...structuredClone(exercise), id: createId() })),
    })),
  };
  return addRoutine(state, copy, false);
}

/**
 * Delete a routine. If it was active, clear activeRoutineId so Today falls
 * back to the AI protocol.
 */
export function deleteRoutine(state: RoutinesState, routineId: string): RoutinesState {
  const routines = state.routines.filter((routine) => routine.id !== routineId);
  return {
    ...state,
    routines,
    activeRoutineId: state.activeRoutineId === routineId ? null : state.activeRoutineId,
  };
}

export function setActiveRoutine(state: RoutinesState, routineId: string | null): RoutinesState {
  if (routineId && !state.routines.some((routine) => routine.id === routineId)) return state;
  return { ...state, activeRoutineId: routineId };
}

export function getActiveRoutine(state: RoutinesState): CustomRoutine | null {
  if (!state.activeRoutineId) return null;
  return state.routines.find((routine) => routine.id === state.activeRoutineId) ?? null;
}

/** Localized default tab name — "Día 4" / "Day 4". Never a hardcoded "Nuevo día". */
export function defaultDayName(dayNumber: number): string {
  return t("routines.dayName", { n: Math.max(1, Math.round(dayNumber)) });
}

export function addDay(state: RoutinesState, routineId: string, name?: string, now = new Date()): RoutinesState {
  return patchRoutine(state, routineId, (routine) => {
    const dayNumber = routine.days.length + 1;
    const trimmed = name?.trim();
    const day: RoutineDay = {
      id: createId(),
      day: dayNumber,
      name: trimmed || defaultDayName(dayNumber),
      focus: "",
      exercises: [],
    };
    return touch({ ...routine, days: [...routine.days, day] }, now);
  });
}

export function renameDay(
  state: RoutinesState,
  routineId: string,
  dayId: string,
  name: string,
  now = new Date(),
): RoutinesState {
  const trimmed = name.trim();
  if (!trimmed) return state;
  return patchDay(state, routineId, dayId, (day) => ({ ...day, name: trimmed }), now);
}

export function removeDay(state: RoutinesState, routineId: string, dayId: string, now = new Date()): RoutinesState {
  return patchRoutine(state, routineId, (routine) => {
    if (routine.days.length <= 1) return routine;
    const days = routine.days
      .filter((day) => day.id !== dayId)
      .map((day, index) => ({ ...day, day: index + 1 }));
    return touch({ ...routine, days }, now);
  });
}

export function reorderDays(state: RoutinesState, routineId: string, fromIndex: number, toIndex: number, now = new Date()): RoutinesState {
  return patchRoutine(state, routineId, (routine) => {
    if (fromIndex === toIndex) return routine;
    if (fromIndex < 0 || toIndex < 0 || fromIndex >= routine.days.length || toIndex >= routine.days.length) {
      return routine;
    }
    const days = [...routine.days];
    const [moved] = days.splice(fromIndex, 1);
    days.splice(toIndex, 0, moved!);
    return touch({ ...routine, days: days.map((day, index) => ({ ...day, day: index + 1 })) }, now);
  });
}

export function addExercise(
  state: RoutinesState,
  routineId: string,
  dayId: string,
  exercise: Omit<RoutineExercise, "id"> & { id?: string },
  now = new Date(),
): RoutinesState {
  return patchDay(state, routineId, dayId, (day) => ({
    ...day,
    exercises: [
      ...day.exercises,
      {
        ...exercise,
        id: exercise.id ?? createId(),
        target_muscles: normalizeMuscleGroups(exercise.target_muscles),
        ...(exercise.primaryMuscle ? { primaryMuscle: exercise.primaryMuscle } : {}),
      },
    ],
  }), now);
}

export function updateExercise(
  state: RoutinesState,
  routineId: string,
  dayId: string,
  exerciseId: string,
  patch: Partial<Omit<RoutineExercise, "id">>,
  now = new Date(),
): RoutinesState {
  return patchDay(state, routineId, dayId, (day) => ({
    ...day,
    exercises: day.exercises.map((exercise) => {
      if (exercise.id !== exerciseId) return exercise;
      const next = { ...exercise, ...patch };
      if (patch.target_muscles) next.target_muscles = normalizeMuscleGroups(patch.target_muscles);
      return next;
    }),
  }), now);
}

export function removeExercise(
  state: RoutinesState,
  routineId: string,
  dayId: string,
  exerciseId: string,
  now = new Date(),
): RoutinesState {
  return patchDay(state, routineId, dayId, (day) => ({
    ...day,
    exercises: day.exercises.filter((exercise) => exercise.id !== exerciseId),
  }), now);
}

export function reorderExercises(
  state: RoutinesState,
  routineId: string,
  dayId: string,
  fromIndex: number,
  toIndex: number,
  now = new Date(),
): RoutinesState {
  return patchDay(state, routineId, dayId, (day) => {
    if (fromIndex === toIndex) return day;
    if (fromIndex < 0 || toIndex < 0 || fromIndex >= day.exercises.length || toIndex >= day.exercises.length) {
      return day;
    }
    const exercises = [...day.exercises];
    const [moved] = exercises.splice(fromIndex, 1);
    exercises.splice(toIndex, 0, moved!);
    return { ...day, exercises };
  }, now);
}

export function swapExercise(
  state: RoutinesState,
  routineId: string,
  dayId: string,
  exerciseId: string,
  next: { name: string; target_muscles: MuscleGroup[]; sets?: number; reps?: string },
  now = new Date(),
): RoutinesState {
  return updateExercise(
    state,
    routineId,
    dayId,
    exerciseId,
    {
      name: next.name,
      target_muscles: next.target_muscles,
      sets: next.sets,
      reps: next.reps,
    },
    now,
  );
}

function patchRoutine(
  state: RoutinesState,
  routineId: string,
  map: (routine: CustomRoutine) => CustomRoutine,
): RoutinesState {
  let changed = false;
  const routines = state.routines.map((routine) => {
    if (routine.id !== routineId) return routine;
    changed = true;
    return map(routine);
  });
  return changed ? { ...state, routines } : state;
}

function patchDay(
  state: RoutinesState,
  routineId: string,
  dayId: string,
  map: (day: RoutineDay) => RoutineDay,
  now: Date,
): RoutinesState {
  return patchRoutine(state, routineId, (routine) => {
    const days = routine.days.map((day) => (day.id === dayId ? map(day) : day));
    return touch({ ...routine, days }, now);
  });
}

/** Downgrade: keep routines but clear active so Today uses AI plan. */
export function onPremiumDowngrade(state: RoutinesState): RoutinesState {
  return { ...state, activeRoutineId: null };
}

export function parseRoutinesState(raw: unknown): RoutinesState {
  if (!raw || typeof raw !== "object") return emptyRoutinesState();
  const record = raw as Partial<RoutinesState>;
  if (record.version !== 1 || !Array.isArray(record.routines)) return emptyRoutinesState();
  const routines = record.routines.filter(isRoutineShape);
  const active =
    typeof record.activeRoutineId === "string" && routines.some((routine) => routine.id === record.activeRoutineId)
      ? record.activeRoutineId
      : null;
  return { version: 1, routines, activeRoutineId: active };
}

function isRoutineShape(value: unknown): value is CustomRoutine {
  if (!value || typeof value !== "object") return false;
  const routine = value as CustomRoutine;
  return (
    typeof routine.id === "string" &&
    typeof routine.name === "string" &&
    Array.isArray(routine.days) &&
    (routine.source === "template" || routine.source === "custom")
  );
}
