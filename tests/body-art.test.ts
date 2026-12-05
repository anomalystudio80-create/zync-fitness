import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { BODY_ART } from "../src/components/avatar/art/bodyArt.generated.ts";
import { buildBodyArt, pieceOutline, silhouetteOutline } from "../src/components/avatar/art/build.ts";
import {
  closedShape,
  distanceToPolygon,
  fiberSegments,
  pointInPolygon,
  polygonArea,
  type Pt,
} from "../src/components/avatar/art/geometry.ts";
import { faceFibers, muscleLayers } from "../src/components/avatar/art/index.ts";
import { artViewBox, faceToSvg } from "../src/components/avatar/art/svg.ts";
import { MUSCLE_GROUPS, normalizeMuscleGroup } from "../src/lib/muscles.ts";

const MODELS = ["male", "female"] as const;
const FACINGS = ["front", "back"] as const;
const FACES = MODELS.flatMap((model) => FACINGS.map((facing) => ({ model, facing, face: BODY_ART[model][facing] })));

const numbers = (d: string) => (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);

test("the generated art is in sync with the hand-authored rig", () => {
  assert.deepEqual(BODY_ART, JSON.parse(JSON.stringify(buildBodyArt())), "run `npm run build:body-art`");
});

test("every muscle piece is its own closed path with a stable, unique id", () => {
  for (const { model, facing, face } of FACES) {
    const ids = face.pieces.map((piece) => piece.id);
    assert.equal(new Set(ids).size, ids.length, `${model} ${facing} repeats an id`);
    for (const piece of face.pieces) {
      assert.match(piece.id, /^[a-z]+(?:-[a-z0-9]+)*-[lr]$/, piece.id);
      assert.ok(piece.id.endsWith(`-${piece.side}`));
      assert.ok((MUSCLE_GROUPS as readonly string[]).includes(piece.muscle), `${piece.id} → ${piece.muscle}`);
      assert.match(piece.d, /^M[^MZ]+Z$/, `${piece.id} is not one closed subpath`);
      assert.ok(piece.area > 60, `${piece.id} is a sliver`);
    }
  }
  // Male and female share ids, so a selection survives the body toggle.
  for (const facing of FACINGS) {
    assert.deepEqual(
      BODY_ART.female[facing].pieces.map((piece) => `${piece.id}:${piece.muscle}`),
      BODY_ART.male[facing].pieces.map((piece) => `${piece.id}:${piece.muscle}`),
    );
  }
});

test("the named anatomy is all there, mapped onto the catalog ids", () => {
  const groupOf = (facing: (typeof FACINGS)[number], name: string) =>
    BODY_ART.male[facing].pieces.find((piece) => piece.id === `${name}-l`)?.muscle;
  const front = {
    pectoral: "chest",
    "deltoid-front": "shoulders",
    "deltoid-side": "shoulders",
    biceps: "biceps",
    "forearm-flexors": "forearms",
    "forearm-extensors": "forearms",
    "abs-1": "core",
    "abs-4": "core",
    oblique: "core",
    "serratus-1": "core",
    "rectus-femoris": "quads",
    "vastus-lateralis": "quads",
    "vastus-medialis": "quads",
    adductor: "quads",
    tibialis: "calves",
    "gastrocnemius-medial": "calves",
  };
  const back = {
    trapezius: "back",
    infraspinatus: "back",
    "teres-major": "back",
    "deltoid-rear": "shoulders",
    latissimus: "lats",
    "triceps-long": "triceps",
    "triceps-lateral": "triceps",
    erector: "core",
    "gluteus-maximus": "glutes",
    "gluteus-medius": "glutes",
    "hamstring-inner": "hamstrings",
    "hamstring-outer": "hamstrings",
    "gastrocnemius-lateral": "calves",
    soleus: "calves",
  };
  for (const [name, muscle] of Object.entries(front)) assert.equal(groupOf("front", name), muscle, `front ${name}`);
  for (const [name, muscle] of Object.entries(back)) assert.equal(groupOf("back", name), muscle, `back ${name}`);
  // Same folding the coach and the exercise catalog use.
  assert.equal(normalizeMuscleGroup("traps"), "back");
  assert.equal(normalizeMuscleGroup("obliques"), "core");
  assert.equal(normalizeMuscleGroup("lower back"), "core");
});

test("left and right are exact mirrors", () => {
  for (const { model, facing, face } of FACES) {
    const axis = face.width / 2;
    for (const left of face.pieces.filter((piece) => piece.side === "l")) {
      const right = face.pieces.find((piece) => piece.id === `${left.id.slice(0, -1)}r`);
      assert.ok(right, `${model} ${facing} ${left.id} has no right side`);
      assert.equal(right.muscle, left.muscle);
      assert.equal(right.area, left.area, left.id);
      assert.ok(Math.abs(right.cx - (2 * axis - left.cx)) <= 0.11, `${left.id} centre`);
      assert.equal(right.cy, left.cy);
      const mine = pieceOutline(model, facing, left.id);
      const theirs = pieceOutline(model, facing, right.id);
      assert.equal(mine.length, theirs.length);
      for (const point of mine) {
        assert.ok(distanceToPolygon([2 * axis - point[0], point[1]], theirs) < 1e-6, `${model} ${facing} ${left.id}`);
      }
    }
  }
});

test("muscles stay inside the body and never overlap, so colour cannot bleed", () => {
  for (const { model, facing, face } of FACES) {
    const body = silhouetteOutline(model, facing);
    const outlines = face.pieces.map((piece) => ({ id: piece.id, polygon: pieceOutline(model, facing, piece.id) }));
    for (const { id, polygon } of outlines) {
      assert.ok(polygon.length > 12, id);
      for (const point of polygon) {
        assert.ok(pointInPolygon(point, body), `${model} ${facing} ${id} leaves the body`);
        assert.ok(distanceToPolygon(point, body) >= 0.5, `${model} ${facing} ${id} touches the rim`);
      }
    }
    for (let i = 0; i < outlines.length; i += 1) {
      for (let j = i + 1; j < outlines.length; j += 1) {
        const a = outlines[i] as (typeof outlines)[number];
        const b = outlines[j] as (typeof outlines)[number];
        const overlap =
          a.polygon.some((point) => pointInPolygon(point, b.polygon)) ||
          b.polygon.some((point) => pointInPolygon(point, a.polygon));
        assert.ok(!overlap, `${model} ${facing}: ${a.id} overlaps ${b.id}`);
      }
    }
  }
});

test("each piece's callout point and fiber lines sit inside its own outline", () => {
  for (const { model, facing, face } of FACES) {
    for (const piece of face.pieces) {
      const polygon = pieceOutline(model, facing, piece.id);
      assert.ok(pointInPolygon([piece.cx, piece.cy], polygon), `${model} ${facing} ${piece.id} anchor`);
      assert.ok(Math.abs(polygonArea(polygon) - piece.area) < 1);
      const fibers = numbers(piece.fibers);
      assert.ok(fibers.length >= 4, `${piece.id} has no fiber texture`);
      for (let i = 0; i < fibers.length; i += 2) {
        const point: Pt = [fibers[i] ?? 0, fibers[i + 1] ?? 0];
        assert.ok(pointInPolygon(point, polygon), `${model} ${facing} ${piece.id} fiber leaves the muscle`);
      }
    }
  }
});

test("the female model has narrower shoulders, a narrower waist and wider hips", () => {
  const widthAt = (model: (typeof MODELS)[number], y: number) => {
    const body = silhouetteOutline(model, "front").filter((point) => Math.abs(point[1] - y) < 4 && point[0] > 200);
    assert.ok(body.length > 0, `no outline near y=${y}`);
    return Math.max(...body.map((point) => point[0])) - 200;
  };
  const hipAt = (model: (typeof MODELS)[number]) => {
    const glute = BODY_ART[model].back.pieces.find((piece) => piece.id === "gluteus-maximus-r");
    assert.ok(glute);
    return glute.box[2] - 200;
  };
  assert.ok(widthAt("female", 232) < widthAt("male", 232) * 0.9, "shoulders");
  assert.ok(hipAt("female") > hipAt("male") * 1.04, "hips");
  const ratio = (model: (typeof MODELS)[number]) => hipAt(model) / widthAt(model, 232);
  assert.ok(ratio("female") > ratio("male") * 1.18, "hip-to-shoulder ratio");
  // Same height and the same joints, so both models share the stage layout.
  assert.equal(BODY_ART.female.front.bounds[1], BODY_ART.male.front.bounds[1]);
  assert.equal(BODY_ART.female.front.bounds[3], BODY_ART.male.front.bounds[3]);
  assert.deepEqual(artViewBox(BODY_ART.female.back), artViewBox(BODY_ART.male.front));
});

test("each group paints with one path made of exactly its own pieces", () => {
  for (const { face } of FACES) {
    const layers = muscleLayers(face);
    assert.equal(muscleLayers(face), layers, "cached");
    assert.ok(layers.length <= 10);
    assert.equal(layers.reduce((sum, layer) => sum + layer.pieces.length, 0), face.pieces.length);
    for (const layer of layers) {
      assert.ok(layer.pieces.every((piece) => piece.muscle === layer.muscle));
      assert.equal(layer.d, layer.pieces.map((piece) => piece.d).join(""));
      assert.equal((layer.d.match(/Z/g) ?? []).length, layer.pieces.length);
    }
    assert.equal(faceFibers(face), face.pieces.map((piece) => piece.fibers).join(""));
  }
});

test("smoothing keeps flagged corners sharp and fibers clipped to the shape", () => {
  const square = closedShape([[0, 0, 1], [40, 0, 1], [40, 40, 1], [0, 40, 1]]);
  assert.ok(Math.abs(polygonArea(square.polygon) - 1600) < 1);
  const round = closedShape([[0, 0], [40, 0], [40, 40], [0, 40]]);
  assert.ok(polygonArea(round.polygon) > 1600, "unflagged anchors bulge into curves");
  const lines = fiberSegments(square.polygon, { angle: 90, gap: 8 });
  assert.ok(lines.length >= 3);
  for (const [a, b] of lines) {
    for (const point of [a, b]) {
      assert.ok(pointInPolygon(point, square.polygon));
      assert.ok(distanceToPolygon(point, square.polygon) >= 2);
    }
  }
});

test("standalone SVG exports match the art and carry a stable id per muscle", () => {
  for (const { model, facing, face } of FACES) {
    const file = readFileSync(new URL(`../design/body-map/${model}-${facing}.svg`, import.meta.url), "utf8");
    assert.equal(file, `${faceToSvg(face, { title: `Zync body map: ${model} ${facing}` })}\n`, "run `npm run build:body-art`");
    assert.match(file, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    for (const piece of face.pieces) {
      assert.ok(file.includes(`id="${piece.id}" data-muscle="${piece.muscle}"`), `${model} ${facing} ${piece.id}`);
    }
    assert.ok(!/<image|data:image|<filter/.test(file), "vector only: no raster, no blur filter");
  }
});
