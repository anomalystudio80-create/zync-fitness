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
        (368, 246),
        (382, 248),
        (400, 256),
        (422, 268),
        (442, 280),
        (452, 290),
        (438, 294),
        (412, 288),
        (388, 278),
        (372, 266),
        (366, 254),
    ]
)

# Pectoralis major — sternum → clavicle → deltopectoral groove → lower sweep
PECTORAL_L = R(
    [
        (361, 288),
        (378, 280),
        (400, 276),
        (422, 278),
        (442, 286),
        (452, 298),  # deltopectoral groove start
        (458, 312),
        (464, 328),
        (468, 345),
        (466, 362),
        (460, 378),
        (450, 390),
        (432, 400),
        (410, 406),
        (388, 406),
        (370, 400),
        (361, 392),
    ]
)

# Anterior deltoid — shares deltopectoral groove with pec; insertion toward biceps
DELTOID_FRONT_L = R(
    [
        (452, 286),
        (470, 284),
        (486, 292),
        (494, 308),
        (496, 330),
        (494, 355),
        (488, 380),
        (478, 400),
        (468, 408),
        (462, 396),
        (460, 370),
        (462, 340),
        (460, 315),
        (454, 298),
    ]
)

# Lateral deltoid — hug outer shoulder silhouette (stay 2px inside)
DELTOID_SIDE_L = R(
    [
        (486, 288),
        (500, 294),
        (508, 308),
        (512, 324),
        (514, 344),
        (514, 364),
        (512, 384),
        (504, 402),
        (494, 412),
        (486, 410),
        (488, 388),
        (492, 360),
        (492, 330),
        (490, 305),
    ]
)

# Biceps brachii — full front arm belly into elbow
BICEPS_L = R(
    [
        (466, 404),
        (480, 410),
        (492, 422),
        (500, 442),
        (504, 468),
        (504, 492),
        (498, 512),
        (488, 520),
        (476, 516),
        (470, 496),
        (466, 468),
        (464, 436),
        (464, 412),
    ]
)

# Lateral triceps — outer arm edge inside silhouette
TRICEPS_LATERAL_L = R(
    [
        (496, 410),
        (508, 416),
        (518, 430),
        (524, 452),
        (528, 480),
        (526, 505),
        (516, 516),
        (506, 512),
        (502, 488),
        (500, 456),
        (498, 428),
    ]
)

# Forearm extensors — radial / outer forearm, inside silhouette
FOREARM_EXT_L = R(
    [
        (508, 516),
        (520, 522),
        (532, 542),
        (540, 575),
        (546, 610),
        (548, 640),
        (544, 658),
        (532, 660),
        (524, 640),
        (518, 600),
        (512, 560),
        (508, 530),
    ]
)

# Forearm flexors — ulnar / inner forearm
FOREARM_FLEX_L = R(
    [
        (476, 516),
        (492, 518),
        (504, 530),
        (516, 565),
        (524, 605),
        (528, 640),
        (526, 658),
        (514, 660),
        (504, 625),
        (490, 575),
        (478, 540),
        (474, 522),
    ]
)

# Latissimus — thin side wing under armpit
LATISSIMUS_L = R(
    [
        (456, 390),
        (466, 398),
        (470, 418),
        (468, 448),
        (460, 476),
        (450, 490),
        (440, 486),
        (438, 468),
        (444, 436),
        (450, 408),
        (454, 394),
    ]
)

# Serratus slips — three diagonal fingers under pec edge
SERRATUS_1_L = R(
    [
        (424, 400),
        (438, 396),
        (452, 400),
        (458, 408),
        (454, 416),
        (440, 420),
        (426, 418),
        (420, 410),
    ]
)
SERRATUS_2_L = R(
    [
        (414, 418),
        (430, 414),
        (446, 420),
        (452, 430),
        (446, 438),
        (430, 440),
        (416, 436),
        (410, 426),
    ]
)
SERRATUS_3_L = R(
    [
        (406, 436),
        (422, 432),
        (440, 438),
        (446, 448),
        (438, 456),
        (420, 458),
        (408, 452),
        (402, 444),
    ]
)

# Rectus packs — edges in tendinous intersections & linea alba / semilunaris
ABS_1_L = R(
    [
        (361, 400),
        (380, 396),
        (398, 398),
        (410, 408),
        (412, 424),
        (408, 438),
        (392, 444),
        (372, 444),
        (361, 440),
    ]
)
ABS_2_L = R(
    [
        (361, 446),
        (390, 446),
        (408, 450),
        (414, 462),
        (412, 476),
        (400, 484),
        (380, 484),
        (361, 482),
    ]
)
ABS_3_L = R(
    [
        (361, 486),
        (388, 486),
        (408, 490),
        (414, 504),
        (410, 516),
        (396, 522),
        (376, 522),
        (361, 520),
    ]
)
ABS_4_L = R(
    [
        (361, 524),
        (386, 524),
        (406, 530),
        (412, 550),
        (406, 575),
        (392, 595),
        (376, 610),
        (361, 616),
    ]
)

# External oblique — flank inside torso silhouette, meets abs at ~x=412
OBLIQUE_L = R(
    [
        (412, 444),
        (432, 448),
        (450, 458),
        (460, 475),
        (464, 500),
        (462, 530),
        (454, 560),
        (438, 582),
        (416, 596),
        (400, 598),
        (392, 585),
        (390, 555),
        (394, 515),
        (402, 480),
        (408, 455),
    ]
)

# Adductors — inner thigh from groin toward medial knee
ADDUCTOR_L = R(
    [
        (364, 638),
        (380, 632),
        (394, 640),
        (400, 665),
        (400, 700),
        (396, 740),
        (388, 775),
        (378, 795),
        (368, 790),
        (362, 760),
        (360, 710),
        (360, 660),
    ]
)

# Rectus femoris — central thigh teardrop tapering to patella
RECTUS_FEMORIS_L = R(
    [
        (396, 632),
        (414, 626),
        (428, 636),
        (434, 665),
        (436, 705),
        (434, 750),
        (428, 790),
        (418, 825),
        (408, 842),
        (400, 834),
        (396, 800),
        (394, 750),
        (392, 700),
        (392, 655),
    ]
)

# Vastus lateralis — outer thigh hugging silhouette (~2px inside)
VASTUS_LAT_L = R(
    [
        (428, 628),
        (446, 630),
        (458, 645),
        (466, 670),
        (470, 700),
        (470, 735),
        (464, 775),
        (454, 815),
        (440, 848),
        (428, 856),
        (424, 838),
        (430, 795),
        (434, 745),
        (434, 690),
        (430, 650),
    ]
)

# Vastus medialis — bright teardrop above medial knee
VASTUS_MED_L = R(
    [
        (384, 745),
        (398, 738),
        (410, 748),
        (416, 780),
        (416, 815),
        (412, 845),
        (402, 860),
        (390, 860),
        (382, 848),
        (380, 815),
        (380, 775),
    ]
)

# Tibialis anterior — front + lateral shin to outer silhouette
TIBIALIS_L = R(
    [
        (400, 862),
        (418, 854),
        (436, 860),
        (450, 878),
        (460, 905),
        (466, 940),
        (464, 980),
        (454, 1020),
        (440, 1055),
        (424, 1070),
        (412, 1065),
        (408, 1040),
        (412, 990),
        (412, 930),
        (406, 885),
    ]
)

# Medial gastrocnemius — inner calf belly
GASTROC_MED_L = R(
    [
        (368, 868),
        (386, 860),
        (400, 868),
        (406, 900),
        (406, 945),
        (400, 990),
        (390, 1025),
        (378, 1040),
        (368, 1030),
        (362, 990),
        (360, 940),
        (362, 895),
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
    # Digitized from thr>22 edge samples; anatomical left (image right) going down.
    right = [
        (360, 92),
        (378, 94),
        (396, 104),
        (406, 122),
        (410, 150),
        (406, 180),
        (398, 210),
        (398, 240),
        (416, 258),
        (448, 272),
        (482, 288),
        (500, 304),
        (510, 324),
        (515, 348),
        (514, 372),
        (520, 400),
        (528, 440),
        (540, 480),
        (548, 520),
        (551, 555),
        (548, 580),
        (530, 605),
        (500, 625),
        (475, 638),
        (472, 670),
        (475, 710),
        (474, 750),
        (467, 790),
        (460, 825),
        (460, 860),
        (470, 900),
        (473, 935),
        (468, 975),
        (460, 1015),
        (455, 1050),
        (458, 1080),
        (475, 1110),
        (488, 1135),
        (468, 1148),
        (435, 1145),
        (405, 1128),
        (390, 1100),
        (382, 1060),
        (374, 1000),
        (368, 930),
        (364, 860),
        (362, 780),
        (360, 700),
        (360, 650),
    ]
    left_up = [[round(2 * AXIS - x, 1), y] for x, y in reversed(right[1:-1])]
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
