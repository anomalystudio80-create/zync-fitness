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
# Adjacent pieces share exact border vertices to keep overlaps minimal.
# ---------------------------------------------------------------------------

S = 358.0  # left-of-axis midline seam (avoids L/R double-cover on spine)

# Trapezius — kite: fans to acromion, then notches back along scapular spine
# so infraspinatus sits in the lateral bay (not under the trap fill).
TRAPEZIUS_L = R(
    [
        (S, 226),
        (348, 230),
        (334, 240),
        (318, 254),
        (300, 268),
        (282, 278),
        (264, 286),  # upper-trap tip at acromial angle
        # fold back along scapular spine / trap–infra valley
        (278, 294),
        (294, 300),
        (308, 310),
        (316, 326),
        (320, 348),
        (326, 378),
        (334, 408),
        (344, 434),
        (352, 450),
        (S, 458),  # lower tip on spine
        (S, 360),
        (S, 280),
    ]
)

# Infraspinatus — triangular fossa below scapular spine, medial of rear delt
INFRASPINATUS_L = R(
    [
        (308, 310),  # shared trap
        (294, 300),
        (278, 294),
        (264, 286),  # shared upper tip with trap / rear-delt top
        (258, 300),  # rear-delt medial groove
        (254, 318),
        (256, 338),
        (268, 352),  # onto teres top (diagonal)
        (288, 354),
        (306, 348),
        (318, 336),
        (320, 324),
    ]
)

# Teres major — diagonal band under infra, above lat / long-head origin
TERES_MAJOR_L = R(
    [
        (268, 352),
        (288, 354),
        (306, 348),
        (318, 336),
        (320, 348),  # trap lateral continues
        (326, 364),
        (320, 376),
        (302, 382),
        (282, 380),
        (264, 372),
        (256, 360),
        (260, 352),
    ]
)

# Posterior deltoid — teardrop; lateral edge shared with side delt
DELTOID_REAR_L = R(
    [
        (264, 286),
        (252, 278),
        (238, 280),  # side/rear split top
        (232, 294),
        (230, 316),
        (230, 340),
        (232, 362),
        (248, 378),  # inferior tip into triceps
        (260, 374),
        (266, 358),
        (260, 352),
        (256, 338),
        (254, 318),
        (258, 300),
    ]
)

# Lateral deltoid — outer shoulder; stop at delt/triceps horizontal valley
# Medial seam shared with rear: (238,280)→(232,294)→(230,316)→(230,340)→(232,362)
DELTOID_SIDE_L = R(
    [
        (238, 280),
        (226, 274),
        (216, 282),
        (212, 300),
        (210, 324),
        (210, 348),
        (214, 368),
        (222, 378),  # insertion / triceps valley
        (232, 362),  # seam
        (230, 340),
        (230, 316),
        (232, 294),
    ]
)

# Latissimus — wing under teres to iliac; medial seam tracks outside lower trap
# then against erector below the tip.
LATISSIMUS_L = R(
    [
        (264, 372),
        (282, 380),
        (302, 382),
        (320, 376),
        (326, 364),
        (326, 378),  # outside lower-trap lateral
        (334, 408),
        (344, 434),
        (352, 450),
        (348, 470),  # hand off to erector lateral
        (342, 490),
        (336, 515),
        (332, 540),
        (318, 548),
        (298, 540),
        (276, 518),
        (258, 482),
        (250, 448),
        (248, 412),
        (254, 388),
        (260, 376),
    ]
)

# Erector spinae — column below trap tip, above sacrum; lateral vs lat
ERECTOR_L = R(
    [
        (S, 460),
        (352, 458),
        (348, 470),  # shared with lat handoff
        (342, 490),
        (336, 515),
        (332, 540),
        (338, 556),
        (350, 560),
        (S, 560),  # sacral handoff to glute max
        (S, 510),
    ]
)

# External oblique — flank above glute medius, lateral of lat tip / erector
# Lower seam shared with glute medius top. Stay lateral of erector (~x≤330).
OBLIQUE_L = R(
    [
        (318, 548),
        (328, 540),
        (330, 520),
        (332, 532),
        (328, 548),
        (316, 558),
        (300, 560),
        (282, 556),
        (270, 548),
        (278, 540),
        (296, 540),
        (310, 544),
    ]
)

# Triceps long head — medial belly; lateral seam shared with lateral head
TRICEPS_LONG_L = R(
    [
        (248, 378),
        (260, 374),
        (264, 372),
        (254, 388),
        (248, 412),
        (248, 448),
        (250, 482),
        (246, 508),
        (236, 514),
        (228, 508),  # seam
        (228, 470),
        (228, 430),
        (228, 400),
        (232, 386),
    ]
)

# Triceps lateral head — outer belly; rises to delt insertion valley
TRICEPS_LATERAL_L = R(
    [
        (222, 378),  # under side-delt insertion
        (232, 362),
        (232, 386),
        (228, 400),  # seam with long head
        (228, 430),
        (228, 470),
        (228, 508),
        (218, 514),
        (210, 506),
        (206, 475),
        (208, 435),
        (210, 405),
        (214, 388),
    ]
)

# Forearm extensors — outer/radial (posterior-lateral)
# Medial seam shared with flexors.
FOREARM_EXT_L = R(
    [
        (208, 512),
        (218, 516),  # seam start
        (222, 534),
        (216, 578),
        (208, 618),
        (200, 648),
        (194, 656),  # seam end
        (186, 648),
        (182, 618),
        (188, 570),
        (196, 532),
        (202, 514),
    ]
)

# Forearm flexors — inner/ulnar; shares lateral seam with extensors
# Keep medial edge inside the forearm (avoid the arm–torso gap).
FOREARM_FLEX_L = R(
    [
        (218, 516),
        (230, 520),
        (236, 540),
        (228, 580),
        (216, 620),
        (204, 650),
        (194, 656),  # seam
        (200, 648),
        (208, 618),
        (216, 578),
        (222, 534),
    ]
)

# Gluteus medius — upper-outer hip fan
# Top seam = oblique bottom; lower seam shared with maximus.
GLUTEUS_MEDIUS_L = R(
    [
        (270, 548),  # shared oblique
        (282, 556),
        (300, 560),
        (316, 558),
        (328, 548),
        (328, 568),
        (318, 582),
        (300, 590),
        (278, 592),
        (260, 584),
        (256, 568),
        (262, 554),
    ]
)

# Gluteus maximus — to gluteal fold (~y=670–685); medial hard against sacral cleft
# Upper-outer seam shared with medius. Fold curves up toward midline.
GLUTEUS_MAXIMUS_L = R(
    [
        (S, 560),
        (350, 560),
        (338, 564),
        (330, 568),
        (318, 582),  # medius seam
        (300, 590),
        (278, 592),
        (260, 584),
        (254, 605),
        (250, 635),
        (252, 660),
        (262, 676),
        (280, 686),
        (305, 688),
        (330, 682),
        (348, 670),
        (S, 660),
        (S, 610),
    ]
)

# Hamstring outer (biceps femoris) — medial seam ~x=294; tapers into popliteal V
HAMSTRING_OUTER_L = R(
    [
        (256, 692),
        (272, 700),
        (288, 712),
        (294, 750),  # valley seam
        (294, 795),
        (292, 835),
        (282, 858),
        (268, 862),  # lateral popliteal tip
        (256, 830),
        (248, 780),
        (248, 730),
    ]
)

# Hamstring inner — shares valley seam; tapers into medial popliteal tip
HAMSTRING_INNER_L = R(
    [
        (294, 698),
        (312, 704),
        (328, 718),
        (336, 755),
        (330, 800),
        (318, 840),
        (306, 860),
        (294, 862),  # medial popliteal tip / valley end
        (294, 835),
        (294, 795),
        (294, 750),
        (294, 715),
    ]
)

# Gastrocnemius medial — bulbous belly; valley seam ~x=286; top under popliteal
GASTROC_MED_L = R(
    [
        (288, 868),
        (302, 862),
        (314, 872),
        (320, 900),
        (322, 940),
        (318, 980),
        (308, 1006),
        (296, 1012),
        (286, 1004),  # valley seam
        (286, 970),
        (286, 920),
        (286, 880),
    ]
)

# Gastrocnemius lateral — shares central calf valley; outer bulge ~y=920–940
GASTROC_LAT_L = R(
    [
        (250, 870),
        (268, 862),
        (286, 868),  # valley seam
        (286, 880),
        (286, 920),
        (286, 970),
        (286, 1004),
        (272, 1010),
        (256, 1000),
        (242, 960),
        (238, 920),
        (242, 888),
    ]
)

# Soleus — distal Achilles taper under gastroc; inside ankle column
SOLEUS_L = R(
    [
        (278, 1012),
        (296, 1014),
        (302, 1034),
        (298, 1070),
        (290, 1092),
        (280, 1094),
        (270, 1076),
        (266, 1040),
        (270, 1020),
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
    # Outer samples from brightness silhouette (thr≈20), hugging the glow edge.
    left_down = [
        (360, 84),
        (348, 86),
        (334, 94),
        (322, 110),
        (316, 132),
        (314, 160),
        (318, 190),
        (322, 220),
        (300, 245),
        (270, 258),
        (240, 275),
        (220, 295),
        (210, 320),
        (204, 350),
        (200, 380),
        (192, 420),
        (184, 460),
        (172, 500),
        (166, 540),
        (162, 580),
        (160, 620),
        (158, 660),
        (164, 700),
        (200, 725),  # wrist / hand tuck toward hip
        (232, 745),
        (244, 780),
        (250, 820),
        (248, 860),
        (240, 900),
        (234, 940),
        (234, 980),
        (240, 1020),
        (248, 1060),
        (258, 1095),
        (278, 1125),
        (300, 1145),
        (328, 1155),
        (348, 1148),
        (360, 1132),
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
            "refined": "Hand-digitized against male-back.jpg fiber valleys (2026-12).",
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
