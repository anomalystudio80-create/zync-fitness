#!/usr/bin/env python3
"""Fit the prior vector body-art polygons into a raster figure bbox (bootstrap only)."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[3]
OUT = Path(__file__).resolve().parent


def load_vector_art() -> dict:
    script = r"""
import { buildBodyArt, pieceOutline, silhouetteOutline } from "./src/components/avatar/art/build.ts";
const art = buildBodyArt();
const out = {};
for (const model of ["male", "female"]) {
  out[model] = {};
  for (const facing of ["front", "back"]) {
    const face = art[model][facing];
    out[model][facing] = {
      bounds: face.bounds,
      silhouette: silhouetteOutline(model, facing),
      pieces: face.pieces.map((p) => ({
        id: p.id,
        muscle: p.muscle,
        side: p.side,
        polygon: pieceOutline(model, facing, p.id),
      })),
    };
  }
}
process.stdout.write(JSON.stringify(out));
"""
    raw = subprocess.check_output(
        ["node", "--experimental-strip-types", "--import", "./tests/register.mjs", "-e", script],
        cwd=str(ROOT),
    )
    return json.loads(raw)


def figure_bbox(path: Path, thr: int = 35) -> tuple[int, int, int, int]:
    im = cv2.imread(str(path))
    g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
    blur = cv2.GaussianBlur(g, (5, 5), 0)
    ys, xs = np.where(blur > thr)
    return int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())


def transform_point(x: float, y: float, src_bounds, dst_bbox, pad: float = 8.0):
    sx0, sy0, sx1, sy1 = src_bounds
    dx0, dy0, dx1, dy1 = dst_bbox
    dx0 += pad
    dy0 += pad
    dx1 -= pad
    dy1 -= pad
    nx = (x - sx0) / (sx1 - sx0)
    ny = (y - sy0) / (sy1 - sy0)
    return [round(dx0 + nx * (dx1 - dx0), 1), round(dy0 + ny * (dy1 - dy0), 1)]


def simplify(poly: list[list[float]], epsilon: float = 1.5) -> list[list[float]]:
    arr = np.array(poly, dtype=np.float32).reshape(-1, 1, 2)
    approx = cv2.approxPolyDP(arr, epsilon, True).reshape(-1, 2)
    return [[round(float(x), 1), round(float(y), 1)] for x, y in approx]


def poly_area(poly: list[list[float]]) -> float:
    area = 0.0
    for i in range(len(poly)):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % len(poly)]
        area += x1 * y2 - x2 * y1
    return abs(area) / 2


def build_view(art: dict, model: str, facing: str) -> dict:
    image = f"assets/body-map/{model}-{facing}.jpg"
    bbox = figure_bbox(ROOT / image)
    face = art[model][facing]
    src_bounds = face["bounds"]
    pieces = []
    for piece in face["pieces"]:
        poly = [transform_point(p[0], p[1], src_bounds, bbox) for p in piece["polygon"]]
        poly = simplify(poly)
        if len(poly) < 3:
            continue
        xs = [p[0] for p in poly]
        ys = [p[1] for p in poly]
        pieces.append(
            {
                "id": piece["id"],
                "muscle": piece["muscle"],
                "side": piece["side"],
                "points": poly,
                "cx": round(sum(xs) / len(xs), 1),
                "cy": round(sum(ys) / len(ys), 1),
                "area": round(poly_area(poly)),
            }
        )
    silhouette = simplify([transform_point(p[0], p[1], src_bounds, bbox) for p in face["silhouette"]], 2.0)
    return {
        "id": f"{model}-{facing}",
        "model": model,
        "facing": facing,
        "width": 720,
        "height": 1280,
        "axis": 360,
        "image": image,
        "figureBounds": list(bbox),
        "silhouette": silhouette,
        "pieces": pieces,
        "notes": {
            "bootstrap": "Fitted from prior vector rig into raster figure bounds; refine against image.",
            "approximate": [p["id"] for p in pieces],
            "upscale": "720px base; mild upscale on 3x displays is expected.",
        },
    }


def main() -> None:
    art = load_vector_art()
    for model in ("male", "female"):
        for facing in ("front", "back"):
            # Skip overwriting a hand-refined file unless forced via env later.
            path = OUT / f"{model}-{facing}.json"
            doc = build_view(art, model, facing)
            path.write_text(json.dumps(doc, indent=2) + "\n")
            print(f"wrote {path.name} ({len(doc['pieces'])} pieces)")


if __name__ == "__main__":
    main()
