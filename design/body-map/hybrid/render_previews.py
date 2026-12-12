#!/usr/bin/env python3
"""Render hybrid body-map deliverable previews (highlighted / recovered / alignment)."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[3]
ORANGE = (0, 92, 255)  # BGR Zync orange
AMBER = (32, 176, 255)
WHITE = (255, 255, 255)
CYAN = (245, 217, 63)

# Demo fatigue story per view: several fatigued + recovering, one selected.
DEMO = {
    "male-front": {
        "fatigued": ["chest", "quads", "shoulders"],
        "recovering": ["biceps", "core", "calves"],
        "selected": "chest",
    },
    "male-back": {
        "fatigued": ["back", "glutes", "hamstrings"],
        "recovering": ["lats", "triceps", "calves"],
        "selected": "glutes",
    },
    "female-front": {
        "fatigued": ["shoulders", "core", "quads"],
        "recovering": ["chest", "biceps", "calves"],
        "selected": "quads",
    },
    "female-back": {
        "fatigued": ["glutes", "back", "hamstrings"],
        "recovering": ["shoulders", "lats", "calves"],
        "selected": "back",
    },
}


def load_doc(view: str) -> dict:
    return json.loads((Path(__file__).parent / f"{view}.json").read_text())


def fill_pieces(im: np.ndarray, pieces: list[dict], color: tuple[int, int, int], alpha: float, stroke: int = 2):
    out = im
    for piece in pieces:
        pts = np.array(piece["points"], dtype=np.int32)
        if len(pts) < 3:
            continue
        layer = out.copy()
        cv2.fillPoly(layer, [pts], color)
        out = cv2.addWeighted(layer, alpha, out, 1 - alpha, 0)
        cv2.polylines(out, [pts], True, color, stroke, cv2.LINE_AA)
    return out


def glow_pieces(im: np.ndarray, pieces: list[dict], color: tuple[int, int, int]):
    out = im.copy()
    for piece in pieces:
        pts = np.array(piece["points"], dtype=np.int32)
        if len(pts) < 3:
            continue
        mask = np.zeros(im.shape[:2], np.uint8)
        cv2.fillPoly(mask, [pts], 255)
        glow = cv2.GaussianBlur(mask, (31, 31), 0)
        for c in range(3):
            channel = out[:, :, c].astype(np.float32)
            channel += glow.astype(np.float32) * (color[c] / 255.0) * 0.55
            out[:, :, c] = np.clip(channel, 0, 255)
        cv2.polylines(out, [pts], True, WHITE, 3, cv2.LINE_AA)
    return out


def render_highlighted(doc: dict, view: str) -> np.ndarray:
    demo = DEMO[view]
    im = cv2.imread(str(ROOT / doc["image"]))
    by_muscle: dict[str, list] = {}
    for piece in doc["pieces"]:
        by_muscle.setdefault(piece["muscle"], []).append(piece)
    out = im.copy()
    for muscle in demo["recovering"]:
        out = fill_pieces(out, by_muscle.get(muscle, []), AMBER, 0.72, 2)
    for muscle in demo["fatigued"]:
        out = fill_pieces(out, by_muscle.get(muscle, []), ORANGE, 0.85, 2)
    selected = by_muscle.get(demo["selected"], [])
    out = glow_pieces(out, selected, ORANGE)
    return out


def render_recovered(doc: dict) -> np.ndarray:
    return cv2.imread(str(ROOT / doc["image"]))


def render_alignment(doc: dict) -> np.ndarray:
    from preview_overlay import render

    return render(doc, fill=0.0, stroke=2, outlines_only=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--view", action="append", default=[])
    parser.add_argument("--out-dir", type=Path, default=Path("/opt/cursor/artifacts"))
    args = parser.parse_args()
    views = args.view or list(DEMO)
    args.out_dir.mkdir(parents=True, exist_ok=True)
    for view in views:
        doc = load_doc(view)
        hi = render_highlighted(doc, view)
        cv2.imwrite(str(args.out_dir / f"{view}-highlighted.png"), hi)
        cv2.imwrite(str(Path(__file__).parent / f"{view}-highlighted.png"), hi)
        rec = render_recovered(doc)
        cv2.imwrite(str(args.out_dir / f"{view}-recovered.png"), rec)
        align = render_alignment(doc)
        cv2.imwrite(str(args.out_dir / f"{view}-alignment.png"), align)
        print(f"{view}: highlighted/recovered/alignment")


if __name__ == "__main__":
    main()
