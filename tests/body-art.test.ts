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
const SCALES = ["_2x", "_3x"] as const;

test("manifest ids match the 12-group muscles.ts contract", () => {
  assert.deepEqual([...MINIMAL_IDS], [...MUSCLE_GROUPS]);
  assert.equal(MINIMAL_MANIFEST.background, "#12131A");
  assert.equal(MINIMAL_MANIFEST.aspect, "9:16");
});

test("every view ships WebP bases and soft masks for visible zones", () => {
  for (const model of MODELS) {
    for (const facing of FACINGS) {
      const view = viewId(model, facing);
      for (const scale of SCALES) {
        const base = `${ROOT}/assets/body-map/minimal/bases/${view}${scale}.webp`;
        assert.ok(existsSync(base), base);
        for (const muscle of visibleMuscles(view)) {
          const mask = `${ROOT}/assets/body-map/minimal/masks/${view}${scale}/${muscle}.png`;
          assert.ok(existsSync(mask), mask);
        }
      }
      const hit = `${ROOT}/assets/body-map/minimal/hit/${view}_hit_360x640.png`;
      assert.ok(existsSync(hit), hit);
    }
  }
});

test("FACE_DRAWN matches manifest.visible for each facing", () => {
  for (const facing of FACINGS) {
    const drawn = visibleMuscles(viewId("male", facing)).sort();
    assert.deepEqual(drawn, [...FACE_DRAWN[facing]].sort(), facing);
    assert.deepEqual(
      visibleMuscles(viewId("female", facing)).sort(),
      drawn,
      `female ${facing}`,
    );
  }
  const covered = new Set([...FACE_DRAWN.front, ...FACE_DRAWN.back]);
  assert.deepEqual([...covered].sort(), [...MUSCLE_GROUPS].sort());
  assert.equal(normalizeMuscleGroup("traps"), "back");
  assert.equal(normalizeMuscleGroup("obliques"), "core");
});

test("visible zones carry centroids and bboxes for callouts", () => {
  for (const model of MODELS) {
    for (const facing of FACINGS) {
      const view = viewId(model, facing);
      const zones = MINIMAL_MANIFEST.views[view].zones;
      for (const muscle of FACE_DRAWN[facing]) {
        const zone = zones[muscle];
        assert.ok(zone?.visible, `${view} ${muscle}`);
        assert.ok(zone.centroid, `${view} ${muscle} centroid`);
        assert.ok(zone.centroidImageRight, `${view} ${muscle} centroidImageRight`);
        assert.ok(zone.bbox, `${view} ${muscle} bbox`);
        assert.ok(zone.coverage > 0, `${view} ${muscle} coverage`);
      }
    }
  }
});

test("lean bases ship WebP for all scales plus @2x PNG for web Image fallback", () => {
  for (const model of MODELS) {
    for (const facing of FACINGS) {
      const view = viewId(model, facing);
      for (const scale of SCALES) {
        assert.ok(existsSync(`${ROOT}/assets/body-map/minimal/bases/${view}${scale}.webp`), `${view}${scale}.webp`);
      }
      assert.ok(existsSync(`${ROOT}/assets/body-map/minimal/bases/${view}_2x.png`), `${view}_2x.png`);
      assert.equal(existsSync(`${ROOT}/assets/body-map/minimal/bases/${view}_3x.png`), false);
    }
  }
  const sample = MINIMAL_MANIFEST.views.male_front.bases["@2x"] as { webp?: string };
  assert.ok(sample.webp?.endsWith(".webp"));
});

test("hit map files decode as indexed greyscale PNGs", () => {
  for (const model of MODELS) {
    for (const facing of FACINGS) {
      const view = viewId(model, facing);
      const file = `${ROOT}/assets/body-map/minimal/hit/${view}_hit_360x640.png`;
      const buf = readFileSync(file);
      assert.ok(buf.length > 1000, view);
      assert.equal(buf[0], 0x89);
      assert.equal(buf[1], 0x50); // P
      assert.equal(buf[2], 0x4e); // N
      assert.equal(buf[3], 0x47); // G
    }
  }
});
