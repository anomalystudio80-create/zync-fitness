#!/usr/bin/env python3
"""
Hand-refine female-back muscle mask polygons against assets/body-map/female-back.jpg.

Coordinates are image pixels (origin top-left, 720x1280). On the BACK view,
piece ids ending in -l sit on image left (lower x). Axis of symmetry ≈ 360.

Female proportions differ from male-back (narrower shoulders, wider hips, lower
glute fold). Polygons are traced against THIS raster's fiber valleys — not a
blind copy or warp of male-back points. Adjacent pieces share border vertices
to keep overlaps minimal.
"""

from __future__ import annotations

import json
import shutil
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[3]
JSON_PATH = Path(__file__).resolve().parent / "female-back.json"
IMAGE_PATH = ROOT / "assets" / "body-map" / "female-back.jpg"
OVERLAY_DESIGN = Path(__file__).resolve().parent / "female-back-overlay.png"
ARTIFACTS = Path("/opt/cursor/artifacts")
AXIS = 360.0


def mirror(points: list[list[float]]) -> list[list[float]]:
    """Mirror image-left (-l) points across AXIS to image-right (-r)."""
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
# Hand-digitized IMAGE-LEFT polygons (-l). Mirrored for -r.
# Vertices follow dark fiber valleys / silhouette; clockwise-ish from top.
# Shared border vertices keep adjacent fills from overlapping.
# ---------------------------------------------------------------------------

S = 358.0  # left-of-axis midline seam (avoids L/R double-cover on spine)

# Trapezius — kite: fans to acromion, then notches back along scapular spine
# so infraspinatus sits in the lateral bay (not under the trap fill).
TRAPEZIUS_L = R(
    [
        (S, 230),
        (346, 234),
        (332, 246),
        (316, 262),
        (298, 276),
        (280, 286),
        (266, 294),  # upper-trap tip at acromial angle (female: less wide)
        # fold back along scapular spine / trap–infra valley
        (280, 302),
        (296, 310),
        (308, 322),
        (314, 340),
        (318, 362),
        (326, 398),
        (336, 438),
        (346, 468),
        (352, 482),
        (S, 486),  # lower tip on spine (female: slightly lower)
        (S, 380),
        (S, 290),
    ]
)

# Infraspinatus — fossa below scapular spine, medial of rear delt
INFRASPINATUS_L = R(
    [
        (308, 322),  # shared trap
        (296, 310),
        (280, 302),
        (266, 294),  # shared upper tip with trap / rear-delt top
        (258, 306),  # rear-delt medial groove
        (254, 324),
        (256, 344),
        (268, 356),  # onto teres top
        (288, 358),
        (304, 352),
        (314, 340),
        (318, 330),
    ]
)

# Teres major — thin band under infra, above lat / long-head origin
TERES_MAJOR_L = R(
    [
        (268, 356),
        (288, 358),
        (304, 352),
        (314, 340),
        (318, 362),  # trap lateral continues
        (326, 380),
        (318, 392),
        (300, 396),
        (280, 394),
        (264, 384),
        (258, 370),
        (260, 360),
    ]
)

# Posterior deltoid — teardrop; lateral edge shared with side delt
# Shared seam (top→bottom): (240,290) (236,308) (234,330) (236,355) (240,378)
DELTOID_REAR_L = R(
    [
        (266, 294),
        (252, 288),
        (240, 290),  # seam top
        (236, 308),
        (234, 330),
        (236, 355),
        (240, 378),
        (250, 390),  # inferior tip into triceps
        (262, 386),
        (266, 368),
        (260, 360),
        (256, 344),
        (254, 324),
        (258, 306),
    ]
)

# Lateral deltoid — outer shoulder; hug silhouette (~218–228)
DELTOID_SIDE_L = R(
    [
        (240, 290),  # seam top
        (228, 284),
        (220, 292),
        (218, 310),
        (218, 336),
        (218, 360),
        (220, 384),
        (226, 404),
        (234, 412),
        (242, 404),
        (240, 378),  # seam bottom
        (236, 355),
        (234, 330),
        (236, 308),
    ]
)

# Latissimus — wing under teres to iliac; medial seam tracks outside lower trap
LATISSIMUS_L = R(
    [
        (264, 384),
        (280, 394),
        (300, 396),
        (318, 392),
        (326, 380),
        (326, 398),  # outside lower-trap lateral
        (336, 438),
        (346, 468),
        (352, 482),
        (350, 500),  # hand off to erector lateral
        (346, 520),
        (340, 542),
        (328, 556),
        (308, 564),
        (288, 556),
        (272, 532),
        (260, 498),
        (254, 458),
        (254, 422),
        (258, 400),
        (262, 388),
    ]
)

# Erector spinae — column below trap tip, above sacrum
ERECTOR_L = R(
    [
        (S, 488),
        (352, 486),
        (350, 500),  # shared with lat handoff
        (346, 520),
        (340, 542),
        (338, 565),
        (344, 582),
        (352, 590),
        (S, 590),  # sacral handoff to glute max
        (S, 540),
    ]
)

# External oblique — flank above glute medius, lateral of lat tip
# Bottom stays above medius top (~y=574) to avoid deep overlap.
OBLIQUE_L = R(
    [
        (300, 548),
        (318, 544),
        (334, 548),
        (344, 558),
        (340, 568),
        (324, 574),
        (304, 574),
        (286, 568),
        (278, 558),
        (286, 550),
    ]
)

# Triceps long head — medial belly; lateral seam shared with lateral head
TRICEPS_LONG_L = R(
    [
        (250, 390),
        (262, 386),
        (266, 368),
        (264, 384),
        (258, 400),
        (254, 422),
        (254, 458),
        (256, 492),
        (250, 516),
        (240, 520),
        (232, 512),  # seam
        (232, 470),
        (232, 430),
        (236, 402),
    ]
)

# Triceps lateral head — outer belly; medial seam shared with long head
TRICEPS_LATERAL_L = R(
    [
        (232, 412),
        (240, 406),
        (242, 384),
        (240, 374),
        (236, 402),
        (232, 430),  # seam
        (232, 470),
        (232, 512),
        (222, 520),
        (214, 510),
        (210, 475),
        (212, 435),
        (216, 412),
        (224, 404),
    ]
)

# Forearm extensors — outer/radial; medial seam shared with flexors
FOREARM_EXT_L = R(
    [
        (210, 518),
        (222, 522),  # seam start
        (226, 540),
        (218, 585),
        (208, 625),
        (198, 655),
        (192, 662),  # seam end
        (184, 652),
        (180, 620),
        (188, 570),
        (198, 535),
        (204, 520),
    ]
)

# Forearm flexors — inner/ulnar; shares lateral seam with extensors
FOREARM_FLEX_L = R(
    [
        (222, 522),
        (238, 526),
        (242, 545),
        (232, 585),
        (218, 625),
        (204, 655),
        (194, 662),
        (192, 662),  # seam
        (198, 655),
        (208, 625),
        (218, 585),
        (226, 540),
    ]
)

# Gluteus medius — upper-outer hip fan; lower seam shared with maximus
# Top starts just below oblique bottom (~y=574).
GLUTEUS_MEDIUS_L = R(
    [
        (278, 576),
        (300, 574),
        (320, 580),
        (326, 592),
        (316, 604),
        (296, 608),
        (274, 608),
        (258, 598),
        (256, 586),
        (266, 578),
    ]
)

# Gluteus maximus — wider female cheek; curved gluteal fold ~y=710–728
# Upper-outer seam shared with medius
GLUTEUS_MAXIMUS_L = R(
    [
        (S, 590),
        (352, 590),
        (340, 592),
        (322, 598),
        (316, 604),  # medius seam
        (296, 608),
        (274, 608),
        (258, 598),
        (244, 618),
        (236, 648),
        (234, 678),
        (240, 702),
        (254, 718),
        (274, 726),
        (298, 730),
        (322, 728),
        (344, 716),
        (S, 702),
        (S, 645),
    ]
)

# Hamstring outer (biceps femoris) — medial seam ~x=292 with inner
# Top follows curved gluteal fold
HAMSTRING_OUTER_L = R(
    [
        (240, 708),
        (254, 720),
        (274, 728),
        (288, 734),
        (292, 760),  # valley seam
        (292, 805),
        (290, 850),
        (282, 880),
        (268, 878),
        (254, 835),
        (244, 780),
        (238, 735),
    ]
)

# Hamstring inner — shares valley seam with outer
HAMSTRING_INNER_L = R(
    [
        (292, 732),
        (310, 728),
        (328, 732),
        (340, 748),
        (342, 780),
        (336, 825),
        (324, 865),
        (310, 882),
        (296, 878),
        (292, 850),  # valley seam
        (292, 805),
        (292, 760),
    ]
)

# Gastrocnemius medial — lateral seam is the central calf valley
GASTROC_MED_L = R(
    [
        (296, 886),
        (314, 882),
        (328, 894),
        (332, 930),
        (328, 975),
        (318, 1008),
        (306, 1016),
        (296, 1010),
        (292, 990),  # valley seam
        (292, 950),
        (292, 915),
        (292, 890),
    ]
)

# Gastrocnemius lateral — shares central calf valley seam at x≈292
GASTROC_LAT_L = R(
    [
        (256, 890),
        (276, 882),
        (292, 890),  # valley seam
        (292, 915),
        (292, 950),
        (292, 990),
        (278, 1012),
        (264, 1016),
        (252, 1004),
        (248, 960),
        (248, 915),
        (252, 894),
    ]
)

# Soleus — distal Achilles taper under gastroc
SOLEUS_L = R(
    [
        (280, 1014),
        (302, 1014),
        (316, 1028),
        (314, 1065),
        (304, 1095),
        (292, 1100),
        (280, 1082),
        (274, 1045),
        (276, 1022),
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
    # Image-left half going down from crown (female: narrower shoulders, wider hips),
    # then mirrored climb back up. Sampled from thresh≈25 body-mask edges.
    left_down = [
        (360, 88),
        (346, 90),
        (330, 100),
        (318, 118),
        (310, 145),
        (306, 175),
        (312, 205),
        (322, 230),
        (318, 248),
        (295, 268),
        (265, 282),
        (235, 298),
        (222, 325),
        (218, 360),
        (212, 400),
        (200, 450),
        (186, 500),
        (180, 550),
        (174, 600),
        (168, 650),
        (176, 700),  # hand / wrist tuck
        (210, 720),
        (238, 735),
        (248, 780),
        (254, 830),
        (256, 880),
        (250, 930),
        (248, 980),
        (252, 1030),
        (260, 1075),
        (270, 1110),
        (285, 1140),
        (310, 1160),
        (335, 1170),
        (355, 1165),
        (360, 1150),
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

    for p in new_pieces:
        if not point_in_poly(p["cx"], p["cy"], p["points"]):
            print(f"WARN centroid outside: {p['id']} ({p['cx']},{p['cy']})")

    approximate = [
        "infraspinatus",  # scapular fossa soft under rear delt; medial tip soft
        "teres-major",  # thin band; shared border with lat / long head is soft
        "oblique",  # flank wrap partially foreshortened on back view
        "forearm-flexors",  # ulnar belly partly occluded behind extensors
        "soleus",  # only distal Achilles taper visible below gastroc
        "gluteus-medius",  # upper hip fan blends into maximus / oblique
    ]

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
            "refined": "Hand-digitized against female-back.jpg fiber valleys (2026-05).",
            "approximate": approximate,
            "upscale": existing.get("notes", {}).get(
                "upscale",
                "720px base; mild upscale on 3x displays is expected.",
            ),
        },
    }

    JSON_PATH.write_text(json.dumps(data, indent=2) + "\n")
    print(f"wrote {JSON_PATH} ({len(new_pieces)} pieces)")

    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    overlay_art = ARTIFACTS / "female-back-mask-overlay.png"
    align_art = ARTIFACTS / "female-back-alignment.png"
    render_overlay(data, overlay_art, fills=True)
    render_alignment(data, align_art)
    shutil.copy(overlay_art, OVERLAY_DESIGN)
    print(f"copied {OVERLAY_DESIGN}")

    img = Image.open(overlay_art)
    crops = {
        "qa-shoulder": (180, 250, 360, 430),
        "qa-scap": (240, 270, 420, 490),
        "qa-lat": (200, 390, 400, 590),
        "qa-glute": (200, 550, 420, 760),
        "qa-ham": (220, 710, 400, 910),
        "qa-calf": (220, 870, 400, 1130),
        "qa-arm": (160, 290, 290, 690),
    }
    qa_dir = Path("/tmp/fb-qa")
    qa_dir.mkdir(exist_ok=True)
    for name, box in crops.items():
        img.crop(box).save(qa_dir / f"{name}.png")
        print(f"qa {name}")


if __name__ == "__main__":
    main()
