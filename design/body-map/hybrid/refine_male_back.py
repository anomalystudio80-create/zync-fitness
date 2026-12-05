#!/usr/bin/env python3
"""
Hand-refine male-back muscle mask polygons against assets/body-map/male-back.jpg.

Coordinates are image pixels (origin top-left, 720x1280). On the BACK view,
anatomical left = image left (lower x). Axis of symmetry ≈ 360.
"""

from __future__ import annotations

import json
import shutil
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[3]
JSON_PATH = Path(__file__).resolve().parent / "male-back.json"
IMAGE_PATH = ROOT / "assets" / "body-map" / "male-back.jpg"
OVERLAY_DESIGN = Path(__file__).resolve().parent / "male-back-overlay.png"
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
# Hand-digitized anatomical-LEFT polygons (image LEFT on back view).
# Vertices follow dark fiber valleys / silhouette; clockwise-ish from top.
# ---------------------------------------------------------------------------

# Trapezius — kite from nuchal line down to mid-back tip on spine
TRAPEZIUS_L = R(
    [
        (358, 228),  # nuchal / upper midline
        (348, 232),
        (336, 242),
        (322, 258),
        (300, 272),  # toward acromion along upper trap
        (278, 280),
        (258, 286),  # outer upper trap near delt groove
        (252, 296),
        (262, 308),  # turn down along trap/scapular border
        (278, 322),
        (292, 348),
        (308, 378),
        (322, 408),
        (338, 432),
        (350, 448),
        (358, 456),  # lower tip near spine
        (358, 400),
        (358, 320),
        (358, 260),
    ]
)

# Infraspinatus — triangular fossa below scapular spine / under rear delt
INFRASPINATUS_L = R(
    [
        (300, 288),  # medial near trap
        (318, 286),
        (338, 290),
        (352, 300),  # toward spine of scapula / delt groove
        (356, 318),
        (348, 338),
        (332, 348),  # lower border above teres
        (312, 350),
        (296, 346),
        (288, 332),
        (290, 310),
        (294, 296),
    ]
)

# Teres major — horizontal band under infraspinatus, above lat
TERES_MAJOR_L = R(
    [
        (292, 350),
        (312, 352),
        (334, 354),
        (350, 358),
        (358, 368),  # into armpit / long-head origin
        (350, 378),
        (330, 380),
        (308, 378),
        (292, 372),
        (286, 362),
        (288, 354),
    ]
)

# Posterior deltoid — teardrop on back of shoulder
DELTOID_REAR_L = R(
    [
        (248, 286),  # top near trap/acromion groove
        (262, 284),
        (278, 288),
        (290, 300),
        (296, 318),
        (298, 340),
        (292, 360),
        (280, 378),  # inferior tip toward triceps
        (268, 386),
        (256, 380),
        (248, 360),
        (244, 336),
        (242, 310),
        (244, 294),
    ]
)

# Lateral deltoid — outer shoulder silhouette
DELTOID_SIDE_L = R(
    [
        (226, 288),
        (238, 284),
        (248, 288),
        (250, 304),
        (250, 330),
        (248, 360),
        (246, 384),
        (240, 400),
        (230, 404),
        (218, 396),
        (210, 372),
        (206, 344),
        (208, 316),
        (214, 298),
    ]
)

# Latissimus — wing from teres down to lumbar / waist
LATISSIMUS_L = R(
    [
        (268, 382),  # under teres / armpit
        (288, 380),
        (308, 384),
        (322, 396),
        (332, 420),  # medial border vs erector
        (338, 450),
        (340, 480),
        (336, 508),
        (326, 528),  # lower tip toward iliac
        (312, 536),
        (296, 528),
        (280, 508),
        (266, 480),
        (256, 450),
        (250, 420),
        (254, 396),
        (260, 386),
    ]
)

# Erector spinae — vertical column beside spine below trap tip
ERECTOR_L = R(
    [
        (358, 458),  # top under trap tip
        (348, 456),
        (338, 462),
        (332, 478),
        (328, 500),
        (326, 530),
        (328, 556),
        (334, 578),
        (342, 592),
        (352, 598),
        (358, 596),
        (358, 540),
        (358, 500),
    ]
)

# External oblique — waist / flank above glute medius
OBLIQUE_L = R(
    [
        (312, 520),
        (328, 528),
        (336, 544),
        (334, 562),
        (322, 572),
        (300, 576),
        (278, 572),
        (266, 560),
        (268, 542),
        (276, 528),
        (290, 520),
        (302, 518),
    ]
)

# Triceps long head — medial belly on back of upper arm
TRICEPS_LONG_L = R(
    [
        (248, 390),
        (262, 392),
        (272, 406),
        (270, 440),
        (264, 472),
        (254, 498),
        (244, 508),
        (234, 502),
        (230, 480),
        (232, 440),
        (236, 410),
        (242, 396),
    ]
)

# Triceps lateral head — outer belly against silhouette
TRICEPS_LATERAL_L = R(
    [
        (230, 400),
        (240, 404),
        (246, 420),
        (244, 460),
        (238, 492),
        (230, 508),
        (220, 510),
        (212, 498),
        (210, 460),
        (214, 424),
        (220, 408),
    ]
)

# Forearm extensors — radial / outer forearm (posterior view: lateral)
FOREARM_EXT_L = R(
    [
        (208, 512),
        (220, 516),
        (226, 532),
        (220, 580),
        (212, 620),
        (206, 650),
        (198, 662),
        (188, 656),
        (184, 630),
        (188, 580),
        (196, 536),
        (202, 518),
    ]
)

# Forearm flexors — ulnar / inner forearm
FOREARM_FLEX_L = R(
    [
        (228, 514),
        (242, 520),
        (246, 536),
        (236, 580),
        (222, 620),
        (210, 654),
        (200, 660),
        (194, 648),
        (200, 600),
        (212, 552),
        (220, 524),
    ]
)

# Gluteus medius — upper-outer hip fan above maximus
GLUTEUS_MEDIUS_L = R(
    [
        (300, 548),
        (318, 552),
        (330, 564),
        (328, 582),
        (314, 592),
        (292, 596),
        (272, 598),
        (258, 590),
        (262, 570),
        (274, 554),
        (288, 548),
    ]
)

# Gluteus maximus — main buttock mass to gluteal fold
GLUTEUS_MAXIMUS_L = R(
    [
        (358, 548),  # sacral / upper midline
        (340, 546),
        (320, 552),
        (300, 562),
        (282, 578),
        (268, 600),
        (258, 628),
        (254, 656),
        (260, 678),
        (276, 696),
        (298, 708),
        (322, 712),
        (342, 708),
        (356, 696),
        (358, 660),
        (358, 600),
    ]
)

# Hamstring outer (biceps femoris) — lateral thigh
HAMSTRING_OUTER_L = R(
    [
        (262, 708),
        (282, 714),
        (298, 724),
        (302, 760),
        (298, 800),
        (290, 840),
        (280, 864),
        (268, 858),
        (258, 820),
        (252, 770),
        (254, 730),
    ]
)

# Hamstring inner (semitendinosus / semimembranosus)
HAMSTRING_INNER_L = R(
    [
        (304, 716),
        (324, 718),
        (340, 728),
        (346, 760),
        (340, 800),
        (328, 840),
        (316, 866),
        (304, 862),
        (296, 830),
        (298, 780),
        (300, 740),
        (302, 722),
    ]
)

# Gastrocnemius medial — inner calf belly
GASTROC_MED_L = R(
    [
        (300, 880),
        (316, 876),
        (328, 886),
        (334, 920),
        (332, 960),
        (324, 996),
        (314, 1012),
        (304, 1008),
        (298, 980),
        (296, 940),
        (296, 900),
    ]
)

# Gastrocnemius lateral — outer calf belly
GASTROC_LAT_L = R(
    [
        (268, 884),
        (286, 876),
        (298, 884),
        (300, 920),
        (296, 960),
        (288, 996),
        (278, 1010),
        (266, 1004),
        (256, 960),
        (254, 920),
        (258, 892),
    ]
)

# Soleus — Achilles taper below gastroc heads
SOLEUS_L = R(
    [
        (292, 1012),
        (312, 1014),
        (318, 1032),
        (314, 1068),
        (306, 1092),
        (296, 1096),
        (286, 1080),
        (280, 1048),
        (282, 1024),
        (286, 1014),
    ]
)


LEFT_DEFS: list[tuple[str, str, list[list[float]]]] = [
    ("trapezius-l", "back", TRAPEZIUS_L),
    ("infraspinatus-l", "back", INFRASPINATUS_L),
    ("teres-major-l", "back", TERES_MAJOR_L),
    ("deltoid-rear-l", "shoulders", DELTOID_REAR_L),
    ("deltoid-side-l", "shoulders", DELTOID_SIDE_L),
    ("latissimus-l", "lats", LATISSIMUS_L),
    ("erector-l", "core", ERECTOR_L),
    ("oblique-l", "core", OBLIQUE_L),
    ("triceps-long-l", "triceps", TRICEPS_LONG_L),
    ("triceps-lateral-l", "triceps", TRICEPS_LATERAL_L),
    ("forearm-extensors-l", "forearms", FOREARM_EXT_L),
    ("forearm-flexors-l", "forearms", FOREARM_FLEX_L),
    ("gluteus-medius-l", "glutes", GLUTEUS_MEDIUS_L),
    ("gluteus-maximus-l", "glutes", GLUTEUS_MAXIMUS_L),
    ("hamstring-outer-l", "hamstrings", HAMSTRING_OUTER_L),
    ("hamstring-inner-l", "hamstrings", HAMSTRING_INNER_L),
    ("gastrocnemius-medial-l", "calves", GASTROC_MED_L),
    ("gastrocnemius-lateral-l", "calves", GASTROC_LAT_L),
    ("soleus-l", "calves", SOLEUS_L),
]


def build_pieces() -> list[dict]:
    pieces: list[dict] = []
    order = [
        "trapezius",
        "deltoid-rear",
        "deltoid-side",
        "infraspinatus",
        "teres-major",
        "latissimus",
        "erector",
        "oblique",
        "triceps-long",
        "triceps-lateral",
        "forearm-extensors",
        "forearm-flexors",
        "gluteus-medius",
        "gluteus-maximus",
        "hamstring-outer",
        "hamstring-inner",
        "gastrocnemius-medial",
        "gastrocnemius-lateral",
        "soleus",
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
    # Anatomical-left half (image left) going down from crown, then mirrored up.
    left_down = [
        (360, 84),
        (348, 86),
        (334, 94),
        (322, 110),
        (316, 132),
        (314, 160),
        (318, 190),
        (326, 220),
        (318, 242),
        (292, 258),
        (260, 272),
        (230, 290),
        (210, 318),
        (200, 350),
        (190, 390),
        (178, 440),
        (164, 500),
        (156, 550),
        (154, 600),
        (158, 650),
        (164, 700),
        (200, 720),  # hand / wrist tuck
        (230, 740),
        (248, 780),
        (252, 820),
        (248, 860),
        (240, 900),
        (236, 940),
        (234, 980),
        (238, 1020),
        (246, 1060),
        (258, 1095),
        (278, 1125),
        (300, 1145),
        (330, 1155),
        (350, 1150),
        (360, 1135),  # midline feet / stance
    ]
    right_up = [[round(2 * AXIS - x, 1), y] for x, y in reversed(left_down[1:-1])]
    full = left_down + right_up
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


def point_in_poly(x: float, y: float, poly: list[list[float]]) -> bool:
    # Ray casting
    n = len(poly)
    inside = False
    j = n - 1
    for i in range(n):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if ((yi > y) != (yj > y)) and (
            x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi
        ):
            inside = not inside
        j = i
    return inside


def main() -> None:
    existing = json.loads(JSON_PATH.read_text())
    pieces = build_pieces()
    by_id = {p["id"]: p for p in pieces}

    # Preserve existing piece order from bootstrap JSON.
    new_pieces = []
    for old in existing["pieces"]:
        refined = by_id[old["id"]]
        # Keep muscle/side from existing (folding already applied).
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

    # Sanity: centroids inside own polygons
    for p in new_pieces:
        if not point_in_poly(p["cx"], p["cy"], p["points"]):
            print(f"WARN centroid outside: {p['id']} ({p['cx']},{p['cy']})")

    approximate = [
        "infraspinatus",  # scapular fossa soft under rear delt; valley soft at medial tip
        "teres-major",  # thin band; shared border with lat / long head is soft
        "oblique",  # flank wrap partially foreshortened on back view
        "forearm-flexors",  # ulnar belly partly occluded behind extensors
        "soleus",  # only distal Achilles taper visible below gastroc
        "gluteus-medius",  # upper hip fan blends into maximus / oblique
    ]

    # Update figure bounds from silhouette extents
    sil = build_silhouette()
    xs = [p[0] for p in sil]
    ys = [p[1] for p in sil]
    figure_bounds = [
        int(min(xs) - 1),
        int(min(ys) - 4),
        int(max(xs) + 1),
        int(max(ys) + 4),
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
            "refined": "Hand-digitized against male-back.jpg fiber valleys (2026-05).",
            "approximate": approximate,
        },
    }

    JSON_PATH.write_text(json.dumps(data, indent=2) + "\n")
    print(f"wrote {JSON_PATH} ({len(new_pieces)} pieces)")

    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    overlay_art = ARTIFACTS / "male-back-mask-overlay.png"
    align_art = ARTIFACTS / "male-back-alignment.png"
    render_overlay(data, overlay_art, fills=True)
    render_alignment(data, align_art)
    shutil.copy(overlay_art, OVERLAY_DESIGN)
    print(f"copied {OVERLAY_DESIGN}")

    # Region crops for visual QA
    img = Image.open(overlay_art)
    crops = {
        "qa-shoulder": (180, 240, 360, 420),
        "qa-scap": (240, 260, 420, 480),
        "qa-lat": (200, 380, 400, 580),
        "qa-glute": (200, 520, 420, 740),
        "qa-ham": (220, 700, 400, 900),
        "qa-calf": (220, 860, 400, 1120),
        "qa-arm": (160, 280, 280, 680),
    }
    qa_dir = Path("/tmp/mb-qa")
    qa_dir.mkdir(exist_ok=True)
    for name, box in crops.items():
        img.crop(box).save(qa_dir / f"{name}.png")
        ARTIFACTS.joinpath(f"mback-{name}.png").write_bytes(
            (qa_dir / f"{name}.png").read_bytes()
        )
        print(f"qa {name}")


if __name__ == "__main__":
    main()
