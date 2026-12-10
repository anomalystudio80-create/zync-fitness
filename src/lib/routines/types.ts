import type { MuscleGroup } from "@/lib/muscles";

/** Premium split templates. Free users never get these as their active plan. */
export const SPLIT_KINDS = [
  "full_body",
  "upper_lower",
  "ppl_3",
  "ppl_6",
  "arnold",
  "bro",
  "phul",
] as const;

export type SplitKind = (typeof SPLIT_KINDS)[number];

export type RoutineExercise = {
  id: string;
  name: string;
  sets: number;
  /** Single number ("8") or range ("8-12"). */
  reps: string;
  restSeconds: number;
  rpe: number | null;
  weightKg: number | null;
  target_muscles: MuscleGroup[];
};

export type RoutineDay = {
  id: string;
  /** 1-based index within the routine. */
  day: number;
  name: string;
  focus: string;
  exercises: RoutineExercise[];
};

export type CustomRoutine = {
  id: string;
  name: string;
  splitKind: SplitKind | "custom";
  days: RoutineDay[];
  source: "template" | "custom";
  createdAt: string;
  updatedAt: string;
};

/** Sync-ready local blob (v1). Ready to mirror into a future `custom_routines` table. */
export type RoutinesState = {
  version: 1;
  routines: CustomRoutine[];
  /** Active Premium routine. Null → Today uses the AI protocol. */
  activeRoutineId: string | null;
};

export type SplitOption = {
  kind: SplitKind;
  /** Default training days per week for this template. */
  defaultDays: number;
  /** Allowed day counts the user can pick when generating. */
  dayChoices: number[];
};

export const SPLIT_OPTIONS: readonly SplitOption[] = [
  { kind: "full_body", defaultDays: 3, dayChoices: [2, 3] },
  { kind: "upper_lower", defaultDays: 4, dayChoices: [4] },
  { kind: "ppl_3", defaultDays: 3, dayChoices: [3] },
  { kind: "ppl_6", defaultDays: 6, dayChoices: [6] },
  { kind: "arnold", defaultDays: 3, dayChoices: [3] },
  { kind: "bro", defaultDays: 5, dayChoices: [5] },
  { kind: "phul", defaultDays: 4, dayChoices: [4] },
] as const;

export function emptyRoutinesState(): RoutinesState {
  return { version: 1, routines: [], activeRoutineId: null };
}

export function isSplitKind(value: unknown): value is SplitKind {
  return typeof value === "string" && (SPLIT_KINDS as readonly string[]).includes(value);
}
