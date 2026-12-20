import type { MuscleIntelligenceSnapshot } from "@/lib/muscleIntelligence/types";

/**
 * Prompt block the Coach may read. Numbers come only from the snapshot;
 * the model is forbidden from inventing or recomputing them, and it must
 * never write the completion ledger.
 */
export function formatMuscleIntelligence(snapshot: MuscleIntelligenceSnapshot | null | undefined): string {
  if (!snapshot) {
    return [
      "MUSCLE INTELLIGENCE",
      "No engine snapshot is attached. Do not invent loads, effective sets, or progression numbers.",
    ].join("\n");
  }

  const lagging = snapshot.muscles.filter((muscle) => muscle.lagging);
  const blocked = snapshot.exercises.filter(
    (exercise) => exercise.next_target.action === "blocked",
  );
  const recs = snapshot.recommendations.map((row) => {
    return `  - ${row.kind} [${row.rule_ids.join(", ")}] ${row.summary_es} (state=${row.state}, confirm=${row.requires_confirmation})`;
  });

  const volume = snapshot.muscles
    .filter((muscle) => muscle.effective_sets_7d > 0)
    .map((muscle) => {
      const warn = muscle.volume_warning ? ", volume_warning" : "";
      const lag = muscle.lagging ? ", lagging" : "";
      return `  - ${muscle.muscle_group}: ${muscle.effective_sets_7d} e-sets 7d (${muscle.volume_status}), band=${muscle.body_map_band}, fatigue=${muscle.fatigue_level}${warn}${lag}`;
    });

  const lifts = snapshot.exercises.map((exercise) => {
    const next = exercise.next_target;
    const blockedReason = next.blocked_reason
      ? ` BLOCKED ${next.blocked_reason}`
      : "";
    const load =
      next.weight_kg != null ? ` @ ${next.weight_kg} kg` : "";
    return `  - ${exercise.exercise_name} (${exercise.exercise_key}): next ${next.action} ${next.sets}×${next.reps}${load}${blockedReason} rules=${next.rule_ids.join(",")} delta=${next.explain.recommended_delta ?? "none"}`;
  });

  return [
    "MUSCLE INTELLIGENCE (hidden — quote these numbers only; never recompute)",
    `ruleset_version: ${snapshot.ruleset_version}. as_of: ${snapshot.as_of}. local_date: ${snapshot.local_date}. week: ${snapshot.week.from}..${snapshot.week.to}.`,
    "Coach rules: numbers_source=engine_only. You must not write the completion ledger. You must not change a routine unless a recommendation state is applied.",
    volume.length ? `Volume (completed working sets only):\n${volume.join("\n")}` : "Volume: (no completed working-set evidence this week).",
    lagging.length
      ? `Lagging muscles: ${lagging.map((muscle) => muscle.muscle_group).join(", ")}.`
      : "Lagging muscles: (none).",
    lifts.length ? `Progression:\n${lifts.join("\n")}` : "Progression: (none).",
    blocked.length
      ? `Blocked reasons: ${blocked
          .map((exercise) => `${exercise.exercise_key}=${exercise.next_target.blocked_reason}`)
          .join("; ")}.`
      : "",
    recs.length
      ? `Recommendations (present as questions; never claim they were applied):\n${recs.join("\n")}`
      : "Recommendations: (none).",
    "If a value is missing from this snapshot, say you do not have it.",
  ]
    .filter(Boolean)
    .join("\n");
}
