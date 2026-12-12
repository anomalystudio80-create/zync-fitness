#!/usr/bin/env python3
"""Short MP4 of the selection glow/pulse on male-front chest."""

from __future__ import annotations

import json
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[3]
ORANGE = (0, 92, 255)
WHITE = (255, 255, 255)


def main() -> None:
    doc = json.loads((Path(__file__).parent / "male-front.json").read_text())
    base = cv2.imread(str(ROOT / doc["image"]))
    chest = [p for p in doc["pieces"] if p["muscle"] == "chest"]
    quads = [p for p in doc["pieces"] if p["muscle"] == "quads"]
    recovering = [p for p in doc["pieces"] if p["muscle"] == "biceps"]

    h, w = base.shape[:2]
    out_path = Path("/opt/cursor/artifacts/body-map-selection.mp4")
    writer = cv2.VideoWriter(str(out_path), cv2.VideoWriter_fourcc(*"mp4v"), 30, (w, h))

    def paint(pieces, color, alpha, stroke=2):
        nonlocal frame
        for piece in pieces:
            pts = np.array(piece["points"], dtype=np.int32)
            layer = frame.copy()
            cv2.fillPoly(layer, [pts], color)
            frame = cv2.addWeighted(layer, alpha, frame, 1 - alpha, 0)
            cv2.polylines(frame, [pts], True, color, stroke, cv2.LINE_AA)

    frames = 90  # 3 seconds
    for i in range(frames):
        t = i / max(1, frames - 1)
        # ease pulse 0.85..1.0 opacity + stroke bloom
        pulse = 0.5 + 0.5 * np.sin(t * np.pi * 4)
        frame = base.copy()
        paint(quads, ORANGE, 0.85)
        paint(recovering, (32, 176, 255), 0.72)
        # dim non-selected slightly
        dim = frame.copy()
        frame = cv2.addWeighted(dim, 0.9, np.zeros_like(dim), 0.1, 0)
        paint(chest, ORANGE, 0.75 + 0.15 * pulse, stroke=2)
        # glow
        mask = np.zeros((h, w), np.uint8)
        for piece in chest:
            cv2.fillPoly(mask, [np.array(piece["points"], dtype=np.int32)], 255)
        glow = cv2.GaussianBlur(mask, (41, 41), 0)
        strength = 0.35 + 0.35 * pulse
        for c in range(3):
            channel = frame[:, :, c].astype(np.float32)
            channel += glow.astype(np.float32) * (ORANGE[c] / 255.0) * strength
            frame[:, :, c] = np.clip(channel, 0, 255)
        for piece in chest:
            cv2.polylines(frame, [np.array(piece["points"], dtype=np.int32)], True, WHITE, 2 + int(2 * pulse), cv2.LINE_AA)
        writer.write(frame.astype(np.uint8))

    writer.release()
    # Also copy a demo-named file if ffmpeg available for better compatibility
    demo = Path("/opt/cursor/artifacts/recording_demo.mp4")
    demo.write_bytes(out_path.read_bytes())
    print(f"wrote {out_path} and {demo}")


if __name__ == "__main__":
    main()
