import { visibleMuscles } from "@/components/avatar/minimal/assets";
import { t } from "@/i18n";
import { createId } from "@/lib/id";
import type { MuscleGroup } from "@/lib/muscles";
import type { Equipment } from "@/types/database";

import { libraryLiftName, pickLiftsForFocus, type LibraryLift } from "./exerciseLibrary";
import {
  SPLIT_OPTIONS,
  type CustomRoutine,
  type RoutineDay,
  type RoutineExercise,
  type SplitKind,
} from "./types";

export type GenerateSplitInput = {
  kind: SplitKind;
  /** How many training days this week (clamped to the split's choices). */
  trainingDays: number;
  sessionMinutes: number;
  equipment?: Equipment[];
  name?: string;
  now?: Date;
};

export type DayBlueprint = {
  /** Stable id for i18n: routines.splitDays.<kind>.<id> */
  id: string;
  muscles: MuscleGroup[];
};

const BLUEPRINTS: Record<SplitKind, DayBlueprint[]> = {
  full_body: [
    { id: "a", muscles: ["quads", "chest", "back", "core"] },
    { id: "b", muscles: ["hamstrings", "shoulders", "lats", "glutes"] },
    { id: "c", muscles: ["quads", "chest", "back", "core"] },
  ],
  upper_lower: [
    { id: "upper_a", muscles: ["chest", "back", "shoulders", "biceps", "triceps"] },
    { id: "lower_a", muscles: ["quads", "hamstrings", "glutes", "calves", "core"] },
    { id: "upper_b", muscles: ["shoulders", "lats", "chest", "triceps", "biceps"] },
    { id: "lower_b", muscles: ["glutes", "hamstrings", "quads", "calves", "core"] },
  ],
  ppl_3: [
    { id: "push", muscles: ["chest", "shoulders", "triceps"] },
    { id: "pull", muscles: ["back", "lats", "biceps"] },
    { id: "legs", muscles: ["quads", "glutes", "hamstrings", "calves", "core"] },
  ],
  ppl_6: [
    { id: "push_a", muscles: ["chest", "shoulders", "triceps"] },
    { id: "pull_a", muscles: ["lats", "back", "biceps"] },
    { id: "legs_a", muscles: ["quads", "glutes", "calves", "core"] },
    { id: "push_b", muscles: ["shoulders", "chest", "triceps"] },
    { id: "pull_b", muscles: ["back", "lats", "biceps", "forearms"] },
    { id: "legs_b", muscles: ["hamstrings", "glutes", "quads", "calves"] },
  ],
  arnold: [
    { id: "chest_back", muscles: ["chest", "back", "lats"] },
    { id: "shoulders_arms", muscles: ["shoulders", "biceps", "triceps", "forearms"] },
    { id: "legs", muscles: ["quads", "hamstrings", "glutes", "calves", "core"] },
  ],
  bro: [
    { id: "chest", muscles: ["chest", "triceps"] },
    { id: "back", muscles: ["back", "lats", "biceps"] },
    { id: "shoulders", muscles: ["shoulders", "triceps"] },
    { id: "legs", muscles: ["quads", "hamstrings", "glutes", "calves"] },
    { id: "arms_core", muscles: ["biceps", "triceps", "forearms", "core"] },
  ],
  phul: [
    { id: "power_upper", muscles: ["chest", "back", "shoulders"] },
    { id: "power_lower", muscles: ["quads", "hamstrings", "glutes", "core"] },
    { id: "hyper_upper", muscles: ["chest", "lats", "shoulders", "biceps", "triceps"] },
    { id: "hyper_lower", muscles: ["quads", "glutes", "hamstrings", "calves", "core"] },
  ],
};

/** Localized muscle-focus line for a day (Pecho · Espalda alta · …). */
export function splitDayFocus(muscles: readonly MuscleGroup[]): string {
  return muscles.map((muscle) => t(`labels.muscle.${muscle}`)).join(" · ");
}

/** Day blueprints for carousel previews (muscles drive the glow). */
export function splitDayBlueprints(kind: SplitKind, trainingDays?: number): DayBlueprint[] {
  const all = BLUEPRINTS[kind];
  const count = trainingDays != null ? clampTrainingDays(kind, trainingDays) : all.length;
  return all.slice(0, count);
}

/** Localized day title for a blueprint slot. */
export function splitDayLabel(kind: SplitKind, dayId: string): string {
  return t(`routines.splitDays.${kind}.${dayId}`);
}

export function clampTrainingDays(kind: SplitKind, trainingDays: number): number {
  const option = SPLIT_OPTIONS.find((row) => row.kind === kind);
  if (!option) return Math.max(1, Math.round(trainingDays));
  const choices = option.dayChoices;
  if (choices.includes(trainingDays)) return trainingDays;
  return choices.reduce((best, n) =>
    Math.abs(n - trainingDays) < Math.abs(best - trainingDays) ? n : best,
  );
}

export function exerciseCountForMinutes(sessionMinutes: number): number {
  if (sessionMinutes <= 30) return 3;
  if (sessionMinutes <= 45) return 4;
  if (sessionMinutes >= 75) return 6;
  return 5;
}

function toExercise(lift: LibraryLift): RoutineExercise {
  return {
    id: createId(),
    name: libraryLiftName(lift),
    sets: lift.defaultSets,
    reps: lift.defaultReps,
    restSeconds: 90,
    rpe: null,
    weightKg: null,
    target_muscles: [...lift.target_muscles],
  };
}

/**
 * Build a Premium routine from a split template.
 * Day blueprints are truncated/clamped to the athlete's training-day count.
 */
export function generateRoutineFromSplit(input: GenerateSplitInput): CustomRoutine {
  const daysCount = clampTrainingDays(input.kind, input.trainingDays);
  const liftsPerDay = exerciseCountForMinutes(input.sessionMinutes);
  const blueprints = BLUEPRINTS[input.kind].slice(0, daysCount);
  const now = (input.now ?? new Date()).toISOString();

  const days: RoutineDay[] = blueprints.map((bp, index) => {
    const lifts = pickLiftsForFocus(bp.muscles, input.equipment, liftsPerDay);
    return {
      id: createId(),
      day: index + 1,
      name: splitDayLabel(input.kind, bp.id),
      focus: splitDayFocus(bp.muscles),
      exercises: lifts.map(toExercise),
    };
  });

  return {
    id: createId(),
    name: input.name?.trim() || defaultRoutineName(input.kind),
    splitKind: input.kind,
    days,
    source: "template",
    createdAt: now,
    updatedAt: now,
  };
}

export function defaultRoutineName(kind: SplitKind | "custom"): string {
  if (kind === "custom") return t("routines.blankName");
  return t(`routines.splits.${kind}`);
}

/** Muscles painted on the body map for a routine day. */
export function routineDayMuscleGroups(day: RoutineDay): MuscleGroup[] {
  const seen = new Set<MuscleGroup>();
  const out: MuscleGroup[] = [];
  for (const exercise of day.exercises) {
    for (const muscle of exercise.target_muscles) {
      if (seen.has(muscle)) continue;
      seen.add(muscle);
      out.push(muscle);
    }
  }
  return out;
}

/** Prefer the facing that can paint the most of today's focus muscles. */
export function preferredFacingForMuscles(muscles: readonly MuscleGroup[]): "front" | "back" {
  const front = new Set(visibleMuscles("male_front"));
  const back = new Set(visibleMuscles("male_back"));
  let frontHits = 0;
  let backHits = 0;
  for (const muscle of muscles) {
    if (front.has(muscle)) frontHits += 1;
    if (back.has(muscle)) backHits += 1;
  }
  if (backHits === frontHits) {
    const posterior = new Set<MuscleGroup>(["back", "lats", "glutes", "hamstrings", "calves"]);
    const post = muscles.filter((m) => posterior.has(m)).length;
    return post > muscles.length / 2 ? "back" : "front";
  }
  return backHits > frontHits ? "back" : "front";
}
