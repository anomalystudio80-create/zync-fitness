import assert from "node:assert/strict";
import { test } from "node:test";

import {
  MINIMAL_BOX,
  minimalBodySpan,
  minimalCalloutAnchor,
} from "../src/components/avatar/minimal/callout.ts";
import { visibleMuscles, viewId } from "../src/components/avatar/minimal/assets.ts";
import i18n from "../src/i18n/index.ts";
import {
  bodyHeightFor,
  bodyMapSummary,
  CALLOUT,
  calloutLayout,
  calloutReadyLabel,
  FACE_DRAWN,
  FACE_MUSCLES,
  parseBodyModel,
  resolveBodyModel,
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
  BODY_GLASS,
  HEAT_RAMP,
  heatLegend,
  heatOutline,
  heatPaint,
  heatSwatch,
  mixHex,
  OUTLINE_RAMP,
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
  assert.deepEqual(OUTLINE_RAMP.fatigue, HEAT_RAMP.fatigue);
  assert.equal(OUTLINE_RAMP.color.length, HEAT_RAMP.fatigue.length);
});

test("heatPaint maps recovery onto clear, amber and translucent red-orange", () => {
  // Listo: no glow on the charcoal body.
  assert.equal(heatPaint(0).opacity, 0);
  assert.ok(heatPaint(FATIGUE.FRESH_MAX - 1).opacity < 0.36);
  // Recuperando: weaker amber.
  assert.equal(heatPaint(FATIGUE.FRESH_MAX).color, BODY_GLASS.amber.toLowerCase());
  assert.ok(heatPaint(FATIGUE.FRESH_MAX).opacity >= 0.3);
  assert.ok(heatPaint(FATIGUE.FRESH_MAX).opacity < 0.5);
  // Fatigado: stronger translucent orange → ember, still under ~0.7.
  assert.equal(heatPaint(FATIGUE.AI_AVOID).color, ZYNC.orange.toLowerCase());
  assert.ok(heatPaint(FATIGUE.AI_AVOID).opacity >= 0.5);
  assert.ok(heatPaint(FATIGUE.AI_AVOID).opacity < 0.7);
  assert.ok(heatPaint(100).opacity >= heatPaint(FATIGUE.AI_AVOID).opacity);
  assert.ok(heatPaint(100).opacity <= 0.7);
  assert.equal(ZYNC.orange, "#FF5C00");
});

test("no stop on any ramp is green", () => {
  for (const hex of [...HEAT_RAMP.color, ...TARGET_RAMP.color, ...OUTLINE_RAMP.color]) {
    const [r = 0, g = 0, b = 0] = rgb(hex);
    assert.ok(!(g > r && g > b), `${hex} reads green`);
  }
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
    // Recovered is fully clear; amber appears at FRESH_MAX in one step.
    const limit = fatigue === FATIGUE.FRESH_MAX ? 0.75 : 0.06;
    assert.ok(opacityJump <= limit, `opacity jumps ${opacityJump} at ${fatigue}`);
  }
  assert.ok(distinct.size > 20, `only ${distinct.size} colours`);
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

test("a target pin paints a recovered muscle steel, but fatigue wins", () => {
  assert.equal(heatPaint(0, true).color, BODY_GLASS.frostBright.toLowerCase());
  assert.ok(heatPaint(0, true).opacity > heatPaint(0).opacity + 0.2);
  for (const fatigue of [FATIGUE.FRESH_MAX, FATIGUE.HEATMAP, 75, 100]) {
    assert.equal(heatPaint(fatigue, true).color, heatPaint(fatigue).color, `pin overrides fatigue at ${fatigue}`);
    assert.ok(Math.abs(heatPaint(fatigue, true).opacity - heatPaint(fatigue).opacity) < 1e-9);
  }
});

test("backlit region outlines stay soft (no hard neon strokes)", () => {
  const lum = (hex: string) => {
    const [r = 0, g = 0, b = 0] = rgb(hex);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  assert.equal(heatOutline(0).opacity, 0);
  for (let fatigue = FATIGUE.FRESH_MAX; fatigue <= 100; fatigue += 5) {
    const outline = heatOutline(fatigue);
    assert.ok(outline.opacity > 0 && outline.opacity <= 0.4, `outline too hard at ${fatigue}: ${outline.opacity}`);
    assert.ok(lum(outline.color) > lum(heatSwatch(fatigue)), `outline is lost in the fill at ${fatigue}`);
  }
});

test("the legend dots are the paint the body draws", () => {
  const legend = heatLegend();
  assert.deepEqual(legend.map((row) => row.key), ["fatigued", "recovering", "ready"]);
  assert.equal(legend[0]?.fill, heatSwatch(100));
  assert.equal(legend[1]?.fill, heatSwatch(FATIGUE.FRESH_MAX));
  assert.equal(legend[2]?.fill, heatSwatch(0));
  assert.equal(legend[2]?.fill, mixHex(BODY_GLASS.mid, heatPaint(0).color, heatPaint(0).opacity));
  assert.equal(new Set(legend.map((row) => row.fill)).size, 3);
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

test("picking a muscle from the list turns the body to its best side", () => {
  assert.equal(facingForSelection(["hamstrings"], "front"), "back");
  assert.equal(facingForSelection(["chest"], "back"), "front");
  assert.equal(facingForSelection(["biceps", "triceps"], "front"), "front");
  assert.equal(facingForSelection(["biceps", "triceps"], "back"), "back");
  assert.equal(facingForSelection(["shoulders"], "back"), "back");
  // The front only shows the edge of the lats, so the list turns to the back.
  assert.equal(facingForSelection(["lats"], "front"), "back");
  assert.equal(facingForSelection(null, "back"), "back");
});

test("body model: saved choice, then profile sex, then male", () => {
  assert.equal(resolveBodyModel(null, null), "male");
  assert.equal(resolveBodyModel(null, undefined), "male");
  assert.equal(resolveBodyModel(null, "female"), "female");
  assert.equal(resolveBodyModel("male", "female"), "male");
  assert.equal(resolveBodyModel("female", "male"), "female");
  assert.equal(resolveBodyModel("other", "female"), "female");
  assert.equal(parseBodyModel("female"), "female");
  assert.equal(parseBodyModel("FEMALE"), null);
  assert.equal(parseBodyModel(undefined), null);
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

test("callout copy: listo en X h, solo ligero, listo", async () => {
  assert.equal(calloutReadyLabel({ hoursUntilReady: 18.4, band: "cooked" }), "listo en ~18 h");
  assert.equal(calloutReadyLabel({ hoursUntilReady: 0.4, band: "loaded" }), "listo en <1 h");
  assert.equal(calloutReadyLabel({ hoursUntilReady: 0, band: "recovering" }), "solo ligero");
  assert.equal(calloutReadyLabel({ hoursUntilReady: 0, band: "ready" }), "listo");
  await i18n.changeLanguage("en");
  try {
    assert.equal(calloutReadyLabel({ hoursUntilReady: 18.4, band: "cooked" }), "ready in ~18 h");
    assert.equal(calloutReadyLabel({ hoursUntilReady: 0, band: "ready" }), "ready");
  } finally {
    await i18n.changeLanguage("es");
  }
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
    for (const key of ["legendFatigued", "legendLoaded", "legendRecovering", "legendReady", "legendTarget", "legendA11y", "flip", "pickMuscle", "male", "female", "front", "back", "bodyType", "calloutReady", "calloutLight"]) {
      assert.doesNotMatch(i18n.t(`avatar.${key}`), /avatar\./, key);
    }
  };
  check();
  assert.equal(i18n.t("avatar.summaryCooked", { count: 1 }), "1 cocido");
  assert.deepEqual(
    ["male", "female", "front", "back"].map((key) => i18n.t(`avatar.${key}`)),
    ["Hombre", "Mujer", "Frente", "Espalda"],
  );
  assert.deepEqual(
    ["legendFatigued", "legendLoaded", "legendRecovering", "legendReady"].map((key) => i18n.t(`avatar.${key}`)),
    ["Cocido", "Cargado", "Recuperando", "Listo"],
  );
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

// --- layout ---------------------------------------------------------------

test("body height fits iPhone SE through Pro Max", () => {
  assert.equal(bodyHeightFor(667), 334);
  assert.equal(bodyHeightFor(844), 422);
  assert.equal(bodyHeightFor(956), 478);
  assert.equal(bodyHeightFor(400), 300);
  assert.equal(bodyHeightFor(2000), 500);
});

test("FACE_DRAWN lists exactly the groups each side of the art draws", () => {
  for (const model of ["male", "female"] as const) {
    for (const facing of ["front", "back"] as const) {
      const drawn = visibleMuscles(viewId(model, facing)).sort();
      assert.deepEqual(drawn, [...FACE_DRAWN[facing]].sort(), `${model} ${facing}`);
    }
  }
  const covered = new Set([...FACE_DRAWN.front, ...FACE_DRAWN.back]);
  assert.deepEqual([...covered].sort(), [...MUSCLE_GROUPS].sort());
});

test("FACE_MUSCLES is a best-side subset of what is drawn and covers every group", () => {
  for (const facing of ["front", "back"] as const) {
    for (const muscle of FACE_MUSCLES[facing]) {
      assert.ok(FACE_DRAWN[facing].includes(muscle), `${muscle} is not drawn on the ${facing}`);
    }
  }
  const covered = new Set([...FACE_MUSCLES.front, ...FACE_MUSCLES.back]);
  assert.deepEqual([...covered].sort(), [...MUSCLE_GROUPS].sort());
});

test("the callout card never covers the figure and its leader starts on the muscle", () => {
  const sizes = [
    { name: "iPhone SE", stageWidth: 375 - 32 - 2, stageHeight: bodyHeightFor(667) },
    { name: "iPhone 15", stageWidth: 390 - 32 - 2, stageHeight: bodyHeightFor(844) },
    { name: "Pro Max", stageWidth: 440 - 32 - 2, stageHeight: bodyHeightFor(956) },
  ];
  for (const size of sizes) {
    for (const model of ["male", "female"] as const) {
      for (const facing of ["front", "back"] as const) {
        const box = MINIMAL_BOX;
        const scale = size.stageHeight / box.height;
        const artLeft = (size.stageWidth - box.width * scale) / 2;
        const span = minimalBodySpan(model, facing);
        for (const muscle of FACE_DRAWN[facing]) {
          const anchor = minimalCalloutAnchor(model, facing, [muscle]);
          assert.ok(anchor, `${model} ${facing} ${muscle}`);
          const layout = calloutLayout({
            stageWidth: size.stageWidth,
            stageHeight: size.stageHeight,
            box,
            bodyLeft: span.left,
            bodyRight: span.right,
            anchor,
          });
          assert.ok(layout, size.name);
          const label = `${size.name} ${model} ${facing} ${muscle}`;
          const bodyRight = artLeft + (span.right - box.x) * scale - layout.shift;
          const bodyLeft = artLeft + (span.left - box.x) * scale - layout.shift;
          assert.ok(bodyRight <= layout.cardLeft - 4, `${label}: card covers the body`);
          assert.ok(bodyLeft >= 0, `${label}: body pushed off the stage`);
          assert.ok(layout.cardLeft + CALLOUT.width <= size.stageWidth, `${label}: card off the stage`);
          assert.ok(layout.cardTop >= 0 && layout.cardTop + CALLOUT.height <= size.stageHeight, `${label}: card off the stage`);
          assert.ok(layout.dotX < layout.cardLeft, `${label}: leader runs backwards`);
          assert.ok(layout.dotX > bodyLeft && layout.dotX < bodyRight, `${label}: dot off the body`);
        }
      }
    }
  }
  assert.equal(calloutLayout({ stageWidth: 0, stageHeight: 300, box: { x: 0, y: 0, width: 1, height: 1 }, bodyLeft: 0, bodyRight: 1, anchor: { x: 0, y: 0 } }), null);
});

test("a callout only appears on a side that draws the muscle", () => {
  assert.equal(minimalCalloutAnchor("male", "front", ["glutes"]), null);
  assert.equal(minimalCalloutAnchor("male", "back", ["chest"]), null);
  const arms = minimalCalloutAnchor("male", "back", ["biceps", "triceps"]);
  assert.ok(arms && arms.x > MINIMAL_BOX.width * 0.45, "points at the arm on the viewer's right");
});

test("the body-type choice is saved on the device under a stable key", async () => {
  const { default: AsyncStorage } = await import("@react-native-async-storage/async-storage");
  const { BODY_MODEL_KEY, saveBodyModelChoice } = await import("../src/services/bodyModelStore.ts");
  assert.equal(BODY_MODEL_KEY, "zync.bodyMap.model.v1");
  assert.equal(await AsyncStorage.getItem(BODY_MODEL_KEY), null);
  await saveBodyModelChoice("female");
  assert.equal(await AsyncStorage.getItem(BODY_MODEL_KEY), "female");
  assert.equal(resolveBodyModel(await AsyncStorage.getItem(BODY_MODEL_KEY), "male"), "female");
  await saveBodyModelChoice("male");
  assert.equal(await AsyncStorage.getItem(BODY_MODEL_KEY), "male");
});
