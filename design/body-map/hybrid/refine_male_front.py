#!/usr/bin/env python3
"""
Hand-refine male-front muscle mask polygons against assets/body-map/male-front.jpg.

Coordinates are image pixels (origin top-left, 720x1280). Anatomical left = image
right (higher x). Axis of symmetry ≈ 360.
"""

from __future__ import annotations

import json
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


def _body_mask():
    """Lazy-load grayscale + simple body mask for silhouette clamps."""
    import numpy as np

    if not hasattr(_body_mask, "_cache"):
        gray = np.array(Image.open(IMAGE_PATH).convert("L"))
        _body_mask._cache = gray
    return _body_mask._cache


def clamp_outer(
    points: list[list[float]],
    inset: float = 2.0,
    x_lo: float = 200,
    x_hi: float = 560,
) -> list[list[float]]:
    """Pull anatomical-left outer vertices inside the figure (high-x side)."""
    import numpy as np

    gray = _body_mask()
    out = []
    for x, y in points:
        yi = int(round(y))
        yi = max(0, min(gray.shape[0] - 1, yi))
        row = gray[yi]
        xs = np.where(row > 20)[0]
        if len(xs) == 0:
            out.append([x, y])
            continue
        band = xs[(xs >= x_lo) & (xs <= x_hi)]
        if len(band) == 0:
            band = xs
        sil_r = float(band.max())
        nx = min(x, sil_r - inset)
        out.append([round(nx, 1), y])
    return out


# ---------------------------------------------------------------------------
# Hand-digitized anatomical-LEFT polygons (image right). Mirrored for -r.
# Vertices follow dark fiber valleys / silhouette; clockwise-ish from top.
# ---------------------------------------------------------------------------

# Shared deltopectoral groove (pec outer == front-delt inner), dark valley
GROOVE_L = [
    (448, 296),
    (454, 308),
    (458, 318),
    (462, 330),
    (466, 345),
    (468, 358),
    (464, 370),
    (460, 380),
    (454, 390),
]

# Upper traps visible beside neck / above clavicle
TRAPEZIUS_L = R(
    [
        (366, 244),
        (380, 246),
        (398, 254),
        (420, 266),
        (440, 278),
        (450, 288),
        (436, 292),
        (410, 286),
        (386, 276),
        (370, 264),
        (364, 252),
    ]
)

# Pectoralis major — clavicle → groove → lower pec sweep → sternum
PECTORAL_L = R(
    [
        (361, 286),
        (378, 276),
        (398, 272),
        (420, 274),
        (438, 282),
        (448, 292),
        *GROOVE_L,
        (446, 394),
        (436, 400),
        (422, 406),
        (408, 408),
        (392, 408),
        (376, 404),
        (366, 398),
        (361, 390),
    ]
)

# Front/side delt shared split (dark valley between heads)
DELT_SPLIT_L = [
    (484, 288),
    (490, 305),
    (492, 325),
    (492, 350),
    (490, 375),
    (484, 395),
    (476, 408),
]

# Anterior deltoid — groove shared with pec; outer edge = DELT_SPLIT
DELTOID_FRONT_L = R(
    [
        (448, 286),
        (466, 282),
        *DELT_SPLIT_L,
        (462, 404),
        *list(reversed(GROOVE_L)),
    ]
)

# Lateral deltoid — outer shoulder; inner edge = DELT_SPLIT
DELTOID_SIDE_L = R(
    [
        # Down the shared front/side valley, then UP the outer silhouette.
        *DELT_SPLIT_L,
        (494, 410),
        (504, 398),
        (510, 380),
        (512, 360),
        (512, 340),
        (510, 320),
        (506, 304),
        (496, 292),
    ]
)

# Biceps — medial upper-arm belly (meets delt insertion ~y=405)
BICEPS_L = R(
    [
        (466, 398),
        (480, 404),
        (492, 418),
        (500, 438),
        (504, 465),
        (504, 492),
        (498, 514),
        (486, 522),
        (474, 516),
        (468, 490),
        (464, 455),
        (464, 420),
        (464, 402),
    ]
)

# Lateral triceps — outer upper arm
TRICEPS_LATERAL_L = R(
    [
        (494, 408),
        (508, 414),
        (520, 428),
        (526, 450),
        (530, 478),
        (528, 504),
        (518, 516),
        (506, 512),
        (500, 485),
        (498, 450),
        (496, 422),
    ]
)

# Forearm extensors — radial / outer
FOREARM_EXT_L = R(
    [
        (510, 516),
        (522, 524),
        (534, 548),
        (542, 580),
        (548, 615),
        (550, 642),
        (544, 660),
        (532, 662),
        (524, 640),
        (518, 600),
        (512, 555),
        (508, 528),
    ]
)

# Forearm flexors — ulnar / inner
FOREARM_FLEX_L = R(
    [
        (474, 516),
        (490, 518),
        (502, 532),
        (514, 568),
        (522, 608),
        (526, 642),
        (524, 660),
        (512, 662),
        (502, 628),
        (488, 578),
        (476, 542),
        (472, 522),
    ]
)

# Latissimus — thin side wing under armpit (front-visible only)
LATISSIMUS_L = R(
    [
        (454, 388),
        (464, 396),
        (468, 416),
        (466, 448),
        (458, 478),
        (448, 492),
        (438, 488),
        (436, 468),
        (442, 432),
        (448, 404),
        (452, 392),
    ]
)

# Serratus — three diagonal finger slips under pec
SERRATUS_1_L = R(
    [
        (422, 398),
        (438, 394),
        (452, 398),
        (458, 408),
        (452, 416),
        (438, 420),
        (424, 418),
        (418, 408),
    ]
)
SERRATUS_2_L = R(
    [
        (412, 416),
        (428, 412),
        (446, 418),
        (452, 428),
        (446, 438),
        (428, 440),
        (414, 434),
        (408, 424),
    ]
)
SERRATUS_3_L = R(
    [
        (404, 434),
        (420, 430),
        (440, 436),
        (446, 446),
        (438, 456),
        (418, 458),
        (406, 450),
        (400, 442),
    ]
)

# Abs packs — shared horizontal seams at tendinous intersections
ABS_1_L = R(
    [
        (361, 398),
        (376, 392),
        (392, 394),
        (404, 402),
        (410, 416),
        (412, 430),
        (408, 444),
        (390, 446),
        (372, 446),
        (361, 444),
    ]
)
ABS_2_L = R(
    [
        (361, 446),
        (372, 446),
        (390, 446),
        (408, 444),
        (412, 456),
        (414, 468),
        (410, 480),
        (396, 486),
        (376, 486),
        (361, 486),
    ]
)
ABS_3_L = R(
    [
        (361, 486),
        (376, 486),
        (396, 486),
        (410, 480),
        (414, 496),
        (412, 510),
        (406, 522),
        (390, 524),
        (372, 524),
        (361, 524),
    ]
)
ABS_4_L = R(
    [
        (361, 524),
        (372, 524),
        (390, 524),
        (406, 522),
        (412, 540),
        (410, 565),
        (400, 590),
        (384, 608),
        (368, 616),
        (361, 618),
    ]
)

# Oblique — medial edge butts abs at semilunaris (~x=414); stay inside torso
OBLIQUE_L = R(
    [
        (414, 444),
        (428, 448),
        (438, 460),
        (444, 480),
        (446, 510),
        (444, 540),
        (436, 568),
        (422, 590),
        (410, 600),
        (400, 598),
        # climb medial edge along semilunaris (do not invade abs packs)
        (404, 575),
        (410, 545),
        (414, 510),
        (414, 470),
    ]
)

# Adductors — medial thigh (groin → above medial knee), on-leg only
ADDUCTOR_L = R(
    [
        (366, 638),
        (382, 630),
        (394, 640),
        (398, 670),
        (396, 710),
        (390, 750),
        (382, 780),
        (374, 790),
        (368, 775),
        (366, 730),
        (366, 680),
    ]
)

# Shared boundary between rectus (lateral) and vastus medialis (medial)
VM_SPLIT_L = [
    (404, 755),
    (408, 780),
    (410, 810),
    (410, 835),
]

# Rectus femoris — central teardrop → patellar tendon
RECTUS_FEMORIS_L = R(
    [
        (396, 626),
        (414, 620),
        (428, 630),
        (434, 660),
        (436, 700),
        (434, 745),
        (428, 785),
        (420, 820),
        (412, 838),
        *list(reversed(VM_SPLIT_L)),
        (398, 740),
        (394, 700),
        (392, 660),
        (392, 645),
    ]
)

# Vastus lateralis — outer thigh, 2px inside leg silhouette
VASTUS_LAT_L = R(
    [
        (428, 622),
        (446, 624),
        (458, 638),
        (466, 665),
        (470, 700),
        (472, 735),
        (468, 775),
        (456, 815),
        (440, 848),
        (428, 854),
        (424, 835),
        (430, 790),
        (434, 740),
        (434, 680),
        (430, 640),
    ]
)

# Vastus medialis — teardrop above medial knee; lateral edge = VM_SPLIT
VASTUS_MED_L = R(
    [
        (388, 752),
        (400, 748),
        *VM_SPLIT_L,
        (404, 852),
        (394, 860),
        (384, 848),
        (380, 820),
        (380, 785),
        (384, 765),
    ]
)

# Shared shin valley between tibialis (lateral) and medial gastroc
SHIN_SPLIT_L = [
    (414, 860),
    (416, 900),
    (416, 940),
    (414, 980),
    (410, 1020),
    (406, 1050),
]

# Tibialis — anterior + lateral shin to outer silhouette
TIBIALIS_L = R(
    [
        (414, 854),
        (432, 848),
        (450, 858),
        (462, 882),
        (468, 918),
        (468, 955),
        (462, 995),
        (450, 1035),
        (436, 1065),
        (422, 1070),
        *list(reversed(SHIN_SPLIT_L)),
    ]
)

# Medial gastrocnemius — inner calf belly (on-leg; shared shin split with tibialis)
# Medial edge stays ≥ ~400 so it never falls into the inter-leg gap.
GASTROC_MED_L = R(
    [
        (400, 856),
        (414, 854),
        *SHIN_SPLIT_L,
        (402, 1040),
        (398, 1010),
        (398, 970),
        (400, 920),
        (400, 880),
    ]
)


# Piece table: id → (muscle, side, points). Right side mirrored from left.
LEFT_DEFS: list[tuple[str, str, list[list[float]]]] = [
    ("trapezius-l", "back", TRAPEZIUS_L),
    ("pectoral-l", "chest", PECTORAL_L),
    ("deltoid-front-l", "shoulders", DELTOID_FRONT_L),
    ("deltoid-side-l", "shoulders", clamp_outer(DELTOID_SIDE_L)),
    ("biceps-l", "biceps", BICEPS_L),
    ("triceps-lateral-l", "triceps", clamp_outer(TRICEPS_LATERAL_L)),
    ("forearm-extensors-l", "forearms", clamp_outer(FOREARM_EXT_L)),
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
    # Leg clamps use x_hi=490 so hanging arms don't inflate the silhouette.
    ("vastus-lateralis-l", "quads", clamp_outer(VASTUS_LAT_L, x_lo=360, x_hi=490)),
    ("vastus-medialis-l", "quads", VASTUS_MED_L),
    ("tibialis-l", "calves", clamp_outer(TIBIALIS_L, x_lo=360, x_hi=490)),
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
        "forearms",  # flexor/extensor split is simplified vs many visible compartments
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
            "refined": "Hand-digitized against male-front.jpg fiber valleys (2026-12-05).",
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
