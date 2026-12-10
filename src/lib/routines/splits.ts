import { createId } from "@/lib/id";
import type { MuscleGroup } from "@/lib/muscles";
import type { Equipment } from "@/types/database";

import { pickLiftsForFocus } from "./exerciseLibrary";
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

export type DayBlueprint = { name: string; focus: string; muscles: MuscleGroup[] };

const BLUEPRINTS: Record<SplitKind, DayBlueprint[]> = {
  full_body: [
    { name: "Full Body A", focus: "Squat · push · pull", muscles: ["quads", "chest", "back", "core"] },
    { name: "Full Body B", focus: "Hinge · press · row", muscles: ["hamstrings", "shoulders", "lats", "glutes"] },
    { name: "Full Body C", focus: "Legs · upper · core", muscles: ["quads", "chest", "back", "core"] },
  ],
  upper_lower: [
    { name: "Upper A", focus: "Chest · back · arms", muscles: ["chest", "back", "shoulders", "biceps", "triceps"] },
    { name: "Lower A", focus: "Quads · hinge · calves", muscles: ["quads", "hamstrings", "glutes", "calves", "core"] },
    { name: "Upper B", focus: "Press · pull · delts", muscles: ["shoulders", "lats", "chest", "triceps", "biceps"] },
    { name: "Lower B", focus: "Posterior · quads", muscles: ["glutes", "hamstrings", "quads", "calves", "core"] },
  ],
  ppl_3: [
    { name: "Push", focus: "Chest · shoulders · triceps", muscles: ["chest", "shoulders", "triceps"] },
    { name: "Pull", focus: "Back · lats · biceps", muscles: ["back", "lats", "biceps"] },
    { name: "Legs", focus: "Quads · glutes · hams", muscles: ["quads", "glutes", "hamstrings", "calves", "core"] },
  ],
  ppl_6: [
    { name: "Push A", focus: "Chest focus", muscles: ["chest", "shoulders", "triceps"] },
    { name: "Pull A", focus: "Width focus", muscles: ["lats", "back", "biceps"] },
    { name: "Legs A", focus: "Quad focus", muscles: ["quads", "glutes", "calves", "core"] },
    { name: "Push B", focus: "Shoulders focus", muscles: ["shoulders", "chest", "triceps"] },
    { name: "Pull B", focus: "Thickness focus", muscles: ["back", "lats", "biceps", "forearms"] },
    { name: "Legs B", focus: "Hinge focus", muscles: ["hamstrings", "glutes", "quads", "calves"] },
  ],
  arnold: [
    { name: "Chest + Back", focus: "Horizontal push/pull", muscles: ["chest", "back", "lats"] },
    { name: "Shoulders + Arms", focus: "Delts · biceps · triceps", muscles: ["shoulders", "biceps", "triceps", "forearms"] },
    { name: "Legs", focus: "Quads · hams · calves", muscles: ["quads", "hamstrings", "glutes", "calves", "core"] },
  ],
  bro: [
    { name: "Chest", focus: "Chest day", muscles: ["chest", "triceps"] },
    { name: "Back", focus: "Back day", muscles: ["back", "lats", "biceps"] },
    { name: "Shoulders", focus: "Shoulders day", muscles: ["shoulders", "triceps"] },
    { name: "Legs", focus: "Legs day", muscles: ["quads", "hamstrings", "glutes", "calves"] },
    { name: "Arms + Core", focus: "Arms day", muscles: ["biceps", "triceps", "forearms", "core"] },
  ],
  phul: [
    { name: "Power Upper", focus: "Heavy press · row", muscles: ["chest", "back", "shoulders"] },
    { name: "Power Lower", focus: "Heavy squat · hinge", muscles: ["quads", "hamstrings", "glutes", "core"] },
    { name: "Hypertrophy Upper", focus: "Volume upper", muscles: ["chest", "lats", "shoulders", "biceps", "triceps"] },
    { name: "Hypertrophy Lower", focus: "Volume lower", muscles: ["quads", "glutes", "hamstrings", "calves", "core"] },
  ],
};

/** Day names + focus muscles for carousel previews (not the generated lifts). */
export function splitDayBlueprints(kind: SplitKind, trainingDays?: number): DayBlueprint[] {
  const all = BLUEPRINTS[kind];
  const count = trainingDays != null ? clampTrainingDays(kind, trainingDays) : all.length;
  return all.slice(0, count);
}

export function clampTrainingDays(kind: SplitKind, trainingDays: number): number {
  const option = SPLIT_OPTIONS.find((row) => row.kind === kind);
  if (!option) return Math.max(1, Math.round(trainingDays));
  const choices = option.dayChoices;
  if (choices.includes(trainingDays)) return trainingDays;
  // Nearest allowed choice.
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

function toExercise(lift: { name: string; target_muscles: MuscleGroup[]; defaultSets: number; defaultReps: string }): RoutineExercise {
  return {
    id: createId(),
    name: lift.name,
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
      name: bp.name,
      focus: bp.focus,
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
  switch (kind) {
    case "full_body":
      return "Full Body";
    case "upper_lower":
      return "Upper / Lower";
    case "ppl_3":
      return "Push / Pull / Legs";
    case "ppl_6":
      return "PPL × 2";
    case "arnold":
      return "Arnold";
    case "bro":
      return "Bro Split";
    case "phul":
      return "PHUL";
    default:
      return "Mi rutina";
  }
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
