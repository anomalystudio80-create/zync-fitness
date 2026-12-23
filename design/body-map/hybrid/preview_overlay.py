#!/usr/bin/env python3
"""Paint hybrid mask outlines over a base image for alignment QA."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[3]
COLORS = {
    "chest": (0, 140, 255),
    "back": (255, 180, 0),
    "lats": (255, 100, 0),
    "shoulders": (0, 200, 255),
    "biceps": (80, 80, 255),
    "triceps": (180, 80, 255),
    "forearms": (200, 150, 255),
    "core": (0, 220, 120),
    "glutes": (255, 80, 180),
    "quads": (80, 255, 180),
    "hamstrings": (180, 255, 80),
    "calves": (255, 220, 80),
}


def load_doc(path: Path) -> dict:
    return json.loads(path.read_text())


def render(doc: dict, *, fill: float = 0.28, stroke: int = 2, outlines_only: bool = False) -> np.ndarray:
    image_path = ROOT / doc["image"]
    im = cv2.imread(str(image_path))
    if im is None:
        raise SystemExit(f"missing image {image_path}")
    overlay = im.copy()
    for piece in doc["pieces"]:
        pts = np.array(piece["points"], dtype=np.int32)
        if len(pts) < 3:
            continue
        col = COLORS.get(piece["muscle"], (200, 200, 200))
        if not outlines_only:
            layer = overlay.copy()
            cv2.fillPoly(layer, [pts], col)
            overlay = cv2.addWeighted(layer, fill, overlay, 1 - fill, 0)
        cv2.polylines(overlay, [pts], True, col, stroke, cv2.LINE_AA)
    if doc.get("silhouette"):
        sil = np.array(doc["silhouette"], dtype=np.int32)
        cv2.polylines(overlay, [sil], True, (220, 220, 220), 1, cv2.LINE_AA)
    return overlay


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("view", help="e.g. male-front")
    parser.add_argument("--out", type=Path, default=None)
    parser.add_argument("--outlines-only", action="store_true")
    parser.add_argument("--fill", type=float, default=0.28)
    args = parser.parse_args()
    doc = load_doc(Path(__file__).parent / f"{args.view}.json")
    img = render(doc, fill=args.fill, outlines_only=args.outlines_only)
    out = args.out or (Path("/opt/cursor/artifacts") / f"{args.view}-overlay.png")
    out.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out), img)
    local = Path(__file__).parent / f"{args.view}-overlay.png"
    cv2.imwrite(str(local), img)
    print(f"wrote {out} and {local}")


if __name__ == "__main__":
    main()
