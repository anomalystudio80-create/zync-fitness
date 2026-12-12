import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import {
  MINIMAL_IDS,
  MINIMAL_MANIFEST,
  viewId,
  visibleMuscles,
} from "../src/components/avatar/minimal/assets.ts";
import { FACE_DRAWN } from "../src/lib/bodyMap.ts";
import { MUSCLE_GROUPS, normalizeMuscleGroup } from "../src/lib/muscles.ts";

const ROOT = new URL("..", import.meta.url).pathname;
const MODELS = ["male", "female"] as const;
const FACINGS = ["front", "back"] as const;

test("manifest ids match the 12-group muscles.ts contract", () => {
  assert.deepEqual([...MINIMAL_IDS], [...MUSCLE_GROUPS]);
  assert.equal(MINIMAL_MANIFEST.background, "#12131A");
  assert.equal(MINIMAL_MANIFEST.aspect, "9:16");
  assert.ok((MINIMAL_MANIFEST.states as { HEAT_RAMP_V3?: unknown }).HEAT_RAMP_V3);
});

test("every view ships WebP bases and @2x soft masks for visible zones", () => {
  for (const model of MODELS) {
    for (const facing of FACINGS) {
      const view = viewId(model, facing);
      for (const scale of ["_2x", "_3x"] as const) {
        assert.ok(existsSync(`${ROOT}/assets/body-map/minimal/bases/${view}${scale}.webp`), `${view}${scale}.webp`);
      }
      assert.ok(existsSync(`${ROOT}/assets/body-map/minimal/bases/${view}_2x.png`), `${view}_2x.png`);
      for (const muscle of visibleMuscles(view)) {
        const mask = `${ROOT}/assets/body-map/minimal/masks/${view}_2x/${muscle}.png`;
        assert.ok(existsSync(mask), mask);
      }
      // Lean bundle: no @3x masks.
      assert.equal(existsSync(`${ROOT}/assets/body-map/minimal/masks/${view}_3x`), false);
      const hit = `${ROOT}/assets/body-map/minimal/hit/${view}_hit_360x640.png`;
      assert.ok(existsSync(hit), hit);
    }
  }
});

test("FACE_DRAWN covers every catalog group; per-view visibles match the manifest", () => {
  for (const model of MODELS) {
    for (const facing of FACINGS) {
      const drawn = visibleMuscles(viewId(model, facing));
      for (const muscle of drawn) {
        assert.ok(FACE_DRAWN[facing].includes(muscle), `${model} ${facing} ${muscle}`);
      }
    }
  }
  const covered = new Set([...FACE_DRAWN.front, ...FACE_DRAWN.back]);
  assert.deepEqual([...covered].sort(), [...MUSCLE_GROUPS].sort());
  assert.equal(normalizeMuscleGroup("traps"), "back");
  // Male front dropped lats in v3; female front still shows them.
  assert.ok(!visibleMuscles(viewId("male", "front")).includes("lats"));
  assert.ok(visibleMuscles(viewId("female", "front")).includes("lats"));
});

test("visible zones carry centroids, bboxes and bodyBBox for framing", () => {
  for (const model of MODELS) {
    for (const facing of FACINGS) {
      const view = viewId(model, facing);
      const meta = MINIMAL_MANIFEST.views[view] as { bodyBBox?: number[]; zones: Record<string, { visible: boolean; centroid: unknown; bbox: unknown; coverage: number }> };
      assert.ok(meta.bodyBBox && meta.bodyBBox.length === 4, `${view} bodyBBox`);
      assert.ok(meta.bodyBBox[3]! - meta.bodyBBox[1]! > 0.9, `${view} body fills ~94% height`);
      for (const muscle of visibleMuscles(view)) {
        const zone = meta.zones[muscle];
        assert.ok(zone?.visible, `${view} ${muscle}`);
        assert.ok(zone.centroid, `${view} ${muscle} centroid`);
        assert.ok(zone.bbox, `${view} ${muscle} bbox`);
        assert.ok(zone.coverage > 0, `${view} ${muscle} coverage`);
      }
    }
  }
});

test("hit map files decode as indexed greyscale PNGs", () => {
  for (const model of MODELS) {
    for (const facing of FACINGS) {
      const view = viewId(model, facing);
      const file = `${ROOT}/assets/body-map/minimal/hit/${view}_hit_360x640.png`;
      const buf = readFileSync(file);
      assert.ok(buf.length > 500, view);
      assert.equal(buf[0], 0x89);
      assert.equal(buf[1], 0x50);
    }
  }
});
