#!/usr/bin/env python3
"""Turn the auto-traced male/female SVGs into grouped avatar JSON."""

from __future__ import annotations

import json
import re
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "assets" / "anatomy"
OUT = ROOT / "src" / "components" / "avatar" / "traces"

FRONT_MUSCLES = (
    "shoulders",
    "chest",
    "biceps",
    "core",
    "forearms",
    "quads",
    "calves",
)
BACK_MUSCLES = (
    "shoulders",
    "back",
    "lats",
    "triceps",
    "forearms",
    "glutes",
    "hamstrings",
    "calves",
)

NUM = re.compile(r"-?\d*\.?\d+(?:e[-+]?\d+)?", re.I)
PATH_TAG = re.compile(r"<path\b[^>]*>", re.I)
ATTR = re.compile(r'([:\w-]+)="([^"]*)"')
GRAD = re.compile(
    r'<linearGradient\b([^>]*)>(.*?)</linearGradient>',
    re.I | re.S,
)
STOP = re.compile(r"<stop\b([^>]*)/?>", re.I)


def attr_map(blob: str) -> dict[str, str]:
    return {k: v for k, v in ATTR.findall(blob)}


def parse_rgb(fill: str) -> tuple[int, int, int] | None:
    m = re.match(r"rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)", fill)
    if not m:
        return None
    return int(m.group(1)), int(m.group(2)), int(m.group(3))


def luminance(fill: str) -> float | None:
    rgb = parse_rgb(fill)
    if not rgb:
        return None
    r, g, b = rgb
    return 0.299 * r + 0.587 * g + 0.114 * b


def bbox_from_d(d: str) -> tuple[float, float, float, float, float, float] | None:
    nums = [float(n) for n in NUM.findall(d)]
    if len(nums) < 4:
        return None
    xs, ys = nums[0::2], nums[1::2]
    if len(xs) != len(ys) or not xs:
        return None
    minx, maxx = min(xs), max(xs)
    miny, maxy = min(ys), max(ys)
    return minx, miny, maxx, maxy, sum(xs) / len(xs), sum(ys) / len(ys)


def assign_muscle(nx: float, ny: float, facing: str) -> str | None:
    dx = abs(nx - 0.5)
    if ny < 0.115 and dx < 0.20:
        return None
    if ny > 0.905:
        return None
    if 0.44 <= ny <= 0.60 and dx > 0.38:
        return None

    arm = dx > 0.265
    if facing == "front":
        if arm:
            if ny < 0.225:
                return "shoulders"
            if ny < 0.37:
                return "biceps"
            if ny < 0.56:
                return "forearms"
            return None
        if ny < 0.23 and dx > 0.145:
            return "shoulders"
        if 0.17 <= ny < 0.305 and dx < 0.21:
            return "chest"
        if 0.30 <= ny < 0.455 and dx < 0.20:
            return "core"
        if 0.47 <= ny < 0.735 and dx < 0.30:
            return "quads"
        if 0.70 <= ny < 0.91 and dx < 0.32:
            return "calves"
        if 0.16 <= ny < 0.30 and dx >= 0.145:
            return "shoulders"
        return None

    if arm:
        if ny < 0.225:
            return "shoulders"
        if ny < 0.37:
            return "triceps"
        if ny < 0.56:
            return "forearms"
        return None
    if ny < 0.23 and dx > 0.145:
        return "shoulders"
    if 0.11 <= ny < 0.27 and dx < 0.145:
        return "back"
    if 0.20 <= ny < 0.47 and dx >= 0.12:
        return "lats"
    if 0.24 <= ny < 0.40 and dx < 0.13:
        return "back"
    if 0.44 <= ny < 0.55 and dx < 0.26:
        return "glutes"
    if 0.52 <= ny < 0.74 and dx < 0.30:
        return "hamstrings"
    if 0.70 <= ny < 0.91 and dx < 0.32:
        return "calves"
    return None


def parse_gradients(svg: str) -> list[dict]:
    out = []
    for head, body in GRAD.findall(svg):
        props = attr_map(head)
        gid = props.get("id")
        if not gid:
            continue
        stops = []
        for stop_tag in STOP.findall(body):
            s = attr_map(stop_tag)
            stops.append(
                {
                    "offset": s.get("offset", "0"),
                    "color": s.get("stop-color", "rgb(10,132,255)"),
                    "opacity": s.get("stop-opacity", "1"),
                }
            )
        out.append(
            {
                "id": gid,
                "x1": float(props.get("x1", 0)),
                "y1": float(props.get("y1", 0)),
                "x2": float(props.get("x2", 0)),
                "y2": float(props.get("y2", 0)),
                "stops": stops,
            }
        )
    return out


def parse_paths(svg: str) -> list[dict]:
    paths = []
    for tag in PATH_TAG.findall(svg):
        props = attr_map(tag)
        d = props.get("d")
        fill = props.get("fill")
        if not d or not fill:
            continue
        bb = bbox_from_d(d)
        if not bb:
            continue
        minx, miny, maxx, maxy, cx, cy = bb
        area = max(0.0, (maxx - minx) * (maxy - miny))
        paths.append(
            {
                "d": d,
                "fill": fill,
                "minx": minx,
                "miny": miny,
                "maxx": maxx,
                "maxy": maxy,
                "cx": cx,
                "cy": cy,
                "area": area,
                "bw": maxx - minx,
                "bh": maxy - miny,
            }
        )
    return paths


def figure_bounds(items: list[dict]) -> tuple[float, float, float, float]:
    xs = [i["cx"] for i in items]
    ys = [i["cy"] for i in items]
    xs.sort()
    ys.sort()

    def pct(seq: list[float], p: float) -> float:
        if not seq:
            return 0.0
        i = min(len(seq) - 1, max(0, int(p * (len(seq) - 1))))
        return seq[i]

    cx0, cx1 = pct(xs, 0.02), pct(xs, 0.98)
    cy0, cy1 = pct(ys, 0.02), pct(ys, 0.98)
    pad_x, pad_y = (cx1 - cx0) * 0.08, (cy1 - cy0) * 0.04
    return cx0 - pad_x, cy0 - pad_y, cx1 + pad_x, cy1 + pad_y


def viewbox(items: list[dict]) -> str:
    minx = min(i["minx"] for i in items)
    miny = min(i["miny"] for i in items)
    maxx = max(i["maxx"] for i in items)
    maxy = max(i["maxy"] for i in items)
    pad = 18
    return f"{minx - pad:.2f} {miny - pad:.2f} {maxx - minx + pad * 2:.2f} {maxy - miny + pad * 2:.2f}"


def classify_side(items: list[dict], facing: str) -> list[dict]:
    ox, oy, fx, fy = figure_bounds(items)
    fw, fh = max(1.0, fx - ox), max(1.0, fy - oy)
    fig_area = fw * fh

    classified = []
    for i, item in enumerate(items):
        nx = min(1.0, max(0.0, (item["cx"] - ox) / fw))
        ny = min(1.0, max(0.0, (item["cy"] - oy) / fh))
        lum = luminance(item["fill"])
        crosses_mid = item["minx"] < ox + fw * 0.42 and item["maxx"] > ox + fw * 0.58
        silhouette = item["area"] > fig_area * 0.13 or (
            crosses_mid and item["bw"] > fw * 0.42 and item["bh"] > fh * 0.22
        )
        outline = lum is not None and lum < 42
        muscle = None if silhouette else assign_muscle(nx, ny, facing)
        kind = "shade"
        if muscle and not outline and item["area"] >= 900:
            kind = "body"
        classified.append(
            {
                **item,
                "i": i,
                "nx": nx,
                "ny": ny,
                "muscle": muscle,
                "kind": kind,
            }
        )

    needed = FRONT_MUSCLES if facing == "front" else BACK_MUSCLES
    for muscle in needed:
        bodies = [
            p for p in classified if p["kind"] == "body" and p["muscle"] == muscle
        ]
        if len(bodies) >= 6:
            continue
        candidates = [
            p
            for p in classified
            if p["kind"] != "body"
            and p["area"] >= 350
            and assign_muscle(p["nx"], p["ny"], facing) == muscle
        ]
        candidates.sort(key=lambda p: p["area"], reverse=True)
        for pick in candidates[: max(0, 6 - len(bodies))]:
            pick["kind"] = "body"
            pick["muscle"] = muscle

    for p in classified:
        if p["kind"] == "body":
            continue
        outline = luminance(p["fill"])
        if (outline is not None and outline < 48) or p["area"] < 3800:
            p["kind"] = "detail"
        else:
            p["kind"] = "shade"

    compact = []
    for p in classified:
        row = {"d": p["d"], "fill": p["fill"], "kind": p["kind"]}
        if p["muscle"]:
            row["muscle"] = p["muscle"]
        compact.append(row)
    return compact


def merge_layers(paths: list[dict]) -> list[dict]:
    groups: dict[tuple[str, str, str], list[str]] = defaultdict(list)
    bodies = []
    order = []
    for p in paths:
        if p["kind"] == "body":
            bodies.append(p)
            order.append(("body", len(bodies) - 1))
        else:
            key = (p["kind"], p["fill"], p.get("muscle") or "")
            groups[key].append(p["d"])
            order.append(("layer", key))

    merged = {}
    for key, ds in groups.items():
        row = {"d": " ".join(ds), "fill": key[1], "kind": key[0]}
        if key[2]:
            row["muscle"] = key[2]
        merged[key] = row
    seen: set[tuple[str, str, str]] = set()
    out = []
    for kind, key in order:
        if kind == "body":
            out.append(bodies[key])
            continue
        if key in seen:
            continue
        seen.add(key)
        out.append(merged[key])
    return out


def convert(svg_path: Path) -> dict:
    svg = svg_path.read_text()
    gradients = parse_gradients(svg)
    raw = [
        p
        for p in parse_paths(svg)
        if p["area"] < 2048 * 1365 * 0.55
    ]
    left = [p for p in raw if p["cx"] < 1024]
    right = [p for p in raw if p["cx"] >= 1024]
    front = merge_layers(classify_side(left, "front"))
    back = merge_layers(classify_side(right, "back"))
    return {
        "viewBoxFront": viewbox(left),
        "viewBoxBack": viewbox(right),
        "gradients": gradients,
        "front": front,
        "back": back,
    }


def counts(paths: list[dict]) -> dict[str, int]:
    out: dict[str, int] = defaultdict(int)
    for p in paths:
        if p.get("kind") == "body" and p.get("muscle"):
            out[p["muscle"]] += 1
        elif p.get("kind") in ("shade", "detail"):
            out[p["kind"]] += 1
    return dict(out)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name in ("male", "female"):
        data = convert(SRC / f"{name}.svg")
        dest = OUT / f"{name}.json"
        dest.write_text(json.dumps(data, separators=(",", ":")))
        print(
            name,
            "front",
            counts(data["front"]),
            "nodes",
            len(data["front"]),
            "| back",
            counts(data["back"]),
            "nodes",
            len(data["back"]),
            "| kb",
            round(dest.stat().st_size / 1024, 1),
        )


if __name__ == "__main__":
    main()
