# Hybrid body map

Raster base images live in `assets/body-map/` (720×1280 JPEG). Per-view mask
JSON in this folder supplies the SVG overlays the app paints for fatigue and
uses as tap hit areas.

## JSON shape

```json
{
  "id": "male-front",
  "model": "male",
  "facing": "front",
  "width": 720,
  "height": 1280,
  "axis": 360,
  "image": "assets/body-map/male-front.jpg",
  "figureBounds": [x0, y0, x1, y1],
  "silhouette": [[x, y], ...],
  "pieces": [
    {
      "id": "pectoral-l",
      "muscle": "chest",
      "side": "l",
      "points": [[x, y], ...],
      "cx": 0,
      "cy": 0,
      "area": 0
    }
  ],
  "notes": { "approximate": [], "upscale": "720px base; mild upscale on 3x displays" }
}
```

Muscle ids are the 12 groups in `src/lib/muscles.ts`. Finer anatomy folds the
same way as `normalizeMuscleGroup`: delt heads → shoulders, obliques/serratus/
erectors → core, adductors → quads, tibialis → calves, traps/rhomboids → back.

## Scripts

- `bootstrap_from_rig.py` — fit the old vector rig into a figure bbox (starting point)
- `preview_overlay.py` — paint mask outlines over a base image for QA
- `refine_*.py` — per-view hand refinement helpers

Rebuild app art after editing JSON:

```bash
npm run build:body-art
```
