import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import { decayedFatigue, FATIGUE } from "../src/lib/fatigue.ts";
import {
  appendEvent,
  buildMuscleIntelligence,
  CLASSIFICATION_VERSION,
  completedWorkoutIds,
  DEFAULT_TIMEZONE,
  describeRejectedVolume,
  emptyLedger,
  eventsFromWorkouts,
  formatMuscleIntelligence,
  identityOverrideEvent,
  intelligenceFromLogs,
  isCompletedVolumeSet,
  liveSets,
  localDateInZone,
  nextSeq,
  nextTarget,
  orderedEvents,
  resolveIdentity,
  RULE_SET_VERSION,
  setLoggedEvent,
  setVoidedEvent,
  snapshotJson,
  unilateralCompletedSets,
  volumeForLocalWeek,
  weekBounds,
  workoutCompletedEvent,
  workoutVoidedEvent,
} from "../src/lib/muscleIntelligence/index.ts";
import type {
  LedgerEvent,
  SetLoggedEvent,
} from "../src/lib/muscleIntelligence/types.ts";
import { stimulusPatches } from "../src/lib/stimulus.ts";
import { lift, workout } from "./fixtures.ts";

const root = path.resolve(import.meta.dirname, "..");
const USER = "user-mi";
const TZ = DEFAULT_TIMEZONE;
const NOW = new Date("2026-12-16T18:00:00.000Z"); // Wed 13:00 America/Bogota
const ON = "2026-12-16";

function stamp(localDate: string, seq: number): string {
  return `${localDate}T15:00:00.${String(seq).padStart(3, "0")}Z`;
}

function working(input: {
  id: string;
  workoutId: string;
  exerciseId: string;
  name: string;
  date: string;
  seq: number;
  setIndex: number;
  reps: number;
  kg: number | null;
  rir?: number | null;
  side?: "left" | "right" | null;
  source?: SetLoggedEvent["source"];
  setType?: "working" | "warmup" | "other" | "unclassified" | null;
  evidence?: boolean;
}): SetLoggedEvent {
  const setType = input.setType === undefined ? "working" : input.setType;
  const source = input.source ?? "player_confirmed";
  const evidence =
    input.evidence ?? (source === "player_confirmed" && setType === "working");
  return setLoggedEvent({
    event_id: input.id,
    user_id: USER,
    recorded_at: stamp(input.date, input.seq),
    seq: input.seq,
    idempotency_key: `set:${input.id}`,
    local_date: input.date,
    timezone: TZ,
    source,
    payload: {
      workout_id: input.workoutId,
      workout_exercise_id: input.exerciseId,
      exercise_instance_id: input.exerciseId,
      exercise_name: input.name,
      set_index: input.setIndex,
      set_type: setType,
      reps: input.reps,
      weight_kg: input.kg,
      time_seconds: null,
      effort:
        input.rir != null ? { kind: "rir", value: input.rir } : { kind: "none" },
      side: input.side ?? null,
      rule_set_version: RULE_SET_VERSION,
      classification_version: CLASSIFICATION_VERSION,
      completion_evidence: evidence
        ? { confirmed: true, captured_at: stamp(input.date, input.seq) }
        : null,
    },
  });
}

function completed(
  workoutId: string,
  date: string,
  seq: number,
  type: "Workout" | "Active Recovery" = "Workout",
): LedgerEvent {
  return workoutCompletedEvent({
    event_id: `done-${workoutId}`,
    user_id: USER,
    recorded_at: stamp(date, seq),
    seq,
    idempotency_key: `workout_completed:${workoutId}`,
    local_date: date,
    timezone: TZ,
    source: "player_confirmed",
    payload: {
      workout_id: workoutId,
      type,
      rule_set_version: RULE_SET_VERSION,
      user_feedback: null,
    },
  });
}

function benchSets(
  workoutId: string,
  date: string,
  startSeq: number,
  reps: number[],
  kg: number,
  rir: number | null = 2,
): LedgerEvent[] {
  const exerciseId = `${workoutId}-bench`;
  return [
    ...reps.map((rep, index) =>
      working({
        id: `${workoutId}-s${index + 1}`,
        workoutId,
        exerciseId,
        name: "Barbell Bench Press",
        date,
        seq: startSeq + index,
        setIndex: index + 1,
        reps: rep,
        kg,
        rir,
      }),
    ),
    completed(workoutId, date, startSeq + reps.length),
  ];
}

function muscle(rows: ReturnType<typeof volumeForLocalWeek>, group: string) {
  return rows.find((row) => row.muscle_group === group)!;
}

test("ledger is append-only, ordered by (recorded_at, seq), and idempotent", () => {
  let ledger = emptyLedger();
  const first = working({
    id: "e1",
    workoutId: "w1",
    exerciseId: "x1",
    name: "Barbell Bench Press",
    date: "2026-12-14",
    seq: 2,
    setIndex: 1,
    reps: 8,
    kg: 60,
  });
  const second = working({
    id: "e2",
    workoutId: "w1",
    exerciseId: "x1",
    name: "Barbell Bench Press",
    date: "2026-12-14",
    seq: 1,
    setIndex: 2,
    reps: 8,
    kg: 60,
  });
  ledger = appendEvent(ledger, first).ledger;
  ledger = appendEvent(ledger, second).ledger;
  const retry = appendEvent(ledger, { ...first, seq: 99, event_id: "other" });
  assert.equal(retry.kind, "duplicate");
  assert.equal(retry.event.event_id, "e1");
  assert.equal(retry.event.seq, 2);
  assert.equal(ledger.events.length, 2);
  assert.deepEqual(
    orderedEvents(ledger.events).map((event) => event.event_id),
    ["e2", "e1"],
  );
  assert.equal(nextSeq(ledger.events), 3);
});

test("soft voids never hard-delete and drop completed volume", () => {
  const set = working({
    id: "keep",
    workoutId: "w1",
    exerciseId: "x1",
    name: "Barbell Bench Press",
    date: ON,
    seq: 1,
    setIndex: 1,
    reps: 10,
    kg: 60,
  });
  const voided = working({
    id: "gone",
    workoutId: "w1",
    exerciseId: "x1",
    name: "Barbell Bench Press",
    date: ON,
    seq: 2,
    setIndex: 2,
    reps: 10,
    kg: 60,
  });
  const events: LedgerEvent[] = [
    set,
    voided,
    setVoidedEvent({
      event_id: "void-set",
      user_id: USER,
      recorded_at: stamp(ON, 3),
      seq: 3,
      idempotency_key: "set_voided:gone",
      local_date: ON,
      timezone: TZ,
      source: "player_confirmed",
      payload: {
        workout_id: "w1",
        workout_exercise_id: "x1",
        voided_event_id: "gone",
        reason: "mis-tap",
      },
    }),
    completed("w1", ON, 4),
  ];
  const live = liveSets(events);
  assert.equal(live.length, 2);
  assert.equal(live.find((row) => row.event_id === "gone")?.voided, true);
  assert.equal(events.some((event) => event.event_type === "set_logged" && event.event_id === "gone"), true);
  assert.equal(muscle(volumeForLocalWeek(events, ON, "intermediate", NOW), "chest").effective_sets, 1);

  const wiped = [
    ...events,
    workoutVoidedEvent({
      event_id: "void-w",
      user_id: USER,
      recorded_at: stamp(ON, 5),
      seq: 5,
      idempotency_key: "workout_voided:w1",
      local_date: ON,
      timezone: TZ,
      source: "player_confirmed",
      payload: { workout_id: "w1", reason: "wrong day" },
    }),
  ];
  assert.equal(completedWorkoutIds(wiped).has("w1"), false);
  assert.equal(muscle(volumeForLocalWeek(wiped, ON, "intermediate", NOW), "chest").effective_sets, 0);
});

test("PD-2 / PRIN-11 / PD-5: only player-confirmed working sets with evidence count", () => {
  const base = {
    workoutId: "w1",
    exerciseId: "x1",
    name: "Barbell Bench Press",
    date: ON,
    reps: 10,
    kg: 60,
  } as const;
  const cases: Array<{ id: string; patch: Partial<Parameters<typeof working>[0]>; reject?: string }> = [
    { id: "ok", patch: { seq: 1, setIndex: 1 } },
    { id: "warm", patch: { seq: 2, setIndex: 2, setType: "warmup" }, reject: "set_type:warmup" },
    { id: "other", patch: { seq: 10, setIndex: 10, setType: "other" }, reject: "set_type:other" },
    { id: "unclass", patch: { seq: 11, setIndex: 11, setType: "unclassified" }, reject: "set_type:unclassified" },
    { id: "zero", patch: { seq: 12, setIndex: 12, reps: 0 }, reject: "zero_reps" },
    { id: "legacy", patch: { seq: 3, setIndex: 3, source: "legacy", setType: null, evidence: false }, reject: "source:legacy" },
    { id: "coach", patch: { seq: 4, setIndex: 4, source: "coach" }, reject: "source:coach" },
    { id: "import", patch: { seq: 5, setIndex: 5, source: "import" }, reject: "source:import" },
    { id: "ai", patch: { seq: 6, setIndex: 6, source: "ai" }, reject: "source:ai" },
    { id: "no-type", patch: { seq: 7, setIndex: 7, setType: null, evidence: false }, reject: "missing_set_type" },
    { id: "no-ev", patch: { seq: 8, setIndex: 8, evidence: false }, reject: "missing_completion_evidence" },
  ];
  const events: LedgerEvent[] = [
    ...cases.map((row) => working({ ...base, id: row.id, ...row.patch })),
    completed("w1", ON, 9),
  ];
  for (const row of cases) {
    const set = liveSets(events).find((item) => item.event_id === row.id)!;
    if (row.reject) {
      assert.equal(isCompletedVolumeSet(set), false, row.id);
      assert.equal(describeRejectedVolume(set), row.reject, row.id);
    } else {
      assert.equal(isCompletedVolumeSet(set), true, row.id);
    }
  }
  assert.equal(muscle(volumeForLocalWeek(events, ON, "intermediate", NOW), "chest").effective_sets, 1);
});

test("primary 1.0 / secondary 0.5 and easy RIR ≥ 5 does not discount units (§2.5.4)", () => {
  const hard = benchSets("w-hard", ON, 1, [10, 10, 10], 60, 2);
  const chestHard = muscle(volumeForLocalWeek(hard, ON, "intermediate", NOW), "chest");
  const triHard = muscle(volumeForLocalWeek(hard, ON, "intermediate", NOW), "triceps");
  const shHard = muscle(volumeForLocalWeek(hard, ON, "intermediate", NOW), "shoulders");
  assert.equal(chestHard.effective_sets, 3);
  assert.equal(chestHard.primary_sets, 3);
  assert.equal(triHard.effective_sets, 1.5);
  assert.equal(triHard.secondary_sets, 1.5);
  assert.equal(shHard.effective_sets, 1.5);

  const easy = benchSets("w-easy", ON, 1, [10, 10, 10], 60, 5);
  const chestEasy = muscle(volumeForLocalWeek(easy, ON, "intermediate", NOW), "chest");
  assert.equal(chestEasy.effective_sets, 3);
});

test("PD-1 / PD-4 unilateral credit uses max(Lc, Rc, ceil((Lc+Rc+Uc)/2)) and no pair_id", () => {
  assert.equal(unilateralCompletedSets({ left: 2, right: 1, unspecified: 0 }), 2);
  assert.equal(unilateralCompletedSets({ left: 1, right: 1, unspecified: 1 }), 2);
  assert.equal(unilateralCompletedSets({ left: 0, right: 0, unspecified: 4 }), 2);
  assert.equal(unilateralCompletedSets({ left: 3, right: 0, unspecified: 0 }), 3);

  const events: LedgerEvent[] = [
    working({
      id: "l1",
      workoutId: "w-uni",
      exerciseId: "curl",
      name: "Dumbbell curl",
      date: ON,
      seq: 1,
      setIndex: 1,
      reps: 10,
      kg: 12,
      side: "left",
    }),
    working({
      id: "l2",
      workoutId: "w-uni",
      exerciseId: "curl",
      name: "Dumbbell curl",
      date: ON,
      seq: 2,
      setIndex: 2,
      reps: 10,
      kg: 12,
      side: "left",
    }),
    working({
      id: "r1",
      workoutId: "w-uni",
      exerciseId: "curl",
      name: "Dumbbell curl",
      date: ON,
      seq: 3,
      setIndex: 3,
      reps: 10,
      kg: 12,
      side: "right",
    }),
    completed("w-uni", ON, 4),
  ];
  const biceps = muscle(volumeForLocalWeek(events, ON, "intermediate", NOW), "biceps");
  assert.equal(biceps.effective_sets, 2);
  assert.equal(JSON.stringify(events).includes("pair_id"), false);
});

test("K-3 conflict marked unknown earns 0 completed volume (instance-wide DI-6)", () => {
  const events: LedgerEvent[] = [
    ...benchSets("w-k3", ON, 1, [10, 10, 10], 60, 2).slice(0, 3),
    identityOverrideEvent({
      event_id: "ovr",
      user_id: USER,
      recorded_at: stamp(ON, 0),
      seq: 0,
      idempotency_key: "identity:w-k3-bench",
      local_date: ON,
      timezone: TZ,
      source: "player_confirmed",
      payload: {
        exercise_instance_id: "w-k3-bench",
        primary: "chest",
        secondary: ["triceps"],
        laterality: "bilateral",
        load_convention: "total",
        exercise_class: "compound_upper",
        conflict_unknown: true,
        classification_version: CLASSIFICATION_VERSION,
      },
    }),
    completed("w-k3", ON, 4),
  ];
  const chest = muscle(volumeForLocalWeek(events, ON, "intermediate", NOW), "chest");
  assert.equal(chest.effective_sets, 0);
  const snap = buildMuscleIntelligence({ events, now: NOW });
  assert.equal(snap.exercises[0]?.next_target.blocked_reason, "conflict_unknown");
  assert.equal(snap.exercises[0]?.next_target.explain.rationale_code, "K-3");
});

test("DI-15 Sunday–Saturday weeks are computed on read, never stored", () => {
  assert.deepEqual(weekBounds("2026-12-16"), { from: "2026-12-13", to: "2026-12-19" });
  assert.deepEqual(weekBounds("2026-12-13"), { from: "2026-12-13", to: "2026-12-19" });
  assert.deepEqual(weekBounds("2026-12-19"), { from: "2026-12-13", to: "2026-12-19" });
  assert.deepEqual(weekBounds("2026-12-20"), { from: "2026-12-20", to: "2026-12-26" });
  assert.equal(localDateInZone("2026-12-14T03:00:00.000Z", TZ), "2026-12-13");

  const inside = benchSets("in", "2026-12-13", 1, [10, 10, 10], 60);
  const before = benchSets("pre", "2026-12-12", 1, [10, 10, 10], 60);
  const after = benchSets("post", "2026-12-20", 1, [10, 10, 10], 60);
  const events = [...inside, ...before, ...after];
  assert.equal(JSON.stringify(events).includes("week_bucket"), false);
  assert.equal(muscle(volumeForLocalWeek(events, "2026-12-16", "intermediate", NOW), "chest").effective_sets, 3);
});

test("lagging muscle is below MEV while a sibling region is productive", () => {
  const events = benchSets("w-lag", ON, 1, Array.from({ length: 10 }, () => 10), 60, 2);
  const rows = volumeForLocalWeek(events, ON, "intermediate", NOW);
  const chest = muscle(rows, "chest");
  const tri = muscle(rows, "triceps");
  assert.equal(chest.volume_status, "productive");
  assert.equal(chest.lagging, false);
  assert.equal(tri.volume_status, "below_mev");
  assert.equal(tri.lagging, true);
});

test("M-PROG-01 tops out into a load jump; M-PROG-02 builds reps; M-PROG-03 holds", () => {
  const identity = resolveIdentity({ name: "Barbell Bench Press", weightKg: 60 });
  const range = { min: 8, max: 10 };
  const top = nextTarget({
    current: {
      workoutId: "w1",
      localDate: ON,
      identity,
      sets: benchSets("w1", ON, 1, [10, 10, 10], 60, 3).filter(
        (event): event is SetLoggedEvent => event.event_type === "set_logged",
      ).map((event) => ({ ...event, voided: false })),
      plannedRange: range,
      plannedSets: 3,
    },
  });
  assert.equal(top.action, "increase_load");
  assert.equal(top.weight_kg, 62.5);
  assert.equal(top.reps, 8);
  assert.equal(top.explain.rationale_code, "M-PROG-01");
  assert.ok(top.explain.source_workout_ids.includes("w1"));
  assert.equal(top.explain.rule_set_version, RULE_SET_VERSION);
  assert.equal(top.blocked_reason, null);

  const build = nextTarget({
    current: {
      workoutId: "w2",
      localDate: ON,
      identity,
      sets: benchSets("w2", ON, 1, [8, 8, 9], 60, 2).filter(
        (event): event is SetLoggedEvent => event.event_type === "set_logged",
      ).map((event) => ({ ...event, voided: false })),
      plannedRange: { min: 8, max: 12 },
      plannedSets: 3,
    },
  });
  assert.equal(build.action, "build_reps");
  assert.equal(build.explain.rationale_code, "M-PROG-02");

  const hold = nextTarget({
    current: {
      workoutId: "w3",
      localDate: ON,
      identity,
      sets: benchSets("w3", ON, 1, [6, 8, 8], 60, 2).filter(
        (event): event is SetLoggedEvent => event.event_type === "set_logged",
      ).map((event) => ({ ...event, voided: false })),
      plannedRange: range,
      plannedSets: 3,
    },
  });
  assert.equal(hold.action, "hold");
  assert.equal(hold.explain.rationale_code, "M-PROG-03");
});

test("RIR rules, unknown load, missing working sets, and unequal unilateral exposure block instead of guessing", () => {
  const identity = resolveIdentity({ name: "Barbell Bench Press", weightKg: 60 });
  const hard = nextTarget({
    current: {
      workoutId: "w-hard",
      localDate: ON,
      identity,
      sets: benchSets("w-hard", ON, 1, [10, 10, 10], 60, 0).filter(
        (event): event is SetLoggedEvent => event.event_type === "set_logged",
      ).map((event) => ({ ...event, voided: false })),
      plannedRange: { min: 8, max: 10 },
    },
  });
  assert.equal(hard.action, "hold");
  assert.ok(hard.rule_ids.includes("M-EFF-04"));

  const unknownLoad = nextTarget({
    current: {
      workoutId: "w-load",
      localDate: ON,
      identity: { ...identity, load_convention: "unknown" },
      sets: benchSets("w-load", ON, 1, [10], 60, 2).filter(
        (event): event is SetLoggedEvent => event.event_type === "set_logged",
      ).map((event) => ({ ...event, voided: false })),
      plannedRange: { min: 8, max: 10 },
    },
  });
  assert.equal(unknownLoad.action, "blocked");
  assert.equal(unknownLoad.blocked_reason, "unknown_load_convention");

  const none = nextTarget({
    current: {
      workoutId: "w-none",
      localDate: ON,
      identity,
      sets: [],
      plannedRange: { min: 8, max: 10 },
      plannedSets: 3,
    },
  });
  assert.equal(none.blocked_reason, "insufficient_working_sets");

  const curl = resolveIdentity({ name: "Dumbbell curl", weightKg: 12 });
  const leftOnly = nextTarget({
    current: {
      workoutId: "w-left",
      localDate: ON,
      identity: curl,
      sets: [
        working({
          id: "left-1",
          workoutId: "w-left",
          exerciseId: "curl",
          name: "Dumbbell curl",
          date: ON,
          seq: 1,
          setIndex: 1,
          reps: 12,
          kg: 12,
          side: "left",
          rir: 3,
        }),
      ].map((event) => ({ ...event, voided: false })),
      plannedRange: { min: 10, max: 12 },
    },
  });
  assert.equal(curl.laterality, "unilateral");
  assert.equal(leftOnly.blocked_reason, "unequal_exposure");
  assert.equal(leftOnly.explain.rationale_code, "M-PROG-05");
});

test("identity aliases Fondos → dips (triceps primary) and empty stored muscles fall through", () => {
  const fondos = resolveIdentity({ name: "Fondos en paralelas", storedMuscles: [] });
  assert.equal(fondos.exercise_key, "dips");
  assert.equal(fondos.primary, "triceps");
  assert.deepEqual(fondos.secondary, ["chest", "shoulders"]);
  const bench = resolveIdentity({ name: "Press de banca", storedMuscles: [] });
  assert.equal(bench.exercise_key, "barbell_bench_press");
  assert.equal(bench.primary, "chest");
  const custom = resolveIdentity({ name: "Invented twist", storedMuscles: [] });
  assert.equal(custom.classified, false);
  assert.equal(custom.primary, null);
  assert.equal(custom.laterality, "unknown");
  assert.equal(custom.load_convention, "unknown");
});

test("linear fatigue decay still drives hours_until_ready", () => {
  const last = new Date(NOW.getTime() - 12 * 3_600_000).toISOString();
  const aged = decayedFatigue(80, last, "chest", NOW);
  assert.ok(aged < 80);
  const snap = buildMuscleIntelligence({
    events: benchSets("w-fat", ON, 1, [10], 60),
    now: NOW,
    states: [
      {
        id: "s-chest",
        user_id: USER,
        muscle_group: "chest",
        fatigue_level: 47,
        growth_level: 1.1,
        last_updated: NOW.toISOString(),
      },
    ],
  });
  const chest = snap.muscles.find((row) => row.muscle_group === "chest")!;
  assert.equal(chest.body_map_band, "recovering");
  assert.ok(chest.hours_until_ready > 0);
  assert.equal(chest.fatigue_level, 47);
  assert.ok(aged > FATIGUE.FRESH_MAX || aged >= 0);
});

test("S2 same events + same as-of is byte-identical; later events do not rewrite history", () => {
  const events = benchSets("w-s2", ON, 1, [8, 8, 8], 60, 2);
  const a = snapshotJson(buildMuscleIntelligence({ events, now: NOW, experience: "intermediate" }));
  const b = snapshotJson(buildMuscleIntelligence({ events, now: NOW, experience: "intermediate" }));
  assert.equal(a, b);
  assert.match(a, /muscle-rules-1\.0\.0/);

  const later = [
    ...events,
    ...benchSets("w-later", "2026-12-17", 20, [10, 10, 10], 70, 1),
  ];
  const asOfTuesday = snapshotJson(
    buildMuscleIntelligence({ events: later, now: new Date("2026-12-16T18:00:00.000Z") }),
  );
  const asOfAfter = snapshotJson(
    buildMuscleIntelligence({ events: later, now: new Date("2026-12-17T18:00:00.000Z") }),
  );
  assert.equal(
    snapshotJson(buildMuscleIntelligence({ events, now: NOW })),
    asOfTuesday,
  );
  assert.notEqual(asOfTuesday, asOfAfter);
});

test("legacy workout_sets without set_type never become completed volume (PD-5)", () => {
  const session = workout({
    id: "w-legacy",
    user_id: USER,
    status: "Completed",
    date: ON,
    type: "Workout",
    exercises: [
      lift({
        id: "ex-bench",
        workout_id: "w-legacy",
        exercise_name: "Barbell Bench Press",
        sets: 3,
        reps: 8,
        weight_used: 60,
        target_muscles: ["chest", "triceps", "shoulders"],
      }),
    ],
  });
  const snap = intelligenceFromLogs({
    userId: USER,
    workouts: [session],
    sets: [
      {
        id: "s1",
        workout_id: "w-legacy",
        workout_exercise_id: "ex-bench",
        set_index: 1,
        reps: 8,
        weight_kg: 60,
        rir: 2,
        side: null,
        created_at: stamp(ON, 1),
      },
    ],
    now: NOW,
  });
  assert.equal(snap.muscles.find((row) => row.muscle_group === "chest")?.effective_sets_7d, 0);
  const adapted = eventsFromWorkouts(
    [session],
    [
      {
        id: "s1",
        workout_id: "w-legacy",
        workout_exercise_id: "ex-bench",
        set_index: 1,
        reps: 8,
        weight_kg: 60,
        rir: 2,
        side: null,
        created_at: stamp(ON, 1),
        set_type: "working",
      },
    ],
    { userId: USER, asOf: NOW },
  );
  assert.equal(
    muscle(volumeForLocalWeek(adapted, ON, "intermediate", NOW), "chest").effective_sets,
    0,
    "set_type alone never synthesizes player_confirmed volume",
  );
});

test("empty workout_sets, rest days, and custom empty muscles do not invent volume", () => {
  const rest = workout({
    id: "w-rest",
    user_id: USER,
    status: "Completed",
    date: ON,
    type: "Active Recovery",
    exercises: [
      lift({
        id: "walk",
        workout_id: "w-rest",
        exercise_name: "Walk",
        sets: null,
        reps: null,
        time_minutes: 20,
        target_muscles: [],
      }),
    ],
  });
  const custom = workout({
    id: "w-custom",
    user_id: USER,
    status: "Completed",
    date: ON,
    type: "Workout",
    exercises: [
      lift({
        id: "fondos",
        workout_id: "w-custom",
        exercise_name: "Fondos",
        sets: 3,
        reps: 8,
        weight_used: null,
        target_muscles: [],
      }),
    ],
  });
  const restSnap = intelligenceFromLogs({
    userId: USER,
    workouts: [rest],
    sets: [],
    now: NOW,
  });
  assert.equal(
    restSnap.muscles.every((row) => row.effective_sets_7d === 0),
    true,
  );

  const confirmed = eventsFromWorkouts(
    [custom],
    [
      {
        id: "f1",
        workout_id: "w-custom",
        workout_exercise_id: "fondos",
        set_index: 1,
        reps: 8,
        weight_kg: null,
        rir: 2,
        side: null,
        created_at: stamp(ON, 1),
        set_type: "working",
        source: "player",
        confirmation_state: "confirmed",
        confirmed_at: stamp(ON, 1),
      },
    ],
    { userId: USER, asOf: NOW },
  );
  const tri = muscle(volumeForLocalWeek(confirmed, ON, "intermediate", NOW), "triceps");
  assert.equal(tri.effective_sets, 1);
  assert.equal(tri.primary_sets, 1);
});

test("acute stimulus still uses summaries when set_type is missing, with primary/secondary split", () => {
  const exercise = lift({
    id: "ex-bench",
    exercise_name: "Barbell Bench Press",
    sets: 3,
    reps: 8,
    weight_used: 60,
    target_muscles: ["chest", "triceps", "shoulders"],
  });
  const decayed = [
    {
      id: "s",
      user_id: USER,
      muscle_group: "chest" as const,
      fatigue_level: 0,
      growth_level: 1,
      last_updated: NOW.toISOString(),
    },
  ];
  const fromSummary = stimulusPatches(decayed, { type: "Workout", exercises: [exercise] }, []);
  const chest = fromSummary.find((row) => row.muscle_group === "chest")!;
  const tri = fromSummary.find((row) => row.muscle_group === "triceps")!;
  assert.ok(chest.fatigue_level > 0);
  assert.ok(tri.fatigue_level! < chest.fatigue_level!);
  assert.ok(Math.abs(tri.fatigue_level! * 2 - chest.fatigue_level!) < 0.01);

  const typed = stimulusPatches(
    decayed,
    { type: "Workout", exercises: [exercise] },
    [
      { workout_exercise_id: "ex-bench", set_type: "warmup", weight_kg: 40 },
      { workout_exercise_id: "ex-bench", set_type: "working", weight_kg: 60 },
      { workout_exercise_id: "ex-bench", set_type: "working", weight_kg: 60 },
    ],
  );
  const typedChest = typed.find((row) => row.muscle_group === "chest")!;
  assert.ok(typedChest.fatigue_level! < chest.fatigue_level!);
});

test("Coach reads the snapshot only and is forbidden from writing the ledger", () => {
  const events = benchSets("w-coach", ON, 1, [10, 10, 10], 60, 3);
  const snap = buildMuscleIntelligence({ events, now: NOW, experience: "intermediate" });
  assert.equal(snap.coach_rules.may_write_completion_ledger, false);
  assert.equal(snap.coach_rules.numbers_source, "engine_only");
  const block = formatMuscleIntelligence(snap);
  assert.match(block, /must not write the completion ledger/i);
  assert.match(block, /muscle-rules-1\.0\.0/);

  const prompt = readFileSync(path.join(root, "src/services/ai/prompt.ts"), "utf8");
  const context = readFileSync(path.join(root, "src/services/ai/context.ts"), "utf8");
  const types = readFileSync(path.join(root, "src/services/ai/types.ts"), "utf8");
  const chat = readFileSync(path.join(root, "src/hooks/useCheckInChat.ts"), "utf8");
  const edge = readFileSync(path.join(root, "supabase/functions/trainer/index.ts"), "utf8");
  assert.match(types, /muscle_intelligence\?: MuscleIntelligenceSnapshot/);
  assert.match(context, /muscleIntelligence \? \{ muscle_intelligence: muscleIntelligence \}/);
  assert.match(prompt, /Never write the completion ledger/);
  assert.match(prompt, /formatMuscleIntelligence\(context\.muscle_intelligence\)/);
  assert.match(chat, /intelligenceFromLogs/);
  assert.match(chat, /fetchCompletedWorkoutSets|fetchWorkoutSets/);
  assert.match(chat, /fetchMuscleIntelligenceEvents/);
  assert.match(edge, /Never write the completion ledger/);
  assert.match(edge, /formatMuscleIntelligence\(context\.muscle_intelligence\)/);
});

test("deload / gap flags are suggestions in LatAm Spanish and require confirmation", () => {
  const events = benchSets("w-old", "2026-12-05", 1, [10], 60);
  const snap = buildMuscleIntelligence({
    events,
    now: NOW,
    states: [
      { id: "c", user_id: USER, muscle_group: "chest", fatigue_level: 80, growth_level: 1, last_updated: NOW.toISOString() },
      { id: "t", user_id: USER, muscle_group: "triceps", fatigue_level: 78, growth_level: 1, last_updated: NOW.toISOString() },
      { id: "s", user_id: USER, muscle_group: "shoulders", fatigue_level: 76, growth_level: 1, last_updated: NOW.toISOString() },
    ],
  });
  assert.ok(snap.recommendations.some((row) => row.rule_ids.includes("M-MISS-03")));
  for (const rec of snap.recommendations) {
    assert.equal(rec.requires_confirmation, true);
    assert.equal(rec.state, "presented");
    assert.match(rec.summary_es, /[áéíóúñ¿]|sugiero|semana|entreno/i);
  }
});

test("live workout_sets insert payload writes Phase 3 capture fields", () => {
  const live = readFileSync(path.join(root, "src/services/supabaseBackend.ts"), "utf8");
  const insert = live.slice(live.indexOf("async insertWorkoutSets"), live.indexOf("async getWorkoutSets"));
  assert.match(insert, /set_type/);
  assert.match(insert, /confirmation_state/);
  assert.match(insert, /source/);
  assert.match(insert, /confirmed_by/);
  assert.match(insert, /value_origin/);
  assert.match(insert, /load_convention/);
  assert.match(insert, /assistance_kg/);
  assert.doesNotMatch(insert, /warm_up/);
});

test("Phase 3 capture migration is local-only and uses the v1.0-rc5 enum", () => {
  const sql = readFileSync(
    path.join(root, "supabase/migrations/20261220003000_workout_sets_phase3_capture.sql"),
    "utf8",
  );
  assert.match(sql, /NOT APPLIED LIVE/);
  assert.match(sql, /working.*warmup.*other.*unclassified/s);
  assert.match(sql, /'player'/);
  assert.match(sql, /'confirmed'/);
  assert.match(sql, /'unknown'/);
  assert.match(sql, /confirmed_by/);
  assert.match(sql, /value_origin/);
  assert.match(sql, /accepted_prefill/);
  assert.match(sql, /load_convention/);
  assert.match(sql, /assistance_kg/);
  assert.match(sql, /assistance_kg is null or assistance_kg > 0/);
  assert.match(sql, /users read own workout sets/);
  assert.match(sql, /users insert own workout sets/);
  assert.match(sql, /drop policy if exists "users manage own workout sets"/);
  assert.doesNotMatch(sql, /create policy "users manage own workout sets"/);
  assert.doesNotMatch(sql, /'warm_up'/);
});

test("M3 rule-set registry migration is local-only and ordered before M2", () => {
  const registry = readFileSync(
    path.join(root, "supabase/migrations/20261220000500_rule_set_registry.sql"),
    "utf8",
  );
  const ledger = readFileSync(
    path.join(root, "supabase/migrations/20261220001000_muscle_intelligence_ledger.sql"),
    "utf8",
  );
  assert.match(registry, /NOT APPLIED LIVE/);
  assert.match(registry, /muscle_rule_sets/);
  assert.match(registry, /muscle-rules-1\.0\.0/);
  assert.match(registry, /next server phase/);
  assert.match(ledger, /20261220000500_rule_set_registry/);
  assert.match(ledger, /next server phase/);
});

test("ledger migration is local-only, append-only, and server-write", () => {
  const sql = readFileSync(
    path.join(root, "supabase/migrations/20261220001000_muscle_intelligence_ledger.sql"),
    "utf8",
  );
  assert.match(sql, /NOT APPLIED LIVE/);
  assert.match(sql, /muscle_intelligence_events/);
  assert.match(sql, /unique \(user_id, idempotency_key\)/);
  assert.match(sql, /unique \(user_id, recorded_at, seq\)/);
  assert.match(sql, /set_voided/);
  assert.match(sql, /workout_voided/);
  assert.match(sql, /revoke all on table public.muscle_intelligence_events from public, anon, authenticated/);
  assert.match(sql, /grant select on table public.muscle_intelligence_events to authenticated/);
  assert.doesNotMatch(sql, /for insert/);
  assert.doesNotMatch(sql, /for update/);
  assert.doesNotMatch(sql, /for delete/);
  assert.match(sql, /Week buckets are never stored/);
});
