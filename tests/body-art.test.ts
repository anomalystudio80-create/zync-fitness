import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { BODY_ART } from "../src/components/avatar/art/bodyArt.generated.ts";
import { buildBodyArt, loadMask, pieceOutline, silhouetteOutline } from "../src/components/avatar/art/build.ts";
import { pointInPolygon, polygonArea } from "../src/components/avatar/art/geometry.ts";
import { glowOf, pointsOf } from "../src/components/avatar/art/backlit.ts";
import { faceFibers, muscleLayers } from "../src/components/avatar/art/index.ts";
import { artViewBox, faceToSvg } from "../src/components/avatar/art/svg.ts";
import { FACE_DRAWN } from "../src/lib/bodyMap.ts";
import { MUSCLE_GROUPS, normalizeMuscleGroup, type MuscleGroup } from "../src/lib/muscles.ts";

const MODELS = ["male", "female"] as const;
const FACINGS = ["front", "back"] as const;
const FACES = MODELS.flatMap((model) => FACINGS.map((facing) => ({ model, facing, face: BODY_ART[model][facing] })));
const ROOT = new URL("..", import.meta.url).pathname;

test("the generated art is in sync with the backlit silhouette + region JSON", () => {
  assert.deepEqual(BODY_ART, JSON.parse(JSON.stringify(buildBodyArt(ROOT))), "run `npm run build:body-art`");
});

test("every region piece is its own closed path with a stable, unique id", () => {
  for (const { model, facing, face } of FACES) {
    const ids = face.pieces.map((piece) => piece.id);
    assert.equal(new Set(ids).size, ids.length, `${model} ${facing} repeats an id`);
    for (const piece of face.pieces) {
      assert.match(piece.id, /^[a-z]+(?:-[a-z0-9]+)*-[lr]$/, piece.id);
      assert.ok(piece.id.endsWith(`-${piece.side}`));
      assert.ok((MUSCLE_GROUPS as readonly string[]).includes(piece.muscle), `${piece.id} → ${piece.muscle}`);
      assert.match(piece.d, /^M[^MZ]+Z$/, `${piece.id} is not one closed subpath`);
      assert.ok(piece.area > 60, `${piece.id} is a sliver`);
      assert.equal(piece.fibers, "", "backlit regions carry no fiber strokes");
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

test("region ellipses map onto the 12 catalog muscle ids", () => {
  const frontMuscles = new Set(BODY_ART.male.front.pieces.map((piece) => piece.muscle));
  const backMuscles = new Set(BODY_ART.male.back.pieces.map((piece) => piece.muscle));
  for (const muscle of FACE_DRAWN.front) assert.ok(frontMuscles.has(muscle), `front missing ${muscle}`);
  for (const muscle of FACE_DRAWN.back) assert.ok(backMuscles.has(muscle), `back missing ${muscle}`);
  assert.equal(normalizeMuscleGroup("traps"), "back");
  assert.equal(normalizeMuscleGroup("obliques"), "core");
  assert.equal(normalizeMuscleGroup("lower back"), "core");
  assert.equal(normalizeMuscleGroup("adductors"), null);
});

test("region / hit-area mapping: every FACE_DRAWN group has glow pieces and a hit path", () => {
  for (const model of MODELS) {
    for (const facing of FACINGS) {
      const face = BODY_ART[model][facing];
      const layers = muscleLayers(face);
      const drawn = layers.map((layer) => layer.muscle).sort();
      assert.deepEqual(drawn, [...FACE_DRAWN[facing]].sort(), `${model} ${facing}`);
      for (const layer of layers) {
        assert.ok(layer.d.includes("Z"), `${layer.muscle} hit path`);
        assert.ok(layer.area > 200, `${layer.muscle} area`);
        assert.equal(layer.d, layer.pieces.map((piece) => piece.d).join(""));
        assert.ok(layer.pieces.length >= 2, `${layer.muscle} needs L+R`);
        for (const piece of layer.pieces) {
          const polygon = pointsOf(piece.d);
          assert.ok(pointInPolygon([piece.cx, piece.cy], polygon), `${model} ${facing} ${piece.id} centroid miss`);
          const glow = glowOf(piece);
          assert.ok(glow.rx >= 8 && glow.ry >= 8, `${piece.id} glow too small`);
        }
      }
    }
  }
  const covered = new Set([...FACE_DRAWN.front, ...FACE_DRAWN.back]);
  for (const muscle of MUSCLE_GROUPS) assert.ok(covered.has(muscle), muscle);
});

test("backlit region JSON matches generated pieces and stays near the silhouette", () => {
  for (const model of MODELS) {
    for (const facing of FACINGS) {
      const doc = loadMask(model, facing, ROOT);
      const face = BODY_ART[model][facing];
      assert.equal(doc.width, 720);
      assert.equal(doc.height, 1280);
      assert.equal(Object.keys(doc.regions).sort().join(), [...FACE_DRAWN[facing]].sort().join());
      const body = silhouetteOutline(model, facing);
      assert.ok(body.length > 20, `${model} ${facing} silhouette`);
      for (const piece of face.pieces) {
        const polygon = pieceOutline(model, facing, piece.id);
        assert.ok(polygon.length >= 3, piece.id);
        assert.ok(pointInPolygon([piece.cx, piece.cy], body), `${model} ${facing} ${piece.id} leaves the body`);
        assert.ok(Math.abs(polygonArea(polygon) - piece.area) < piece.area * 0.35 + 40, piece.id);
      }
    }
  }
});

test("left and right counterparts share a muscle id and similar area", () => {
  for (const { model, facing, face } of FACES) {
    for (const left of face.pieces.filter((piece) => piece.side === "l")) {
      const right = face.pieces.find((piece) => piece.id === `${left.id.slice(0, -1)}r`);
      assert.ok(right, `${model} ${facing} ${left.id} has no right side`);
      assert.equal(right.muscle, left.muscle);
      const ratio = right.area / Math.max(1, left.area);
      assert.ok(ratio > 0.55 && ratio < 1.8, `${left.id} area skew ${ratio}`);
    }
  }
});

test("each group paints with one path made of exactly its own pieces", () => {
  for (const { face } of FACES) {
    const layers = muscleLayers(face);
    assert.equal(muscleLayers(face), layers, "cached");
    assert.ok(layers.length <= 10);
    assert.equal(layers.reduce((sum, layer) => sum + layer.pieces.length, 0), face.pieces.length);
    for (const layer of layers) {
      assert.ok(layer.pieces.every((piece) => piece.muscle === layer.muscle));
      assert.equal((layer.d.match(/Z/g) ?? []).length, layer.pieces.length);
    }
    assert.equal(faceFibers(face), "");
  }
});

test("standalone SVG exports match the art and carry a stable id per region", () => {
  for (const { model, facing, face } of FACES) {
    const file = readFileSync(new URL(`../design/body-map/${model}-${facing}.svg`, import.meta.url), "utf8");
    assert.equal(file, `${faceToSvg(face, { title: `Zync body map: ${model} ${facing}`, backlit: true })}\n`, "run `npm run build:body-art`");
    assert.match(file, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    for (const piece of face.pieces) {
      assert.ok(file.includes(`id="${piece.id}" data-muscle="${piece.muscle}"`), `${model} ${facing} ${piece.id}`);
    }
    assert.ok(!/<image|data:image|<filter/.test(file), "export stays vector");
    assert.deepEqual(artViewBox(face).width, face.width);
  }
});

test("hit-area mapping folds soft regions onto the 12 catalog groups", () => {
  const hits: Array<[string, MuscleGroup]> = [
    ["shoulders-l", "shoulders"],
    ["shoulders-r", "shoulders"],
    ["chest-l", "chest"],
    ["core-r", "core"],
    ["forearms-l", "forearms"],
    ["glutes-l", "glutes"],
    ["hamstrings-r", "hamstrings"],
    ["back-l", "back"],
    ["lats-r", "lats"],
    ["quads-l", "quads"],
  ];
  for (const [id, muscle] of hits) {
    const facing = id.startsWith("glutes") || id.startsWith("hamstrings") || id.startsWith("lats") || id.startsWith("back")
      ? id.startsWith("lats") || id.startsWith("back")
        ? BODY_ART.male.back.pieces.some((p) => p.id === id)
          ? "back"
          : "front"
        : "back"
      : "front";
    const piece =
      BODY_ART.male[facing].pieces.find((candidate) => candidate.id === id) ??
      BODY_ART.male.front.pieces.find((candidate) => candidate.id === id) ??
      BODY_ART.male.back.pieces.find((candidate) => candidate.id === id);
    assert.ok(piece, id);
    assert.equal(piece.muscle, muscle, id);
  }
});
