import { addDays } from "@/lib/calendar";
import { RULE_SET_VERSION } from "@/lib/muscleIntelligence/versions";
import type { EngineRecommendation, LedgerEvent } from "@/lib/muscleIntelligence/types";
import { completedWorkoutIds, orderedEvents } from "@/lib/muscleIntelligence/ledger";
import type { MuscleVolumeRow } from "@/lib/muscleIntelligence/types";
import type { DateString } from "@/types/database";
import type { Exposure } from "@/lib/muscleIntelligence/progression";
import { nextTarget } from "@/lib/muscleIntelligence/progression";

function rec(
  kind: EngineRecommendation["kind"],
  ruleIds: string[],
  summary_es: string,
  metric: string,
  delta: string | null,
): EngineRecommendation {
  return {
    recommendation_id: `rec:${ruleIds.join("+")}:${metric}`,
    kind,
    rule_ids: ruleIds,
    summary_es,
    requires_confirmation: true,
    state: "presented",
    explain: {
      rule_set_version: RULE_SET_VERSION,
      source_workout_ids: [],
      trigger_metric: metric,
      recommended_delta: delta,
      rationale_code: ruleIds[0] ?? "M-FLAG",
    },
  };
}

/**
 * Deload / overreach / stall flags. Every output is a suggestion that
 * requires confirmation — Coach never writes the ledger.
 */
export function engineFlags(input: {
  onDate: DateString;
  events: readonly LedgerEvent[];
  volume: readonly MuscleVolumeRow[];
  cookedOrLoaded: number;
  exposures: readonly Exposure[];
  lastWorkoutDate: DateString | null;
}): EngineRecommendation[] {
  const out: EngineRecommendation[] = [];
  const from14 = addDays(input.onDate, -13);
  const completed = completedWorkoutIds(input.events);
  const ordered = orderedEvents(input.events);

  let completed14 = 0;
  for (const event of ordered) {
    if (event.event_type !== "workout_completed") continue;
    if (!completed.has(event.payload.workout_id)) continue;
    if (event.payload.type !== "Workout") continue;
    if (event.local_date >= from14 && event.local_date <= input.onDate) {
      completed14 += 1;
    }
  }

  if (input.lastWorkoutDate) {
    const gap = daysBetweenSafe(input.lastWorkoutDate, input.onDate);
    if (gap >= 10) {
      out.push(
        rec(
          "deload",
          ["M-MISS-03"],
          "Llevas 10 días o más sin un entreno completado. Te sugiero una semana de retorno: cargas −10% y una serie menos por ejercicio.",
          `gap_days:${gap}`,
          "load-10% sets-1",
        ),
      );
    }
  }

  const overMrv = input.volume.filter((row) => row.volume_status === "over_mrv");
  if (overMrv.length > 0 && input.cookedOrLoaded > 0) {
    const names = overMrv.map((row) => row.muscle_group).join(", ");
    out.push(
      rec(
        "deload",
        ["M-DELOAD-01"],
        `Estos grupos van por encima de MRV (${names}). Te sugiero bajar 30–40% de series en ellos esta semana.`,
        `over_mrv:${names}`,
        "sets-35%",
      ),
    );
  }

  if (input.cookedOrLoaded >= 3) {
    out.push(
      rec(
        "deload",
        ["M-DELOAD-02"],
        "Tienes 3 o más grupos cargados o fatigosos. Te sugiero una semana de descarga: cargas −10% y series −40%.",
        `cooked_or_loaded:${input.cookedOrLoaded}`,
        "load-10% sets-40%",
      ),
    );
  }

  const stalledMuscles = new Map<string, number>();
  for (const exposure of input.exposures) {
    const target = nextTarget({ current: exposure });
    if (target.explain.rationale_code === "M-STALL-01") {
      const muscle = exposure.identity.primary ?? "unknown";
      stalledMuscles.set(muscle, (stalledMuscles.get(muscle) ?? 0) + 1);
    }
  }
  for (const [muscle, count] of stalledMuscles) {
    if (count >= 2) {
      out.push(
        rec(
          "deload",
          ["M-DELOAD-01", "M-STALL-01"],
          `Llevas 2 sesiones estancado en ${muscle}. ¿Quieres que bajemos 1 serie esta semana?`,
          `stall:${muscle}:${count}`,
          "sets-1",
        ),
      );
    }
  }

  if (completed14 === 0 && input.exposures.length === 0) {
    return out;
  }
  return out;
}

function daysBetweenSafe(from: DateString, to: DateString): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}
