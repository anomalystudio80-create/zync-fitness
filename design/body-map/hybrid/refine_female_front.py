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
        (366, 248),
        (382, 250),
        (402, 258),
        (422, 268),
        (434, 276),
        (422, 280),
        (400, 276),
        (380, 270),
        (368, 260),
    ]
)

# Pectoralis major — clavicle to sternum fan; outer edge into deltopectoral groove.
# Lower contour follows the rounded breast fascia line (~y 385–392).
PECTORAL_L = R(
    [
        (362, 276),  # sternum / clavicle junction
        (382, 270),
        (405, 268),
        (425, 270),
        (440, 280),  # into deltopectoral groove
        (450, 298),
        (454, 320),
        (454, 345),
        (448, 368),
        (436, 385),  # lower-outer pec / breast sweep
        (415, 392),
        (392, 392),
        (372, 386),
        (362, 376),  # sternum bottom
    ]
)

# Anterior deltoid — medial of the deltoid cap, against pec groove
DELTOID_FRONT_L = R(
    [
        (442, 276),
        (458, 274),
        (470, 282),
        (476, 298),
        (478, 325),
        (476, 355),
        (470, 380),
        (462, 392),
        (454, 388),
        (452, 360),
        (452, 330),
        (450, 305),
        (444, 288),
    ]
)

# Lateral deltoid — outer shoulder silhouette (narrower than male)
DELTOID_SIDE_L = R(
    [
        (470, 280),
        (482, 286),
        (490, 300),
        (494, 322),
        (494, 348),
        (492, 372),
        (486, 392),
        (476, 400),
        (470, 396),
        (472, 368),
        (474, 338),
        (474, 308),
        (472, 290),
    ]
)

# Biceps brachii — front upper arm
BICEPS_L = R(
    [
        (456, 394),
        (468, 400),
        (478, 416),
        (484, 445),
        (486, 475),
        (482, 496),
        (474, 504),
        (466, 500),
        (460, 478),
        (456, 445),
        (454, 415),
        (454, 398),
    ]
)

# Lateral triceps visible on outer arm edge
TRICEPS_LATERAL_L = R(
    [
        (480, 400),
        (490, 406),
        (496, 428),
        (498, 460),
        (496, 488),
        (490, 500),
        (484, 496),
        (482, 468),
        (480, 435),
        (478, 410),
    ]
)

# Forearm extensors — radial / outer forearm (hands hang beside hips)
FOREARM_EXT_L = R(
    [
        (488, 500),
        (500, 504),
        (510, 520),
        (520, 555),
        (528, 600),
        (532, 640),
        (530, 658),
        (520, 660),
        (514, 640),
        (506, 590),
        (498, 545),
        (490, 515),
    ]
)

# Forearm flexors — ulnar / inner forearm
FOREARM_FLEX_L = R(
    [
        (470, 505),
        (484, 508),
        (494, 522),
        (508, 565),
        (516, 615),
        (518, 652),
        (510, 658),
        (500, 620),
        (488, 565),
        (476, 528),
        (470, 512),
    ]
)

# Latissimus — thin wing under armpit on torso side
LATISSIMUS_L = R(
    [
        (438, 390),
        (448, 398),
        (450, 420),
        (446, 450),
        (438, 468),
        (430, 462),
        (432, 430),
        (436, 400),
    ]
)

# Serratus slips — three finger-like bands under pec (folded into core)
SERRATUS_1_L = R(
    [
        (418, 398),
        (432, 394),
        (444, 398),
        (446, 408),
        (438, 414),
        (424, 416),
        (416, 410),
    ]
)
SERRATUS_2_L = R(
    [
        (410, 418),
        (424, 414),
        (438, 418),
        (440, 428),
        (430, 434),
        (416, 434),
        (408, 426),
    ]
)
SERRATUS_3_L = R(
    [
        (402, 436),
        (416, 432),
        (432, 436),
        (434, 446),
        (422, 452),
        (408, 452),
        (400, 444),
    ]
)

# Rectus abdominis packs — tendinous intersections & linea alba
# Midline edge sits just right of AXIS (anatomical left)
ABS_1_L = R(
    [
        (362, 390),
        (380, 388),
        (392, 392),
        (398, 404),
        (396, 418),
        (388, 426),
        (372, 428),
        (362, 426),
    ]
)
ABS_2_L = R(
    [
        (362, 430),
        (386, 428),
        (398, 434),
        (400, 450),
        (394, 462),
        (380, 466),
        (362, 464),
    ]
)
ABS_3_L = R(
    [
        (362, 468),
        (386, 466),
        (398, 472),
        (400, 488),
        (394, 500),
        (378, 502),
        (362, 500),
    ]
)
ABS_4_L = R(
    [
        (362, 504),
        (384, 504),
        (398, 510),
        (400, 540),
        (394, 570),
        (382, 595),
        (370, 610),
        (362, 612),
    ]
)

# External oblique — side of waist inside torso silhouette (not the hanging arm)
OBLIQUE_L = R(
    [
        (400, 438),
        (420, 436),
        (438, 446),
        (446, 462),
        (448, 495),
        (446, 530),
        (438, 560),
        (422, 582),
        (402, 596),
        (388, 590),
        (384, 560),
        (388, 515),
        (394, 470),
        (396, 450),
    ]
)

# Adductors — inner thigh (folded into quads for highlight groups)
ADDUCTOR_L = R(
    [
        (368, 632),
        (385, 628),
        (396, 640),
        (400, 675),
        (398, 725),
        (392, 775),
        (382, 798),
        (372, 785),
        (366, 730),
        (364, 675),
    ]
)

# Rectus femoris — central teardrop of front thigh
RECTUS_FEMORIS_L = R(
    [
        (400, 630),
        (416, 626),
        (430, 634),
        (436, 670),
        (438, 720),
        (434, 770),
        (424, 815),
        (414, 830),
        (406, 820),
        (400, 770),
        (398, 710),
        (398, 655),
    ]
)

# Vastus lateralis — outer thigh to silhouette
VASTUS_LAT_L = R(
    [
        (430, 626),
        (446, 628),
        (458, 642),
        (464, 670),
        (466, 710),
        (462, 760),
        (450, 810),
        (438, 840),
        (428, 848),
        (426, 825),
        (434, 775),
        (438, 720),
        (436, 670),
        (430, 640),
    ]
)

# Vastus medialis — teardrop above medial knee
VASTUS_MED_L = R(
    [
        (386, 735),
        (400, 728),
        (410, 740),
        (414, 780),
        (412, 825),
        (404, 845),
        (392, 848),
        (384, 835),
        (382, 795),
        (382, 755),
    ]
)

# Tibialis anterior — front/lateral shin column
TIBIALIS_L = R(
    [
        (408, 865),
        (424, 858),
        (438, 866),
        (448, 890),
        (452, 930),
        (450, 970),
        (440, 1010),
        (428, 1045),
        (418, 1060),
        (410, 1050),
        (412, 1000),
        (414, 940),
        (410, 890),
    ]
)

# Medial gastrocnemius — inner calf belly
GASTROC_MED_L = R(
    [
        (372, 875),
        (390, 868),
        (404, 876),
        (408, 910),
        (406, 960),
        (398, 1005),
        (386, 1035),
        (374, 1030),
        (368, 990),
        (366, 940),
        (368, 895),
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
