import { MUSCLE_GROUPS, MUSCLE_META, type MuscleGroup } from "@/lib/muscles";
import { addDays } from "@/lib/calendar";
import type { ExperienceLevel } from "@/types/database";
import {
  muscleCredits,
  weightedCompletedUnits,
} from "@/lib/muscleIntelligence/credit";
import { resolveIdentity, type ResolvedIdentity } from "@/lib/muscleIntelligence/identity";
import {
  completedWorkoutIds,
  isPendingResolutionOpen,
  latestOverride,
  liveSets,
  type LiveSet,
} from "@/lib/muscleIntelligence/ledger";
import { inLocalWeek, weekBounds } from "@/lib/muscleIntelligence/weeks";
import type {
  LedgerEvent,
  MuscleVolumeRow,
  VolumeLandmarks,
  VolumeStatus,
} from "@/lib/muscleIntelligence/types";
import type { DateString } from "@/types/database";

const BASE_LANDMARKS: Record<MuscleGroup, VolumeLandmarks> = {
  chest: { mev: 8, mav_low: 12, mav_high: 20, mrv: 22 },
  back: { mev: 8, mav_low: 12, mav_high: 20, mrv: 22 },
  lats: { mev: 8, mav_low: 12, mav_high: 20, mrv: 22 },
  shoulders: { mev: 6, mav_low: 12, mav_high: 20, mrv: 24 },
  biceps: { mev: 6, mav_low: 10, mav_high: 18, mrv: 22 },
  triceps: { mev: 6, mav_low: 10, mav_high: 18, mrv: 22 },
  forearms: { mev: 2, mav_low: 6, mav_high: 12, mrv: 16 },
  core: { mev: 0, mav_low: 6, mav_high: 16, mrv: 20 },
  glutes: { mev: 4, mav_low: 8, mav_high: 16, mrv: 20 },
  quads: { mev: 6, mav_low: 10, mav_high: 18, mrv: 20 },
  hamstrings: { mev: 4, mav_low: 8, mav_high: 14, mrv: 18 },
  calves: { mev: 6, mav_low: 10, mav_high: 16, mrv: 20 },
};

export function landmarksFor(
  muscle: MuscleGroup,
  experience: ExperienceLevel | null = "intermediate",
): VolumeLandmarks {
  const base = BASE_LANDMARKS[muscle];
  if (experience === "beginner") {
    return {
      mev: base.mev,
      mav_low: base.mav_low,
      mav_high: round1(base.mav_high * 0.85),
      mrv: round1(base.mrv * 0.8),
    };
  }
  if (experience === "advanced") {
    return { ...base, mrv: round1(base.mrv * 1.1) };
  }
  return base;
}

export function volumeStatus(
  effectiveSets: number,
  landmarks: VolumeLandmarks,
): VolumeStatus {
  if (effectiveSets <= 0) return "none";
  if (effectiveSets < landmarks.mev) return "below_mev";
  if (effectiveSets <= landmarks.mav_high) return "productive";
  if (effectiveSets <= landmarks.mrv) return "high";
  return "over_mrv";
}

export type InstanceBundle = {
  instanceId: string;
  identity: ResolvedIdentity;
  sets: LiveSet[];
  localDate: DateString;
  workoutId: string;
};

export function instanceBundles(
  events: readonly LedgerEvent[],
  asOf?: Date | string,
): InstanceBundle[] {
  const completed = completedWorkoutIds(events, asOf);
  const sets = liveSets(events, asOf).filter((set) =>
    completed.has(set.payload.workout_id),
  );
  const grouped = new Map<string, LiveSet[]>();
  for (const set of sets) {
    const id = set.payload.exercise_instance_id;
    const list = grouped.get(id) ?? [];
    list.push(set);
    grouped.set(id, list);
  }
  const bundles: InstanceBundle[] = [];
  for (const [instanceId, instanceSets] of grouped) {
    const sample = instanceSets[0]!;
    const override = latestOverride(events, instanceId, asOf);
    const identity = resolveIdentity({
      name: sample.payload.exercise_name,
      weightKg: sample.payload.weight_kg,
      primaryMuscle: sample.payload.primary_muscle,
      override: override?.payload ?? null,
      pendingResolution: isPendingResolutionOpen(events, instanceId, asOf),
    });
    bundles.push({
      instanceId,
      identity,
      sets: instanceSets,
      localDate: sample.local_date,
      workoutId: sample.payload.workout_id,
    });
  }
  return bundles;
}

export function volumeInWindow(
  events: readonly LedgerEvent[],
  from: DateString,
  to: DateString,
  experience: ExperienceLevel | null,
  asOf?: Date | string,
): MuscleVolumeRow[] {
  const tally = new Map<
    MuscleGroup,
    { primary: number; secondary: number }
  >();
  for (const muscle of MUSCLE_GROUPS) {
    tally.set(muscle, { primary: 0, secondary: 0 });
  }

  for (const bundle of instanceBundles(events, asOf)) {
    if (bundle.localDate < from || bundle.localDate > to) continue;
    const units = weightedCompletedUnits(bundle.sets, bundle.identity);
    for (const credit of muscleCredits(units, bundle.identity)) {
      const row = tally.get(credit.muscle)!;
      if (credit.role === "primary") row.primary += credit.units;
      else row.secondary += credit.units;
    }
  }

  const rows: MuscleVolumeRow[] = MUSCLE_GROUPS.map((muscle) => {
    const entry = tally.get(muscle)!;
    const effective = round1(entry.primary + entry.secondary);
    const landmarks = landmarksFor(muscle, experience);
    return {
      muscle_group: muscle,
      effective_sets: effective,
      primary_sets: round1(entry.primary),
      secondary_sets: round1(entry.secondary),
      volume_status: volumeStatus(effective, landmarks),
      landmarks,
      lagging: false,
    };
  });

  return markLagging(rows);
}

/** Sunday–Saturday week of `onDate`, computed on read (DI-15). */
export function volumeForLocalWeek(
  events: readonly LedgerEvent[],
  onDate: DateString,
  experience: ExperienceLevel | null,
  asOf?: Date | string,
): MuscleVolumeRow[] {
  const week = weekBounds(onDate);
  return volumeInWindow(events, week.from, week.to, experience, asOf);
}

/** Rolling 7 local days ending on `onDate` (inclusive). */
export function volumeTrailing7d(
  events: readonly LedgerEvent[],
  onDate: DateString,
  experience: ExperienceLevel | null,
  asOf?: Date | string,
): MuscleVolumeRow[] {
  const from = addDays(onDate, -6);
  return volumeInWindow(events, from, onDate, experience, asOf);
}

export function inWeekVolume(
  localDate: DateString,
  onDate: DateString,
): boolean {
  return inLocalWeek(localDate, onDate);
}

/**
 * A muscle is lagging when it sits below MEV while at least one other muscle
 * in the same region is productive or higher.
 */
function markLagging(rows: MuscleVolumeRow[]): MuscleVolumeRow[] {
  const byRegion = new Map<string, MuscleVolumeRow[]>();
  for (const row of rows) {
    const region = MUSCLE_META[row.muscle_group].region;
    const list = byRegion.get(region) ?? [];
    list.push(row);
    byRegion.set(region, list);
  }
  const lagging = new Set<MuscleGroup>();
  for (const group of byRegion.values()) {
    const trained = group.filter((row) => row.volume_status !== "none");
    if (trained.length < 2) continue;
    const hasProductive = trained.some(
      (row) =>
        row.volume_status === "productive" ||
        row.volume_status === "high" ||
        row.volume_status === "over_mrv",
    );
    if (!hasProductive) continue;
    for (const row of trained) {
      if (row.volume_status === "below_mev") lagging.add(row.muscle_group);
    }
  }
  return rows.map((row) => ({ ...row, lagging: lagging.has(row.muscle_group) }));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
