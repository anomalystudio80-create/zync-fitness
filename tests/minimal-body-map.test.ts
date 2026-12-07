import assert from "node:assert/strict";
import { test } from "node:test";

import { MINIMAL_IDS } from "../src/components/avatar/minimal/assets.ts";
import {
  MINIMAL_BOX,
  minimalBodySpan,
  minimalCalloutAnchor,
} from "../src/components/avatar/minimal/callout.ts";
import { hitMapBytes, hitTestBBox, hitTestMinimal } from "../src/components/avatar/minimal/hitTest.ts";
import {
  LEGEND_SWATCHES,
  TARGET_STEEL,
  muscleTint,
} from "../src/components/avatar/minimal/stateColor.ts";
import { calloutLayout, FACE_DRAWN, recoveryBand } from "../src/lib/bodyMap.ts";
import { FATIGUE } from "../src/lib/fatigue.ts";
import { BODY_GLASS, heatPaint } from "../src/lib/heat.ts";
import { MUSCLE_GROUPS } from "../src/lib/muscles.ts";

test("hit map bytes decode to 360×640 greyscale", () => {
  for (const view of ["male_front", "male_back", "female_front", "female_back"] as const) {
    const bytes = hitMapBytes(view);
    assert.equal(bytes.length, 360 * 640, view);
  }
});

test("hit-test maps pixel index → muscles.ts id", () => {
  // Prefer image-right centroids — mid-body averages can sit on a neighbour zone.
  const probes: Array<{ view: "male_front" | "male_back"; u: number; v: number; expect: string | null }> = [
    { view: "male_front", u: 0.4995, v: 0.307, expect: "chest" },
    { view: "male_front", u: 0.4995, v: 0.3949, expect: "core" },
    { view: "male_front", u: 0.712, v: 0.2567, expect: "shoulders" },
    { view: "male_back", u: 0.5772, v: 0.5074, expect: "glutes" },
    { view: "male_front", u: 0.02, v: 0.02, expect: null },
  ];
  for (const probe of probes) {
    const hit = hitTestMinimal(probe.view, probe.u, probe.v);
    if (probe.expect === null) {
      assert.equal(hit, null, `${probe.view} ${probe.u},${probe.v}`);
    } else {
      assert.equal(hit, probe.expect, `${probe.view} ${probe.u},${probe.v} → ${hit}`);
      assert.ok((MUSCLE_GROUPS as readonly string[]).includes(hit!), hit!);
      assert.ok(MINIMAL_IDS.includes(hit as (typeof MINIMAL_IDS)[number]));
    }
  }
});

test("bbox fallback hits the same visible groups", () => {
  assert.equal(hitTestBBox("male_front", 0.4995, 0.307), "chest");
  // Mid-glute, below the lats bbox and above hamstrings.
  assert.equal(hitTestBBox("male_back", 0.5, 0.49), "glutes");
  assert.equal(hitTestBBox("male_front", 0.01, 0.01), null);
});

test("state-to-color: ready / recovering / loaded / cooked / targeted", () => {
  assert.equal(muscleTint(0, false).paint, null);
  assert.equal(muscleTint(FATIGUE.FRESH_MAX, false).band, "ready");
  assert.equal(muscleTint(10, true).paint?.color, TARGET_STEEL);
  assert.equal(muscleTint(10, true).paint?.opacity, 0.28);

  const recovering = muscleTint(FATIGUE.FRESH_MAX + 1, false);
  assert.equal(recovering.band, "recovering");
  assert.equal(recovering.paint?.color, heatPaint(FATIGUE.FRESH_MAX + 1).color);

  const loaded = muscleTint(FATIGUE.HEATMAP + 1, false);
  assert.equal(loaded.band, "loaded");
  assert.equal(loaded.pulse, false);

  const cooked = muscleTint(FATIGUE.AI_AVOID + 1, true);
  assert.equal(cooked.band, "cooked");
  assert.equal(cooked.pulse, true);
  assert.equal(cooked.targeted, false); // fatigue wins over the pin
  assert.equal(cooked.paint?.color, heatPaint(FATIGUE.AI_AVOID + 1).color);

  assert.equal(LEGEND_SWATCHES.targeted, TARGET_STEEL);
  assert.equal(LEGEND_SWATCHES.ready, BODY_GLASS.mid);
  assert.equal(recoveryBand(55), "loaded");
});

test("minimal callout anchors sit on visible muscles only", () => {
  assert.equal(minimalCalloutAnchor("male", "front", ["glutes"]), null);
  assert.equal(minimalCalloutAnchor("male", "back", ["chest"]), null);
  const arms = minimalCalloutAnchor("male", "back", ["biceps", "triceps"]);
  assert.ok(arms && arms.x > MINIMAL_BOX.width * 0.45, "points at viewer's-right arm");
  const span = minimalBodySpan("female", "front");
  assert.ok(span.right > span.left);
});

test("callout layout never covers the minimal figure", () => {
  const stageWidth = 390 - 32 - 2;
  const stageHeight = 422;
  for (const facing of ["front", "back"] as const) {
    for (const muscle of FACE_DRAWN[facing]) {
      const anchor = minimalCalloutAnchor("male", facing, [muscle]);
      assert.ok(anchor, muscle);
      const span = minimalBodySpan("male", facing);
      const layout = calloutLayout({
        stageWidth,
        stageHeight,
        box: MINIMAL_BOX,
        bodyLeft: span.left,
        bodyRight: span.right,
        anchor,
      });
      assert.ok(layout);
      const scale = stageHeight / MINIMAL_BOX.height;
      const artLeft = (stageWidth - MINIMAL_BOX.width * scale) / 2;
      const bodyRight = artLeft + span.right * scale - layout!.shift;
      assert.ok(bodyRight <= layout!.cardLeft - 4, `${facing} ${muscle}`);
      assert.ok(layout!.dotX < layout!.cardLeft);
    }
  }
});
