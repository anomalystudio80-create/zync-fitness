import assert from "node:assert/strict";
import { test } from "node:test";

import { MINIMAL_IDS, MINIMAL_MANIFEST, viewId } from "../src/components/avatar/minimal/assets.ts";
import {
  MINIMAL_BOX,
  framedCalloutLayout,
  minimalBodySpan,
  minimalCalloutAnchor,
} from "../src/components/avatar/minimal/callout.ts";
import { HIT_MAPS } from "../src/components/avatar/minimal/hitMaps.generated.ts";
import { hitMapBytes, hitTestBBox, hitTestMinimal } from "../src/components/avatar/minimal/hitTest.ts";
import {
  LEGEND_SWATCHES,
  TARGET_STEEL,
  muscleTint,
} from "../src/components/avatar/minimal/stateColor.ts";
import { FACE_DRAWN, recoveryBand } from "../src/lib/bodyMap.ts";
import { FATIGUE } from "../src/lib/fatigue.ts";
import { BODY_GLASS, HEAT_RAMP_V3, bodyMapPaint, heatPaint } from "../src/lib/heat.ts";
import { MUSCLE_GROUPS } from "../src/lib/muscles.ts";

test("hit map RLE decodes to 360×640 greyscale", () => {
  for (const view of ["male_front", "male_back", "female_front", "female_back"] as const) {
    assert.equal(HIT_MAPS[view].encoding, "rle");
    const bytes = hitMapBytes(view);
    assert.equal(bytes.length, 360 * 640, view);
  }
});

test("hit-test maps pixel index → muscles.ts id", () => {
  const chest = MINIMAL_MANIFEST.views.male_front.zones.chest.centroid as [number, number];
  const core = MINIMAL_MANIFEST.views.male_front.zones.core.centroid as [number, number];
  const shoulders = MINIMAL_MANIFEST.views.male_front.zones.shoulders.centroidImageRight as [number, number];
  const glutes = MINIMAL_MANIFEST.views.male_back.zones.glutes.centroidImageRight as [number, number];
  const probes = [
    { view: "male_front" as const, u: chest[0], v: chest[1], expect: "chest" },
    { view: "male_front" as const, u: core[0], v: core[1], expect: "core" },
    { view: "male_front" as const, u: shoulders[0], v: shoulders[1], expect: "shoulders" },
    { view: "male_back" as const, u: glutes[0], v: glutes[1], expect: "glutes" },
    { view: "male_front" as const, u: 0.02, v: 0.02, expect: null },
  ];
  for (const probe of probes) {
    const hit = hitTestMinimal(probe.view, probe.u, probe.v);
    if (probe.expect === null) {
      assert.equal(hit, null, `${probe.view} ${probe.u},${probe.v}`);
    } else {
      assert.equal(hit, probe.expect, `${probe.view} → ${hit}`);
      assert.ok((MUSCLE_GROUPS as readonly string[]).includes(hit!));
      assert.ok(MINIMAL_IDS.includes(hit as (typeof MINIMAL_IDS)[number]));
    }
  }
});

test("bbox fallback hits visible groups", () => {
  // Chest centroid overlaps the larger core bbox; probe near the top of chest.
  const chestBox = MINIMAL_MANIFEST.views.male_front.zones.chest.bbox as [number, number, number, number];
  const chestProbeU = (chestBox[0] + chestBox[2]) / 2;
  const chestProbeV = chestBox[1] + 0.02;
  assert.equal(hitTestBBox("male_front", chestProbeU, chestProbeV), "chest");
  // Upper glutes sit between lats (above) and hamstrings (below) bbox overlap.
  assert.equal(hitTestBBox("male_back", 0.55, 0.49), "glutes");
  assert.equal(hitTestBBox("male_front", 0.01, 0.01), null);
});

test("state-to-color: HEAT_RAMP_V3 recovering is subtle; cooked pulses; targeted steel", () => {
  assert.equal(muscleTint(0, false).paint, null);
  assert.equal(muscleTint(FATIGUE.FRESH_MAX, false).band, "ready");
  const targeted = muscleTint(10, true);
  assert.equal(targeted.paint?.color, TARGET_STEEL);
  assert.equal(targeted.paint?.opacity, 0.3);

  const recovering = muscleTint(FATIGUE.FRESH_MAX + 1, false);
  assert.equal(recovering.band, "recovering");
  assert.ok(recovering.paint && recovering.paint.opacity <= 0.25);
  assert.ok(recovering.paint.opacity >= 0.18);
  assert.equal(recovering.paint.color, bodyMapPaint(FATIGUE.FRESH_MAX + 1)?.color);
  // Body-map recovering is softer than the shared UI HEAT_RAMP.
  assert.ok(recovering.paint.opacity < heatPaint(FATIGUE.FRESH_MAX + 1).opacity);

  const loaded = muscleTint(FATIGUE.HEATMAP + 1, false);
  assert.equal(loaded.band, "loaded");
  assert.equal(loaded.pulse, false);

  const cooked = muscleTint(FATIGUE.AI_AVOID + 1, true);
  assert.equal(cooked.band, "cooked");
  assert.equal(cooked.pulse, true);
  assert.equal(cooked.targeted, false);
  assert.ok(cooked.paint && cooked.paint.opacity >= 0.66);

  assert.equal(LEGEND_SWATCHES.targeted, TARGET_STEEL);
  assert.equal(LEGEND_SWATCHES.ready, BODY_GLASS.mid);
  assert.equal(recoveryBand(55), "loaded");
  assert.equal(HEAT_RAMP_V3.opacity[2], 0.18);
});

test("minimal callout anchors sit on visible muscles only", () => {
  assert.equal(minimalCalloutAnchor("male", "front", ["glutes"]), null);
  assert.equal(minimalCalloutAnchor("male", "back", ["chest"]), null);
  const arms = minimalCalloutAnchor("male", "back", ["biceps", "triceps"]);
  assert.ok(arms && arms.x > MINIMAL_BOX.width * 0.45, "points at viewer's-right arm");
  const span = minimalBodySpan("female", "front");
  assert.ok(span.right > span.left);
});

test("framed callout layout never covers the v3 figure", () => {
  const stageWidth = 390 - 32 - 2;
  const stageHeight = 422;
  for (const facing of ["front", "back"] as const) {
    for (const muscle of FACE_DRAWN[facing]) {
      // Skip muscles not drawn on male for this facing.
      const anchor = minimalCalloutAnchor("male", facing, [muscle]);
      if (!anchor) continue;
      const layout = framedCalloutLayout({
        stageWidth,
        stageHeight,
        model: "male",
        facing,
        anchor,
      });
      assert.ok(layout, `${facing} ${muscle}`);
      assert.ok(layout!.dotX < layout!.cardLeft, `${facing} ${muscle}`);
      assert.ok(layout!.cardLeft + 112 <= stageWidth);
    }
  }
  assert.equal(
    framedCalloutLayout({ stageWidth: 0, stageHeight: 300, model: "male", facing: "front", anchor: { x: 0, y: 0 } }),
    null,
  );
});

test("view ids stay stable across v3", () => {
  assert.equal(viewId("female", "back"), "female_back");
  assert.deepEqual([...MINIMAL_IDS], [...MUSCLE_GROUPS]);
});
