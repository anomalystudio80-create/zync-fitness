import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { PNG } from "pngjs";

import {
  APP_TO_KIT,
  fatigueToKitStatus,
  kitGlowStyle,
  KIT_GROUPS,
  KIT_HIT_PRIORITY,
  KIT_TO_APP,
  type KitGroup,
} from "../src/components/avatar/kit/mapping.ts";
import { kitContentOffset, KIT_ART } from "../src/components/avatar/kit/assets.ts";
import { kitCalloutAnchor, kitBodySpan } from "../src/components/avatar/kit/callout.ts";
import {
  hitKitGroup,
  hitKitMuscle,
  kitGroupSamplePoint,
  kitPolygonsOverlap,
} from "../src/components/avatar/kit/hitTest.ts";
import { MUSCLE_GROUPS } from "../src/lib/muscles.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

function loadMask(sex: string, view: string, group: string): PNG {
  const file = path.join(root, `assets/body-map/kit/${sex}/masks/${view}/${group}.png`);
  return PNG.sync.read(readFileSync(file));
}

/** Count pixels where both masks are lit (luma > thr). */
function maskOverlapPixels(a: PNG, b: PNG, thr = 8): number {
  assert.equal(a.width, b.width);
  assert.equal(a.height, b.height);
  let both = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if (a.data[i]! > thr && b.data[i]! > thr) both += 1;
  }
  return both;
}

test("kit mapping covers every kit group and every app muscle", () => {
  for (const group of KIT_GROUPS) {
    assert.ok(KIT_TO_APP[group], group);
    assert.ok((MUSCLE_GROUPS as readonly string[]).includes(KIT_TO_APP[group]));
  }
  for (const muscle of MUSCLE_GROUPS) {
    assert.ok(APP_TO_KIT[muscle]?.length, muscle);
  }
});

test("glow intensity follows severity (good > moderate > light/blue)", () => {
  const good = kitGlowStyle("good");
  const moderate = kitGlowStyle("moderate");
  const light = kitGlowStyle("light");
  const blue = kitGlowStyle("blue");
  assert.ok(good.opacity > moderate.opacity);
  assert.ok(moderate.opacity > light.opacity);
  assert.ok(moderate.opacity > blue.opacity);
  assert.equal(kitGlowStyle("none").opacity, 0);
});

test("fatigue thresholds map onto kit statuses", () => {
  assert.equal(fatigueToKitStatus(10, false), "none");
  assert.equal(fatigueToKitStatus(10, true), "blue");
  assert.equal(fatigueToKitStatus(40, false), "moderate");
  assert.equal(fatigueToKitStatus(70, false), "good");
});

test("hit priority lists nested muscles before parents", () => {
  assert.ok(KIT_HIT_PRIORITY.indexOf("adductors") < KIT_HIT_PRIORITY.indexOf("quads"));
  assert.ok(KIT_HIT_PRIORITY.indexOf("calves") < KIT_HIT_PRIORITY.indexOf("hamstrings"));
});

test("adjacent leg masks are mutually exclusive (no shared lit pixels)", () => {
  const pairs: Array<[string, string, KitGroup, KitGroup]> = [
    ["male", "front", "quads", "adductors"],
    ["male", "back", "glutes", "hamstrings"],
    ["male", "back", "hamstrings", "calves"],
    ["female", "front", "quads", "adductors"],
    ["female", "back", "glutes", "hamstrings"],
    ["female", "back", "hamstrings", "calves"],
  ];
  for (const [sex, view, a, b] of pairs) {
    const overlap = maskOverlapPixels(loadMask(sex, view, a), loadMask(sex, view, b));
    assert.equal(overlap, 0, `${sex}/${view} ${a}∩${b}`);
  }
});

test("two adjacent active leg muscles paint without mask overlap", () => {
  // Mirrors kit-legs preview: quads+adductors (front) and glutes+hamstrings (back)
  // both lit from fatigue — exclusive masks guarantee no combined wash source.
  const front = maskOverlapPixels(
    loadMask("male", "front", "quads"),
    loadMask("male", "front", "adductors"),
  );
  const back = maskOverlapPixels(
    loadMask("male", "back", "glutes"),
    loadMask("male", "back", "hamstrings"),
  );
  assert.equal(front, 0);
  assert.equal(back, 0);
});

test("exclusive hit priority: adductors beat quads, calves beat hamstrings", () => {
  const add = kitGroupSamplePoint("male", "front", "adductors");
  assert.ok(add);
  assert.equal(hitKitGroup("male", "front", add!.x, add!.y), "adductors");
  assert.equal(hitKitMuscle("male", "front", add!.x, add!.y), "quads"); // maps to app muscle

  const calf = kitGroupSamplePoint("male", "back", "calves");
  assert.ok(calf);
  assert.equal(hitKitGroup("male", "back", calf!.x, calf!.y), "calves");
  assert.equal(hitKitMuscle("male", "back", calf!.x, calf!.y), "calves");

  const quad = kitGroupSamplePoint("male", "front", "quads");
  assert.ok(quad);
  // Quads sample should not resolve to adductors.
  assert.equal(hitKitGroup("male", "front", quad!.x, quad!.y), "quads");
});

test("raw path kiss is allowed; exclusive priority still picks one winner", () => {
  // Paths may touch at edges; soft interior samples should usually be exclusive.
  const overlap = kitPolygonsOverlap("male", "front", "quads", "adductors", 48);
  assert.equal(typeof overlap, "boolean");
  const add = kitGroupSamplePoint("male", "front", "adductors");
  assert.ok(add);
  assert.equal(hitKitGroup("male", "front", add!.x, add!.y), "adductors");
});

test("AnatomyAvatar defaults to kit body map with rollback flag", () => {
  const assets = read("src/components/avatar/kit/assets.ts");
  const web = read("src/components/avatar/AnatomyAvatar.tsx");
  const native = read("src/components/avatar/AnatomyAvatar.native.tsx");
  const stack = read("src/components/avatar/kit/KitImageStack.tsx");
  const skia = read("src/components/avatar/kit/KitSkiaStack.tsx");
  assert.match(assets, /USE_KIT_BODY_MAP = true/);
  assert.match(web, /USE_KIT_BODY_MAP/);
  assert.match(web, /KitImageStack/);
  assert.match(web, /MinimalAnatomyAvatar/);
  assert.match(web, /contentOffset/);
  assert.match(native, /KitSkiaStack/);
  assert.match(native, /contentOffset/);
  assert.doesNotMatch(native, /tintColor/);
  assert.match(stack, /maskImage/);
  assert.match(stack, /mixBlendMode:\s*"screen"|blend="screen"/);
  assert.doesNotMatch(stack, /isolation:\s*"isolate"/);
  assert.doesNotMatch(stack, /tintColor:\s*color/);
  assert.match(skia, /mask\.eval\(p\)\.r/);
});

test("kit content offsets center front/back silhouettes", () => {
  // Front crops sit ~70px right; back ~70px left — offsets cancel that.
  assert.ok(kitContentOffset("male", "front").dx < -40);
  assert.ok(kitContentOffset("male", "back").dx > 40);
  assert.ok(kitContentOffset("female", "front").dx < -40);
  assert.ok(kitContentOffset("female", "back").dx > 40);
});

test("kit callout pins land on chest/quads (not abs/ribs)", () => {
  const chest = kitCalloutAnchor("male", "front", ["chest"]);
  assert.ok(chest);
  // Pecs sit in the upper third of the 853-tall kit canvas.
  assert.ok(chest!.y < KIT_ART.height * 0.42, `chest y=${chest!.y}`);
  assert.ok(chest!.y > KIT_ART.height * 0.18, `chest y=${chest!.y}`);

  const quads = kitCalloutAnchor("male", "front", ["quads"]);
  assert.ok(quads);
  assert.ok(quads!.y > KIT_ART.height * 0.45, `quads y=${quads!.y}`);

  const glutes = kitCalloutAnchor("male", "back", ["glutes"]);
  assert.ok(glutes);
  assert.ok(glutes!.y > KIT_ART.height * 0.35 && glutes!.y < KIT_ART.height * 0.65);

  const stage = read("src/components/avatar/AvatarStage.tsx");
  assert.match(stage, /kitCalloutAnchor/);
  assert.match(stage, /framedKitCalloutLayout/);
});

test("kit body span stays inside the centered art box", () => {
  for (const sex of ["male", "female"] as const) {
    for (const facing of ["front", "back"] as const) {
      const span = kitBodySpan(sex, facing);
      assert.ok(span.left >= 0 && span.right <= KIT_ART.width, `${sex}/${facing}`);
      assert.ok(span.right - span.left > KIT_ART.width * 0.25, `${sex}/${facing} span`);
      // Centered figure: midpoint near canvas center after offset.
      const mid = (span.left + span.right) / 2;
      assert.ok(Math.abs(mid - KIT_ART.width / 2) < 40, `${sex}/${facing} mid=${mid}`);
    }
  }
});

test("kit-legs preview scenario lights quads adductors glutes hamstrings", () => {
  const preview = read("app/body-map-preview.tsx");
  assert.match(preview, /kit-legs/);
  assert.match(preview, /kitLegsStates/);
  assert.match(preview, /out\.quads/);
  assert.match(preview, /out\.glutes/);
  assert.match(preview, /out\.hamstrings/);
});
