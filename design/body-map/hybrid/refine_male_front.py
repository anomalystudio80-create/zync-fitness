#!/usr/bin/env python3
"""
Hand-refine male-front muscle mask polygons against assets/body-map/male-front.jpg.

Coordinates are image pixels (origin top-left, 720x1280). Anatomical left = image
right (higher x). Axis of symmetry ≈ 360.
"""

from __future__ import annotations

import json
import math
import shutil
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[3]
JSON_PATH = Path(__file__).resolve().parent / "male-front.json"
IMAGE_PATH = ROOT / "assets" / "body-map" / "male-front.jpg"
OVERLAY_DESIGN = Path(__file__).resolve().parent / "male-front-overlay.png"
ARTIFACTS = Path("/opt/cursor/artifacts")
AXIS = 360.0


def mirror(points: list[list[float]]) -> list[list[float]]:
    """Mirror anatomical-left points across AXIS to anatomical-right."""
    return [[round(2 * AXIS - x, 1), y] for x, y in reversed(points)]


def poly_stats(points: list[list[float]]) -> tuple[float, float, int]:
    """Centroid (cx, cy) and approximate area via shoelace."""
    n = len(points)
    if n < 3:
        return points[0][0], points[0][1], 0
    area2 = 0.0
    cx = 0.0
    cy = 0.0
    for i in range(n):
        x0, y0 = points[i]
        x1, y1 = points[(i + 1) % n]
        cross = x0 * y1 - x1 * y0
        area2 += cross
        cx += (x0 + x1) * cross
        cy += (y0 + y1) * cross
    area = abs(area2) / 2.0
    if area < 1e-6:
        xs = [p[0] for p in points]
        ys = [p[1] for p in points]
        return sum(xs) / n, sum(ys) / n, 0
    cx = cx / (3.0 * area2)
    cy = cy / (3.0 * area2)
    return round(cx, 1), round(cy, 1), int(round(area))


def R(pts: list[tuple[float, float]]) -> list[list[float]]:
    return [[round(float(x), 1), round(float(y), 1)] for x, y in pts]


# ---------------------------------------------------------------------------
# Hand-digitized anatomical-LEFT polygons (image right). Mirrored for -r.
# Vertices follow dark fiber valleys / silhouette; clockwise-ish from top.
# ---------------------------------------------------------------------------

# Upper traps visible beside neck / above clavicle
TRAPEZIUS_L = R(
    [
        (372, 248),
        (388, 252),
        (412, 262),
        (438, 278),
        (448, 288),
        (430, 292),
        (400, 286),
        (378, 276),
        (370, 262),
    ]
)

# Pectoralis major — fan from sternum to deltopectoral groove
PECTORAL_L = R(
    [
        (362, 286),  # sternum / clavicle junction
        (382, 280),
        (408, 278),
        (432, 282),
        (450, 292),  # into deltopectoral groove
        (462, 310),
        (470, 332),
        (472, 352),
        (466, 372),
        (454, 388),  # lower-outer pec sweep
        (432, 398),
        (408, 404),
        (384, 404),
        (368, 396),
        (362, 386),  # sternum bottom
    ]
)

# Anterior deltoid — medial of the deltoid cap, against pec groove
DELTOID_FRONT_L = R(
    [
        (450, 288),
        (468, 286),
        (482, 292),
        (490, 308),
        (492, 332),
        (490, 360),
        (484, 386),
        (476, 402),
        (468, 398),
        (466, 370),
        (468, 340),
        (464, 316),
        (454, 298),
    ]
)

# Lateral deltoid — outer shoulder silhouette
DELTOID_SIDE_L = R(
    [
        (482, 290),
        (498, 296),
        (510, 312),
        (516, 332),
        (518, 356),
        (516, 378),
        (508, 398),
        (496, 410),
        (486, 408),
        (490, 384),
        (492, 352),
        (490, 320),
        (486, 300),
    ]
)

# Biceps brachii — front upper arm
BICEPS_L = R(
    [
        (468, 400),
        (482, 408),
        (492, 424),
        (498, 448),
        (500, 476),
        (496, 500),
        (488, 512),
        (478, 510),
        (472, 492),
        (468, 460),
        (466, 428),
        (466, 408),
    ]
)

# Lateral triceps visible on outer arm edge
TRICEPS_LATERAL_L = R(
    [
        (498, 412),
        (508, 418),
        (516, 436),
        (520, 468),
        (518, 496),
        (510, 508),
        (502, 504),
        (500, 476),
        (498, 444),
        (496, 420),
    ]
)

# Forearm extensors — radial / outer forearm
FOREARM_EXT_L = R(
    [
        (502, 508),
        (514, 512),
        (524, 528),
        (534, 560),
        (540, 600),
        (542, 636),
        (538, 652),
        (528, 654),
        (522, 636),
        (516, 596),
        (508, 548),
        (502, 520),
    ]
)

# Forearm flexors — ulnar / inner forearm
FOREARM_FLEX_L = R(
    [
        (478, 512),
        (494, 514),
        (504, 528),
        (518, 572),
        (526, 620),
        (528, 652),
        (518, 654),
        (508, 620),
        (492, 568),
        (480, 532),
        (476, 518),
    ]
)

# Latissimus — thin wing under armpit on torso side
LATISSIMUS_L = R(
    [
        (458, 392),
        (468, 400),
        (470, 420),
        (466, 452),
        (458, 478),
        (448, 486),
        (442, 478),
        (446, 448),
        (452, 416),
        (456, 398),
    ]
)

# Serratus slips — three finger-like bands under pec
SERRATUS_1_L = R(
    [
        (428, 404),
        (442, 400),
        (454, 404),
        (456, 414),
        (448, 420),
        (434, 422),
        (426, 416),
    ]
)
SERRATUS_2_L = R(
    [
        (418, 422),
        (434, 418),
        (448, 424),
        (450, 434),
        (440, 440),
        (424, 440),
        (416, 432),
    ]
)
SERRATUS_3_L = R(
    [
        (410, 440),
        (426, 436),
        (442, 442),
        (444, 452),
        (432, 458),
        (416, 458),
        (408, 450),
    ]
)

# Rectus abdominis packs — follow tendinous intersections & linea alba
# Midline edge sits just right of AXIS (anatomical left)
ABS_1_L = R(
    [
        (362, 398),
        (382, 396),
        (400, 400),
        (408, 412),
        (406, 430),
        (396, 438),
        (378, 440),
        (362, 438),
    ]
)
ABS_2_L = R(
    [
        (362, 442),
        (396, 442),
        (408, 448),
        (410, 466),
        (404, 478),
        (390, 482),
        (362, 480),
    ]
)
ABS_3_L = R(
    [
        (362, 484),
        (392, 484),
        (408, 490),
        (410, 508),
        (402, 518),
        (386, 520),
        (362, 518),
    ]
)
ABS_4_L = R(
    [
        (362, 522),
        (388, 522),
        (406, 528),
        (408, 548),
        (400, 572),
        (386, 592),
        (372, 606),
        (362, 610),
    ]
)

# External oblique — side of waist, inside silhouette
OBLIQUE_L = R(
    [
        (408, 448),
        (430, 452),
        (450, 462),
        (458, 478),
        (460, 508),
        (458, 540),
        (448, 568),
        (428, 586),
        (408, 596),
        (392, 590),
        (388, 568),
        (392, 520),
        (400, 480),
        (404, 460),
    ]
)

# Adductors — inner thigh
ADDUCTOR_L = R(
    [
        (368, 640),
        (386, 638),
        (398, 650),
        (402, 680),
        (400, 720),
        (396, 760),
        (388, 790),
        (378, 800),
        (370, 780),
        (366, 720),
        (364, 670),
    ]
)

# Rectus femoris — central teardrop of front thigh
RECTUS_FEMORIS_L = R(
    [
        (400, 638),
        (418, 634),
        (432, 644),
        (438, 680),
        (438, 730),
        (432, 780),
        (422, 820),
        (412, 836),
        (404, 828),
        (400, 790),
        (396, 730),
        (396, 670),
        (398, 648),
    ]
)

# Vastus lateralis — outer thigh to silhouette
VASTUS_LAT_L = R(
    [
        (432, 632),
        (448, 636),
        (460, 652),
        (468, 680),
        (470, 720),
        (464, 770),
        (452, 820),
        (438, 850),
        (426, 856),
        (424, 830),
        (432, 780),
        (436, 720),
        (434, 670),
        (430, 644),
    ]
)

# Vastus medialis — teardrop above medial knee
VASTUS_MED_L = R(
    [
        (388, 760),
        (400, 752),
        (410, 760),
        (416, 800),
        (414, 840),
        (406, 856),
        (394, 858),
        (386, 846),
        (384, 810),
        (384, 780),
    ]
)

# Tibialis anterior — front/lateral shin column
TIBIALIS_L = R(
    [
        (408, 868),
        (424, 862),
        (438, 872),
        (446, 900),
        (448, 940),
        (444, 980),
        (434, 1020),
        (422, 1055),
        (412, 1062),
        (406, 1048),
        (410, 1000),
        (412, 940),
        (410, 890),
    ]
)

# Medial gastrocnemius — inner calf belly
GASTROC_MED_L = R(
    [
        (372, 880),
        (392, 872),
        (406, 880),
        (410, 920),
        (408, 970),
        (400, 1010),
        (388, 1035),
        (376, 1030),
        (370, 990),
        (368, 940),
        (370, 900),
    ]
)


# Piece table: id → (muscle, side, points). Right side mirrored from left.
LEFT_DEFS: list[tuple[str, str, list[list[float]]]] = [
    ("trapezius-l", "back", TRAPEZIUS_L),
    ("pectoral-l", "chest", PECTORAL_L),
    ("deltoid-front-l", "shoulders", DELTOID_FRONT_L),
    ("deltoid-side-l", "shoulders", DELTOID_SIDE_L),
    ("biceps-l", "biceps", BICEPS_L),
    ("triceps-lateral-l", "triceps", TRICEPS_LATERAL_L),
    ("forearm-extensors-l", "forearms", FOREARM_EXT_L),
    ("forearm-flexors-l", "forearms", FOREARM_FLEX_L),
    ("latissimus-l", "lats", LATISSIMUS_L),
    ("serratus-1-l", "core", SERRATUS_1_L),
    ("serratus-2-l", "core", SERRATUS_2_L),
    ("serratus-3-l", "core", SERRATUS_3_L),
    ("abs-1-l", "core", ABS_1_L),
    ("abs-2-l", "core", ABS_2_L),
    ("abs-3-l", "core", ABS_3_L),
    ("abs-4-l", "core", ABS_4_L),
    ("oblique-l", "core", OBLIQUE_L),
    ("adductor-l", "quads", ADDUCTOR_L),
    ("rectus-femoris-l", "quads", RECTUS_FEMORIS_L),
    ("vastus-lateralis-l", "quads", VASTUS_LAT_L),
    ("vastus-medialis-l", "quads", VASTUS_MED_L),
    ("tibialis-l", "calves", TIBIALIS_L),
    ("gastrocnemius-medial-l", "calves", GASTROC_MED_L),
]


def build_pieces() -> list[dict]:
    pieces: list[dict] = []
    # Keep a stable order matching the bootstrap JSON: traps pair first, then
    # pecs, delts, arms, lats, serratus, abs, obliques, quads, calves.
    order = [
        "trapezius",
        "pectoral",
        "deltoid-front",
        "deltoid-side",
        "biceps",
        "triceps-lateral",
        "forearm-extensors",
        "forearm-flexors",
        "latissimus",
        "serratus-1",
        "serratus-2",
        "serratus-3",
        "abs-1",
        "abs-2",
        "abs-3",
        "abs-4",
        "oblique",
        "adductor",
        "rectus-femoris",
        "vastus-lateralis",
        "vastus-medialis",
        "tibialis",
        "gastrocnemius-medial",
    ]
    left_map = {pid: (muscle, pts) for pid, muscle, pts in LEFT_DEFS}
    for base in order:
        lid = f"{base}-l"
        rid = f"{base}-r"
        muscle, lpts = left_map[lid]
        rpts = mirror(lpts)
        for pid, side, pts in ((lid, "l", lpts), (rid, "r", rpts)):
            cx, cy, area = poly_stats(pts)
            pieces.append(
                {
                    "id": pid,
                    "muscle": muscle,
                    "side": side,
                    "points": pts,
                    "cx": cx,
                    "cy": cy,
                    "area": area,
                }
            )
    return pieces


def build_silhouette() -> list[list[float]]:
    """Figure outline hugging the visible body edge (clockwise from crown)."""
    # Digitized from silhouette edge samples; includes head, shoulders, arms,
    # waist, legs, feet. Keep inside black background.
    right = [  # anatomical left / image right half of outline going down
        (360, 92),
        (378, 94),
        (396, 104),
        (406, 122),
        (410, 148),
        (406, 178),
        (398, 208),
        (400, 236),
        (412, 256),
        (438, 268),
        (468, 280),
        (492, 296),
        (510, 318),
        (518, 346),
        (520, 380),
        (526, 420),
        (538, 460),
        (548, 500),
        (552, 540),
        (550, 575),
        (538, 600),
        (520, 620),
        (500, 635),
        (478, 640),
        (470, 660),
        (472, 700),
        (470, 740),
        (464, 780),
        (458, 820),
        (460, 860),
        (468, 900),
        (470, 940),
        (464, 980),
        (456, 1020),
        (452, 1055),
        (458, 1085),
        (475, 1110),
        (488, 1135),
        (470, 1148),
        (440, 1145),
        (410, 1130),
        (392, 1105),
        (386, 1070),
        (378, 1020),
        (372, 960),
        (368, 900),
        (366, 840),
        (364, 780),
        (362, 720),
        (360, 660),
    ]
    # Mirror left half going up (anatomical right)
    left_up = [[round(2 * AXIS - x, 1), y] for x, y in reversed(right[1:-1])]
    # Close at crotch midline then continue — actually right already ends at
    # midline crotch; left_up climbs the other side back to crown.
    full = right + left_up
    return [[float(x), float(y)] for x, y in full]


MUSCLE_COLORS = {
    "chest": (255, 120, 60, 90),
    "back": (80, 160, 255, 90),
    "lats": (40, 100, 220, 90),
    "shoulders": (255, 220, 60, 90),
    "biceps": (255, 100, 140, 90),
    "triceps": (220, 80, 120, 90),
    "forearms": (255, 140, 160, 90),
    "core": (80, 220, 120, 90),
    "glutes": (180, 120, 255, 90),
    "quads": (60, 200, 160, 90),
    "hamstrings": (100, 180, 140, 90),
    "calves": (100, 200, 255, 90),
}


def render_overlay(data: dict, path: Path, fills: bool = True) -> None:
    img = Image.open(IMAGE_PATH).convert("RGBA")
    overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay, "RGBA")
    for piece in data["pieces"]:
        pts = [(p[0], p[1]) for p in piece["points"]]
        color = MUSCLE_COLORS.get(piece["muscle"], (200, 200, 200, 90))
        if fills:
            draw.polygon(pts, fill=color, outline=None)
        outline = (color[0], color[1], color[2], 230)
        draw.line(pts + [pts[0]], fill=outline, width=2)
    # silhouette in white
    sil = [(p[0], p[1]) for p in data["silhouette"]]
    draw.line(sil + [sil[0]], fill=(255, 255, 255, 180), width=1)
    out = Image.alpha_composite(img, overlay)
    path.parent.mkdir(parents=True, exist_ok=True)
    out.convert("RGB").save(path, quality=95)
    print(f"wrote {path}")


def render_alignment(data: dict, path: Path) -> None:
    """Pure outline sheet — no fills — for edge-hugging checks."""
    img = Image.open(IMAGE_PATH).convert("RGBA")
    overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay, "RGBA")
    for piece in data["pieces"]:
        pts = [(p[0], p[1]) for p in piece["points"]]
        color = MUSCLE_COLORS.get(piece["muscle"], (200, 200, 200, 255))
        outline = (color[0], color[1], color[2], 255)
        draw.line(pts + [pts[0]], fill=outline, width=2)
    sil = [(p[0], p[1]) for p in data["silhouette"]]
    draw.line(sil + [sil[0]], fill=(255, 255, 255, 220), width=1)
    out = Image.alpha_composite(img, overlay)
    path.parent.mkdir(parents=True, exist_ok=True)
    out.convert("RGB").save(path, quality=95)
    print(f"wrote {path}")


def main() -> None:
    existing = json.loads(JSON_PATH.read_text())
    pieces = build_pieces()
    # Preserve piece field schema; replace geometry.
    by_id = {p["id"]: p for p in pieces}
    new_pieces = []
    for old in existing["pieces"]:
        refined = by_id[old["id"]]
        new_pieces.append(
            {
                "id": old["id"],
                "muscle": old["muscle"],
                "side": old["side"],
                "points": refined["points"],
                "cx": refined["cx"],
                "cy": refined["cy"],
                "area": refined["area"],
            }
        )

    approximate = [
        "trapezius",  # only a small front-visible sliver; true bulk is posterior
        "latissimus",  # thin side wing; most of muscle is on the back view
        "triceps",  # only lateral head peeks past the biceps on front view
        "serratus",  # three slips approximated; fiber fingers are soft
        "adductors",  # partially obscured by overlapping sartorius strap
    ]

    data = {
        "id": existing["id"],
        "model": existing["model"],
        "facing": existing["facing"],
        "width": existing["width"],
        "height": existing["height"],
        "axis": existing["axis"],
        "image": existing["image"],
        "figureBounds": existing["figureBounds"],
        "silhouette": build_silhouette(),
        "pieces": new_pieces,
        "notes": {
            "bootstrap": existing.get("notes", {}).get(
                "bootstrap",
                "Fitted from prior vector rig into raster figure bounds; refine against image.",
            ),
            "refined": "Hand-digitized against male-front.jpg fiber valleys (2026-05).",
            "approximate": approximate,
        },
    }

    JSON_PATH.write_text(json.dumps(data, indent=2) + "\n")
    print(f"wrote {JSON_PATH} ({len(new_pieces)} pieces)")

    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    overlay_art = ARTIFACTS / "male-front-mask-overlay.png"
    align_art = ARTIFACTS / "male-front-alignment.png"
    render_overlay(data, overlay_art, fills=True)
    render_alignment(data, align_art)
    shutil.copy(overlay_art, OVERLAY_DESIGN)
    print(f"copied {OVERLAY_DESIGN}")

    # Region crops for visual QA
    img = Image.open(overlay_art)
    crops = {
        "qa-chest": (180, 240, 540, 430),
        "qa-abs": (250, 380, 470, 620),
        "qa-quads": (220, 600, 500, 880),
        "qa-calves": (230, 860, 490, 1120),
        "qa-arms": (430, 280, 560, 660),
    }
    qa_dir = Path("/tmp/mf-qa")
    qa_dir.mkdir(exist_ok=True)
    for name, box in crops.items():
        img.crop(box).save(qa_dir / f"{name}.png")
        print(f"qa {name}")


if __name__ == "__main__":
    main()
