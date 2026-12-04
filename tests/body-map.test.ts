import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { groupMuscles, paddedViewBox, prepareTrace } from "../src/components/avatar/bodyTrace.ts";
import type { AnatomyTrace } from "../src/components/avatar/traces/types.ts";
import i18n from "../src/i18n/index.ts";
import {
  bodyHeightFor,
  bodyMapSummary,
  FACE_MUSCLES,
  facingForSelection,
  isSelected,
  lastTrainedLabel,
  muscleA11yLabel,
  muscleDetail,
  nextSelection,
  rankedChips,
  readyInLabel,
  recoveryBand,
  recoveryPercent,
  shouldPulse,
  tipLabel,
  bandLabel,
} from "../src/lib/bodyMap.ts";
import { FATIGUE, hoursUntilRecovered } from "../src/lib/fatigue.ts";
import {
  GRAPHITE,
  graphiteFor,
  HEAT_RAMP,
  heatLegendStops,
  heatPaint,
  heatSwatch,
  mixHex,
  TARGET_RAMP,
} from "../src/lib/heat.ts";
import { MUSCLE_GROUPS, tapGroupLabel, type MuscleGroup } from "../src/lib/muscles.ts";
import { ZYNC } from "../src/lib/theme.ts";
import type { MuscleStateMap } from "../src/services/database.ts";
import type { MuscleState } from "../src/types/database.ts";
import { lift, workout } from "./fixtures.ts";

const NOW = new Date(2026, 11, 4, 18, 0, 0);

function state(muscle: MuscleGroup, fatigue: number, hoursAgo = 0): MuscleState {
  return {
    id: `s-${muscle}`,
    user_id: "user-1",
    muscle_group: muscle,
    fatigue_level: fatigue,
    growth_level: 1,
    last_updated: new Date(NOW.getTime() - hoursAgo * 3_600_000).toISOString(),
  };
}

function statesOf(entries: Array<[MuscleGroup, number, number?]>): Partial<MuscleStateMap> {
  const out: Partial<MuscleStateMap> = {};
  for (const [muscle, fatigue, hours] of entries) out[muscle] = state(muscle, fatigue, hours ?? 0);
  return out;
}

const rgb = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const trace = (sex: "male" | "female") =>
  JSON.parse(
    readFileSync(new URL(`../src/components/avatar/traces/${sex}.json`, import.meta.url), "utf8"),
  ) as AnatomyTrace;

// --- colour mapping -------------------------------------------------------

test("heat ramp stops sit on the shared FATIGUE thresholds", () => {
  for (const threshold of [FATIGUE.FRESH_MAX, FATIGUE.HEATMAP, FATIGUE.AI_AVOID]) {
    assert.ok((HEAT_RAMP.fatigue as readonly number[]).includes(threshold), `missing ${threshold}`);
  }
  assert.equal(HEAT_RAMP.fatigue[0], 0);
  assert.equal(HEAT_RAMP.fatigue[HEAT_RAMP.fatigue.length - 1], 100);
  assert.equal(HEAT_RAMP.color.length, HEAT_RAMP.fatigue.length);
  assert.equal(HEAT_RAMP.opacity.length, HEAT_RAMP.fatigue.length);
  assert.deepEqual(TARGET_RAMP.fatigue, HEAT_RAMP.fatigue);
});

test("heatPaint maps recovery onto brand colours", () => {
  assert.equal(heatPaint(FATIGUE.FRESH_MAX).color, "#ffb020");
  assert.equal(heatPaint(FATIGUE.AI_AVOID).color, ZYNC.orange.toLowerCase());
  assert.equal(heatPaint(82).color, ZYNC.ember.toLowerCase());
  // Fresh is a faint cool sheen, not a saturated fill.
  assert.ok(heatPaint(0).opacity < 0.2);
  assert.ok(heatPaint(100).opacity >= 0.85);
});

test("heatPaint is continuous: no buckets, and 51 no longer looks like 99", () => {
  assert.notEqual(heatPaint(51).color, heatPaint(99).color);
  const distinct = new Set<string>();
  for (let fatigue = 0; fatigue <= 100; fatigue += 1) {
    distinct.add(heatPaint(fatigue).color);
    if (fatigue === 0) continue;
    const a = rgb(heatPaint(fatigue - 1).color);
    const b = rgb(heatPaint(fatigue).color);
    const jump = Math.max(...a.map((channel, i) => Math.abs(channel - (b[i] ?? 0))));
    assert.ok(jump <= 25, `colour jumps ${jump} between ${fatigue - 1} and ${fatigue}`);
    const opacityJump = Math.abs(heatPaint(fatigue).opacity - heatPaint(fatigue - 1).opacity);
    assert.ok(opacityJump <= 0.05, `opacity jumps ${opacityJump} at ${fatigue}`);
  }
  assert.ok(distinct.size > 40, `only ${distinct.size} colours`);
});

test("heatPaint gets warmer and stronger as fatigue rises past FRESH_MAX", () => {
  let lastOpacity = 0;
  let lastGreen = 255;
  for (let fatigue = FATIGUE.FRESH_MAX; fatigue <= 100; fatigue += 5) {
    const paint = heatPaint(fatigue);
    const green = rgb(paint.color)[1] ?? 0;
    assert.ok(paint.opacity >= lastOpacity, `opacity drops at ${fatigue}`);
    assert.ok(green <= lastGreen, `colour cools at ${fatigue}`);
    lastOpacity = paint.opacity;
    lastGreen = green;
  }
});

test("heatPaint clamps junk input", () => {
  assert.deepEqual(heatPaint(-20), heatPaint(0));
  assert.deepEqual(heatPaint(500), heatPaint(100));
  assert.deepEqual(heatPaint(Number.NaN), heatPaint(0));
});

test("a target pin paints fresh muscles steel, but fatigue wins", () => {
  assert.equal(heatPaint(0, true).color, ZYNC.steel.toLowerCase());
  assert.ok(heatPaint(0, true).opacity > heatPaint(0).opacity);
  for (const fatigue of [FATIGUE.FRESH_MAX, FATIGUE.HEATMAP, 75, 100]) {
    assert.deepEqual(heatPaint(fatigue, true), heatPaint(fatigue), `pin overrides fatigue at ${fatigue}`);
  }
});

test("legend gradient is sampled from the ramp the body draws", () => {
  const stops = heatLegendStops(11);
  assert.equal(stops.length, 11);
  assert.equal(stops[0]?.offset, 0);
  assert.equal(stops[10]?.offset, 1);
  for (const stop of stops) {
    assert.equal(stop.color, heatSwatch(100 - stop.offset * 100));
  }
  // Left = cooked (deep ember), right = ready (graphite with a cool sheen).
  assert.equal(stops[0]?.color, mixHex(GRAPHITE.mid, heatPaint(100).color, heatPaint(100).opacity));
  assert.equal(stops[10]?.color, mixHex(GRAPHITE.mid, heatPaint(0).color, heatPaint(0).opacity));
});

test("graphiteFor turns the brand-blue trace neutral but keeps its light and shade", () => {
  const dark = graphiteFor("rgb(8,54,102)");
  const mid = graphiteFor("rgb(15,146,250)");
  const light = graphiteFor("rgb(20,215,253)");
  const lum = (hex: string) => {
    const [r = 0, g = 0, b = 0] = rgb(hex);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  assert.ok(lum(dark) < lum(mid) && lum(mid) < lum(light));
  for (const hex of [dark, mid, light]) {
    const [r = 0, , b = 0] = rgb(hex);
    assert.ok(Math.abs(b - r) < 48, `${hex} is still blue`);
  }
  assert.equal(graphiteFor("url(#Gradient1)"), "url(#Gradient1)");
});

// --- recovery bands -------------------------------------------------------

test("recovery bands, percent and pulse follow FATIGUE thresholds", () => {
  assert.equal(recoveryBand(0), "ready");
  assert.equal(recoveryBand(FATIGUE.FRESH_MAX), "ready");
  assert.equal(recoveryBand(FATIGUE.FRESH_MAX + 1), "recovering");
  assert.equal(recoveryBand(FATIGUE.HEATMAP + 1), "loaded");
  assert.equal(recoveryBand(FATIGUE.AI_AVOID + 1), "cooked");
  assert.equal(recoveryPercent(76.4), 24);
  assert.equal(recoveryPercent(-5), 100);
  assert.equal(recoveryPercent(Number.NaN), 100);
  assert.equal(shouldPulse(FATIGUE.AI_AVOID), false);
  assert.equal(shouldPulse(FATIGUE.AI_AVOID + 1), true);
});

test("summary counts all 12 groups; missing rows count as ready", () => {
  const summary = bodyMapSummary(statesOf([["chest", 90], ["quads", 70], ["core", 45], ["back", 55]]));
  assert.deepEqual(summary, { cooked: 2, recovering: 2, ready: 8 });
  assert.deepEqual(bodyMapSummary({}), { cooked: 0, recovering: 0, ready: MUSCLE_GROUPS.length });
});

// --- selection ------------------------------------------------------------

test("tapping selects a group; tapping it again clears it", () => {
  const chest = nextSelection(null, "chest");
  assert.deepEqual(chest, ["chest"]);
  assert.equal(nextSelection(chest, "chest"), null);
  assert.deepEqual(nextSelection(chest, "quads"), ["quads"]);
  assert.ok(isSelected(chest, "chest"));
  assert.ok(!isSelected(chest, "quads"));
  assert.ok(!isSelected(null, "chest"));
});

test("either arm selects biceps + triceps, and the other arm toggles it off", () => {
  const arms = nextSelection(null, "biceps");
  assert.deepEqual(arms, ["biceps", "triceps"]);
  assert.equal(nextSelection(arms, "triceps"), null);
  assert.deepEqual(nextSelection(["chest"], "triceps"), ["biceps", "triceps"]);
});

test("picking a muscle only drawn on the other side turns the body", () => {
  assert.equal(facingForSelection(["hamstrings"], "front"), "back");
  assert.equal(facingForSelection(["chest"], "back"), "front");
  assert.equal(facingForSelection(["biceps", "triceps"], "front"), "front");
  assert.equal(facingForSelection(["biceps", "triceps"], "back"), "back");
  assert.equal(facingForSelection(["shoulders"], "back"), "back");
  assert.equal(facingForSelection(null, "back"), "back");
});

test("chips merge the arms and rank by fatigue, then catalog order", () => {
  const chips = rankedChips(statesOf([["glutes", 40], ["chest", 80], ["triceps", 60], ["calves", 40]]));
  assert.equal(chips.length, MUSCLE_GROUPS.length - 1);
  assert.deepEqual(chips.slice(0, 4).map((chip) => chip.key), ["chest", "biceps+triceps", "glutes", "calves"]);
  assert.equal(chips[1]?.recovery, 40);
  assert.equal(chips[1]?.label, "Brazos");
});

// --- detail ---------------------------------------------------------------

test("ready-in uses the decayed reading as-is instead of decaying it twice", () => {
  // Snapshot rows are already decayed to now but keep the stored reading's time.
  const decayed = state("chest", 75, 14);
  const detail = muscleDetail({ muscles: ["chest"], states: { chest: decayed }, now: NOW });
  assert.equal(Math.round(detail.hoursUntilReady), 18);
  assert.ok(hoursUntilRecovered(decayed, NOW) < detail.hoursUntilReady);
  assert.equal(detail.recovery, 25);
  assert.equal(detail.band, "cooked");
  assert.equal(detail.tip, "cooked");
});

test("detail for the arms reports the worse arm and the longer wait", () => {
  const detail = muscleDetail({
    muscles: ["biceps", "triceps"],
    states: statesOf([["biceps", 30], ["triceps", 70]]),
    now: NOW,
  });
  assert.equal(detail.fatigue, 70);
  assert.equal(detail.label, "Brazos");
  assert.deepEqual(
    detail.members.map((member) => `${member.label} ${member.recovery}`),
    ["Bíceps 70", "Tríceps 30"],
  );
  assert.deepEqual(muscleDetail({ muscles: ["chest"], states: {}, now: NOW }).members, []);
  assert.equal(Math.round(detail.hoursUntilReady), Math.round((70 - FATIGUE.HEATMAP) / (100 / 48)));
});

test("last trained comes from the newest completed session that hit the group", () => {
  const workouts = [
    workout({ id: "a", status: "Completed", date: "2026-12-01", exercises: [lift({ exercise_name: "Press", target_muscles: ["chest"] })] }),
    workout({ id: "b", status: "Completed", date: "2026-12-03", exercises: [lift({ exercise_name: "Dips", target_muscles: ["triceps", "chest"] })] }),
    workout({ id: "c", status: "Pending", date: "2026-12-04", exercises: [lift({ exercise_name: "Fly", target_muscles: ["chest"] })] }),
    workout({ id: "d", status: "Completed", date: "2026-12-04", exercises: [lift({ exercise_name: "Squat", target_muscles: ["quads"] })] }),
  ];
  const chest = muscleDetail({ muscles: ["chest"], states: statesOf([["chest", 70, 20]]), workouts, now: NOW });
  assert.deepEqual(chest.lastTrained, { kind: "workout", daysAgo: 1 });
  assert.equal(lastTrainedLabel(chest.lastTrained), "Ayer");

  const quads = muscleDetail({ muscles: ["quads"], states: {}, workouts, now: NOW });
  assert.deepEqual(quads.lastTrained, { kind: "workout", daysAgo: 0 });
  assert.equal(lastTrainedLabel(quads.lastTrained), "Hoy");

  const arms = muscleDetail({ muscles: ["biceps", "triceps"], states: {}, workouts, now: NOW });
  assert.deepEqual(arms.lastTrained, { kind: "workout", daysAgo: 1 });
});

test("without a session, a loaded muscle falls back to the reading's age; a fresh one shows none", () => {
  const sore = muscleDetail({ muscles: ["lats"], states: statesOf([["lats", 80, 5]]), now: NOW });
  assert.equal(sore.lastTrained?.kind, "logged");
  assert.equal(lastTrainedLabel(sore.lastTrained), "Hace 5 h");
  assert.equal(lastTrainedLabel({ kind: "logged", hoursAgo: 50 }), "Hace 2 días");

  const fresh = muscleDetail({ muscles: ["lats"], states: statesOf([["lats", 10, 5]]), now: NOW });
  assert.equal(fresh.lastTrained, null);
  assert.equal(lastTrainedLabel(fresh.lastTrained), "Sin registro");
  assert.equal(lastTrainedLabel({ kind: "workout", daysAgo: 4 }), "Hace 4 días");
});

test("ready-in copy covers waiting, light-only and ready", () => {
  assert.equal(readyInLabel({ hoursUntilReady: 18.4, band: "cooked" }), "~18 h");
  assert.equal(readyInLabel({ hoursUntilReady: 0.4, band: "loaded" }), "<1 h");
  assert.equal(readyInLabel({ hoursUntilReady: 0, band: "recovering" }), "Solo ligero");
  assert.equal(readyInLabel({ hoursUntilReady: 0, band: "ready" }), "Ya");
});

test("a fresh pinned muscle gets the plan tip", () => {
  const detail = muscleDetail({ muscles: ["quads"], states: {}, targeted: ["quads"], now: NOW });
  assert.equal(detail.targeted, true);
  assert.equal(detail.tip, "readyTarget");
  assert.equal(detail.hoursUntilReady, 0);
});

test("body map copy is translated in both languages", async () => {
  const check = () => {
    for (const band of ["ready", "recovering", "loaded", "cooked"] as const) {
      assert.doesNotMatch(bandLabel(band), /muscleSheet\./);
    }
    for (const tip of ["ready", "readyTarget", "recovering", "loaded", "cooked"] as const) {
      assert.doesNotMatch(tipLabel(tip), /muscleSheet\./);
    }
    for (const key of ["today", "yesterday", "noneLogged", "readyNow", "readyLight", "readyIn", "lastTrained", "soreShort", "recoveredShort", "targetShort", "inPlan"]) {
      assert.doesNotMatch(i18n.t(`muscleSheet.${key}`), /muscleSheet\./, key);
    }
    for (const key of ["legendCooked", "legendRecovering", "legendReady", "legendTarget", "legendA11y", "flip", "pickMuscle"]) {
      assert.doesNotMatch(i18n.t(`avatar.${key}`), /avatar\./, key);
    }
  };
  check();
  assert.equal(i18n.t("avatar.summaryCooked", { count: 1 }), "1 fundido");
  assert.equal(i18n.t("avatar.summaryReady", { count: 7 }), "7 listos");
  assert.equal(muscleA11yLabel(["chest"], statesOf([["chest", 95]])), "Pecho, 5 % recuperado");
  await i18n.changeLanguage("en");
  try {
    check();
    assert.equal(tapGroupLabel(["biceps", "triceps"]), "Arms");
    assert.equal(i18n.t("avatar.summaryRecovering", { count: 2 }), "2 recovering");
    assert.equal(lastTrainedLabel({ kind: "workout", daysAgo: 1 }), "Yesterday");
  } finally {
    await i18n.changeLanguage("es");
  }
  assert.equal(tapGroupLabel(["biceps", "triceps"]), "Brazos");
});

// --- layout and traces ----------------------------------------------------

test("body height fits iPhone SE through Pro Max", () => {
  assert.equal(bodyHeightFor(667), 334);
  assert.equal(bodyHeightFor(844), 422);
  assert.equal(bodyHeightFor(956), 478);
  assert.equal(bodyHeightFor(400), 300);
  assert.equal(bodyHeightFor(2000), 500);
});

test("padded viewBox leaves room under the feet for the floor shadow", () => {
  const { box } = paddedViewBox("0 0 100 1000");
  assert.ok(box.y < 0);
  assert.ok(box.y + box.height > 1040);
  assert.ok(box.x < 0 && box.x + box.width > 100);
});

test("FACE_MUSCLES matches the groups each traced side actually draws", () => {
  for (const sex of ["male", "female"] as const) {
    const data = trace(sex);
    for (const face of ["front", "back"] as const) {
      const drawn = groupMuscles(data[face]).map((layer) => layer.muscle).sort();
      assert.deepEqual(drawn, [...FACE_MUSCLES[face]].sort(), `${sex} ${face}`);
    }
  }
  const covered = new Set([...FACE_MUSCLES.front, ...FACE_MUSCLES.back]);
  assert.deepEqual([...covered].sort(), [...MUSCLE_GROUPS].sort());
});

test("prepared traces are graphite, grouped per muscle, and keep every path", () => {
  const data = trace("male");
  const prepared = prepareTrace(data);
  assert.equal(prepareTrace(data), prepared);
  assert.equal(prepared.front.base.length, data.front.length);
  assert.equal(prepared.back.base.length, data.back.length);
  assert.equal(prepared.gradients.length, data.gradients.length);
  for (const gradient of prepared.gradients) {
    for (const stop of gradient.stops) {
      const [r = 0, , b = 0] = rgb(stop.color);
      assert.ok(Math.abs(b - r) < 48, `${stop.color} still blue`);
    }
  }
  const muscleBodies = data.front.filter((path) => path.kind === "body" && path.muscle).length;
  const grouped = prepared.front.muscles.reduce((sum, layer) => sum + layer.paths.length, 0);
  assert.equal(grouped, muscleBodies);
  assert.ok(prepared.front.muscles.length <= 12);
});
