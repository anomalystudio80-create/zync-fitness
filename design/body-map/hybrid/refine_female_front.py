#!/usr/bin/env python3
"""
Hand-refine female-front muscle mask polygons against assets/body-map/female-front.jpg.

Coordinates are image pixels (origin top-left, 720x1280). Anatomical left = image
right (higher x). Axis of symmetry ≈ 360.

Female figure is narrower in shoulders/waist than male-front — polygons are traced
from this raster, not copied from male-front.json.
"""

from __future__ import annotations

import json
import shutil
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[3]
JSON_PATH = Path(__file__).resolve().parent / "female-front.json"
IMAGE_PATH = ROOT / "assets" / "body-map" / "female-front.jpg"
OVERLAY_DESIGN = Path(__file__).resolve().parent / "female-front-overlay.png"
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
# Female: narrower delt span (~494 max), tighter waist, rounded pec contour.
# ---------------------------------------------------------------------------

# Upper traps visible beside neck / above clavicle (front sliver only)
TRAPEZIUS_L = R(
    [
        (368, 246),
        (384, 248),
        (404, 256),
        (424, 266),
        (436, 274),
        (424, 278),
        (402, 274),
        (382, 268),
        (370, 258),
    ]
)

# Pectoralis major — clavicle to sternum fan; outer edge into deltopectoral groove.
# Lower contour follows the rounded breast fascia line (~y 385–392).
# Shared outer edge with anterior delt (identical verts) in pec/delt valley.
_PEC_DELT = [
    (438, 278),
    (446, 292),
    (450, 308),
    (452, 328),
    (452, 348),
    (448, 366),
    (440, 380),
]
PECTORAL_L = R(
    [
        (362, 274),  # sternum / clavicle junction
        (380, 268),
        (402, 266),
        (422, 268),
        *_PEC_DELT,  # into deltopectoral groove
        (422, 388),  # lower-outer pec / breast sweep
        (400, 392),
        (378, 386),
        (362, 374),  # sternum bottom
    ]
)

# Anterior deltoid — medial of the deltoid cap, against pec groove
# Inner edge = reversed _PEC_DELT; outer edge shares valley with lateral delt
_DELT_SPLIT = [
    (468, 280),
    (470, 298),
    (470, 320),
    (470, 348),
    (468, 372),
    (464, 388),
]
DELTOID_FRONT_L = R(
    [
        (438, 274),
        (454, 272),
        (464, 278),
        *_DELT_SPLIT,
        (456, 390),
        *list(reversed(_PEC_DELT)),
    ]
)

# Lateral deltoid — outer shoulder silhouette (narrower than male; max ~492)
DELTOID_SIDE_L = R(
    [
        (468, 276),
        (478, 282),
        (486, 294),
        (490, 314),
        (492, 338),
        (490, 364),
        (484, 384),
        (476, 394),
        (470, 392),
        *list(reversed(_DELT_SPLIT)),
    ]
)

# Biceps brachii — front upper arm
BICEPS_L = R(
    [
        (454, 392),
        (466, 398),
        (476, 414),
        (482, 440),
        (484, 470),
        (480, 494),
        (472, 504),
        (464, 500),
        (458, 476),
        (454, 442),
        (452, 414),
        (452, 396),
    ]
)

# Lateral triceps visible on outer arm edge
TRICEPS_LATERAL_L = R(
    [
        (478, 398),
        (488, 404),
        (494, 424),
        (496, 456),
        (494, 486),
        (488, 500),
        (482, 496),
        (480, 468),
        (478, 432),
        (476, 408),
    ]
)

# Forearm extensors — radial / outer forearm (hands hang beside hips)
# Shared medial edge with flexors along the dark mid-forearm valley (~x 500–512)
FOREARM_EXT_L = R(
    [
        (486, 498),
        (498, 502),
        (508, 516),
        (518, 548),
        (526, 590),
        (530, 630),
        (528, 652),
        (520, 656),
        (514, 638),
        (508, 595),
        (502, 550),
        (496, 518),
        (490, 504),
    ]
)

# Forearm flexors — ulnar / inner forearm; stop at wrist, not into palm
FOREARM_FLEX_L = R(
    [
        (468, 504),
        (482, 506),
        (492, 518),
        (500, 550),
        (508, 595),
        (512, 635),
        (512, 652),
        (504, 656),
        (496, 625),
        (486, 570),
        (476, 530),
        (470, 510),
    ]
)

# Latissimus — thin wing under armpit on torso side
LATISSIMUS_L = R(
    [
        (436, 388),
        (446, 396),
        (448, 418),
        (444, 448),
        (436, 466),
        (428, 460),
        (430, 428),
        (434, 398),
    ]
)

# Serratus slips — three finger-like bands under pec (folded into core)
SERRATUS_1_L = R(
    [
        (416, 396),
        (430, 392),
        (442, 396),
        (444, 406),
        (436, 412),
        (422, 414),
        (414, 408),
    ]
)
SERRATUS_2_L = R(
    [
        (408, 416),
        (422, 412),
        (436, 416),
        (438, 426),
        (428, 432),
        (414, 432),
        (406, 424),
    ]
)
SERRATUS_3_L = R(
    [
        (400, 434),
        (414, 430),
        (428, 434),
        (430, 444),
        (418, 450),
        (406, 450),
        (398, 442),
    ]
)

# Rectus abdominis packs — tendinous intersections & linea alba
# Midline edge sits just right of AXIS (anatomical left)
# Outer edge (semilunar) ~x 392–400; leave a 1–2px valley gap to obliques
ABS_1_L = R(
    [
        (362, 388),
        (378, 386),
        (390, 390),
        (396, 402),
        (394, 416),
        (386, 424),
        (372, 426),
        (362, 424),
    ]
)
ABS_2_L = R(
    [
        (362, 428),
        (384, 426),
        (396, 432),
        (398, 448),
        (392, 460),
        (378, 464),
        (362, 462),
    ]
)
ABS_3_L = R(
    [
        (362, 466),
        (384, 464),
        (396, 470),
        (398, 486),
        (392, 498),
        (376, 500),
        (362, 498),
    ]
)
ABS_4_L = R(
    [
        (362, 502),
        (382, 502),
        (394, 508),
        (396, 538),
        (390, 568),
        (380, 592),
        (370, 608),
        (362, 610),
    ]
)

# External oblique — side of waist inside torso silhouette (not the hanging arm)
# Inner edge sits just outside abs semilunar (~x 400+)
OBLIQUE_L = R(
    [
        (400, 436),
        (418, 434),
        (436, 444),
        (444, 460),
        (446, 492),
        (444, 528),
        (436, 558),
        (420, 580),
        (402, 594),
        (390, 588),
        (386, 558),
        (390, 512),
        (396, 468),
        (398, 448),
    ]
)

# Adductors — inner thigh (folded into quads for highlight groups)
# Stop before vastus-medialis teardrop (~y 750)
ADDUCTOR_L = R(
    [
        (370, 630),
        (386, 626),
        (396, 638),
        (400, 670),
        (398, 715),
        (394, 750),
        (386, 768),
        (376, 760),
        (368, 720),
        (366, 670),
    ]
)

# Shared rectus / vastus-lateralis valley (identical verts)
_RF_VL = [
    (428, 632),
    (432, 660),
    (434, 700),
    (434, 740),
    (430, 780),
    (424, 812),
]
# Shared rectus / vastus-medialis valley (lower thigh only)
_RF_VM = [
    (404, 760),
    (406, 790),
    (408, 820),
    (406, 838),
]

# Rectus femoris — central teardrop of front thigh
RECTUS_FEMORIS_L = R(
    [
        (402, 628),
        (416, 624),
        *_RF_VL,
        (414, 832),
        *list(reversed(_RF_VM)),
        (400, 740),
        (400, 690),
        (400, 655),
    ]
)

# Vastus lateralis — outer thigh hugging silhouette (~x 466–468 mid-thigh)
VASTUS_LAT_L = R(
    [
        (428, 624),
        (446, 624),
        (458, 636),
        (464, 658),
        (468, 695),
        (466, 740),
        (458, 785),
        (446, 825),
        (434, 844),
        (426, 840),
        *list(reversed(_RF_VL)),
    ]
)

# Vastus medialis — teardrop above medial knee (starts ~y 752, below adductors)
VASTUS_MED_L = R(
    [
        (388, 752),
        (398, 748),
        (406, 756),
        *_RF_VM,
        (398, 846),
        (390, 844),
        (384, 828),
        (382, 795),
        (384, 768),
    ]
)

# Shared tibialis / medial-gastroc valley along tibial ridge
_TIB_GAS = [
    (412, 870),
    (414, 900),
    (414, 940),
    (412, 980),
    (410, 1015),
    (408, 1040),
]

# Tibialis anterior — front/lateral shin column; lateral hugs silhouette
TIBIALIS_L = R(
    [
        (414, 858),
        (430, 852),
        (444, 860),
        (454, 882),
        (458, 915),
        (456, 955),
        (448, 995),
        (436, 1030),
        (422, 1050),
        (412, 1048),
        *list(reversed(_TIB_GAS)),
    ]
)

# Medial gastrocnemius — inner calf belly ON the leg
# Medial edge follows measured silhouette (~392–395 upper → ~410 ankle)
GASTROC_MED_L = R(
    [
        (394, 868),
        (404, 860),
        *_TIB_GAS,
        (406, 1035),
        (400, 1028),
        (394, 1000),
        (390, 960),
        (390, 920),
        (392, 888),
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
    right = [  # anatomical left / image right half of outline going down
        (360, 78),
        (375, 80),
        (390, 92),
        (400, 115),
        (402, 150),
        (396, 190),
        (385, 230),
        (390, 252),
        (410, 262),
        (445, 272),
        (470, 282),
        (485, 298),
        (494, 325),
        (494, 360),
        (498, 400),
        (505, 450),
        (518, 510),
        (528, 570),
        (536, 630),
        (540, 680),
        (536, 720),
        (528, 745),
        (518, 755),
        (508, 748),
        (500, 720),
        (470, 660),
        (458, 620),
        (465, 680),
        (468, 740),
        (462, 800),
        (452, 850),
        (458, 900),
        (460, 950),
        (452, 1000),
        (444, 1045),
        (448, 1085),
        (460, 1120),
        (468, 1145),
        (450, 1158),
        (420, 1155),
        (400, 1135),
        (392, 1100),
        (386, 1050),
        (380, 980),
        (374, 900),
        (368, 820),
        (364, 740),
        (362, 680),
        (360, 640),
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
        # centroid crosshair
        cx, cy = piece["cx"], piece["cy"]
        draw.ellipse((cx - 2, cy - 2, cx + 2, cy + 2), fill=(255, 255, 255, 220))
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


def centroid_inside(pts: list[list[float]], cx: float, cy: float) -> bool:
    """Ray-cast point-in-polygon."""
    inside = False
    n = len(pts)
    j = n - 1
    for i in range(n):
        xi, yi = pts[i]
        xj, yj = pts[j]
        if ((yi > cy) != (yj > cy)) and (
            cx < (xj - xi) * (cy - yi) / (yj - yi + 1e-12) + xi
        ):
            inside = not inside
        j = i
    return inside


def main() -> None:
    existing = json.loads(JSON_PATH.read_text())
    pieces = build_pieces()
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

    # Sanity: centroids inside polygons
    bad = []
    for p in new_pieces:
        if not centroid_inside(p["points"], p["cx"], p["cy"]):
            bad.append(p["id"])
    if bad:
        print("WARNING centroids outside:", bad)

    approximate = [
        "trapezius",  # only a small front-visible sliver; true bulk is posterior
        "latissimus",  # thin side wing; most of muscle is on the back view
        "triceps",  # only lateral head peeks past the biceps on front view
        "serratus",  # three slips approximated; fiber fingers are soft under breast
        "adductors",  # partially obscured by overlapping sartorius strap
    ]

    # Tighten figureBounds from silhouette extents
    sil = build_silhouette()
    xs = [p[0] for p in sil]
    ys = [p[1] for p in sil]
    figure_bounds = [
        int(max(0, min(xs) - 8)),
        int(max(0, min(ys) - 5)),
        int(min(720, max(xs) + 8)),
        int(min(1280, max(ys) + 8)),
    ]

    data = {
        "id": existing["id"],
        "model": existing["model"],
        "facing": existing["facing"],
        "width": existing["width"],
        "height": existing["height"],
        "axis": existing["axis"],
        "image": existing["image"],
        "figureBounds": figure_bounds,
        "silhouette": sil,
        "pieces": new_pieces,
        "notes": {
            "bootstrap": existing.get("notes", {}).get(
                "bootstrap",
                "Fitted from prior vector rig into raster figure bounds; refine against image.",
            ),
            "refined": "Hand-digitized against female-front.jpg fiber valleys (2026-05).",
            "approximate": approximate,
        },
    }

    JSON_PATH.write_text(json.dumps(data, indent=2) + "\n")
    print(f"wrote {JSON_PATH} ({len(new_pieces)} pieces)")

    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    overlay_art = ARTIFACTS / "female-front-mask-overlay.png"
    align_art = ARTIFACTS / "female-front-alignment.png"
    render_overlay(data, overlay_art, fills=True)
    render_alignment(data, align_art)
    shutil.copy(overlay_art, OVERLAY_DESIGN)
    print(f"copied {OVERLAY_DESIGN}")

    # Region crops for visual QA
    img = Image.open(overlay_art)
    crops = {
        "ff-qa-chest": (180, 240, 540, 430),
        "ff-qa-abs": (250, 370, 470, 620),
        "ff-qa-quads": (220, 600, 500, 880),
        "ff-qa-calves": (230, 850, 490, 1120),
        "ff-qa-arms": (420, 270, 560, 670),
        "ff-qa-shoulder": (400, 250, 520, 420),
    }
    qa_dir = Path("/tmp/ff-qa")
    qa_dir.mkdir(exist_ok=True)
    for name, box in crops.items():
        img.crop(box).save(qa_dir / f"{name}.png")
        img.crop(box).save(ARTIFACTS / f"{name}.png")
        print(f"qa {name}")

    # Alignment crops too
    align = Image.open(align_art)
    for name, box in crops.items():
        align.crop(box).save(ARTIFACTS / f"{name}-align.png")


if __name__ == "__main__":
    main()
