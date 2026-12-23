# Zync body map v3: integration (drop-in replacement for v2)

The file layout, view names, mask ids and hit-map encoding are the same as v2, so the existing loader keeps working.
To upgrade, swap the folder and apply the new state settings below.

## What changed vs v2
- **Bodies:** realistic athletic male and toned female, replacing the inflated v2 "fit" bodies. Natural proportions,
  real hands and feet, and subtle muscle relief (pecs, delts, arms, abs, quads, calves, back). The head is a neutral,
  faceless mannequin head.
- **Framing:** the body fills more of the frame (body height is about 94% of the image height; v2 was about 86%).
  It is still full body, head to toe. `manifest.views[v].bodyBBox` gives the exact rect.
- **States:** recovering is now much subtler, loaded is moderate, and cooked is strongest with a pulse. Glow size and
  strength now depend on the band.
- **Positions:** all masks, hit maps, centroids and bboxes were re-rendered for the new framing. Do not mix v2 and v3 files.

## Files
- `bases/<view>@3x.webp|png` is 1080x1920; `@2x` is 720x1280. The body sits on exact #12131A, lit, with no heat.
- `masks/<view>@3x|@2x/<id>.png` are 8-bit greyscale soft weights, pixel-aligned with the base of the same size.
- `hit/<view>_hit_360x640.png`: pixel value = index into `manifest.ids` + 1; 0 means no muscle.
- `previews/*.webp`: the recipe below, rebuilt from the pack files only. This is what the app should look like.
  `female_back_8recovering` is the case from the screenshot.

## State settings (v3)
Bands use the same thresholds as `recoveryBand()`: FRESH_MAX 35, HEATMAP 50, AI_AVOID 60.

| band | fatigue | colour | alpha (final, no 1.45 multiplier) | glow sigma / alpha | core | pulse |
|---|---|---|---|---|---|---|
| ready | 0–35 | none | 0 | none | none | no |
| recovering | 35–50 | #F4BC74 → #F2A85C (soft, desaturated amber) | 0.18 → 0.25, mask^2.0, form 0.25 + 2.6·luma | 6 pt / 0.28 | none | no |
| loaded | 50–60 | #FF8A1A → #FF6A0A | 0.45 → 0.56, mask^1.3, form 0.55 + 1.6·luma | 11 pt / 0.45 | 0.06 | no |
| cooked | 60–100 | #FF5C00 → #FF453A | 0.66 → 0.80, mask^1, form 0.45 + 2.0·luma | 16 pt / 0.65 | 0.12 | yes, 0.82 ↔ 1.0, 1.6 s |
| targeted (pin on a ready muscle) | ≤35 | #6A8AA8 | 0.30, mask^1.6 | 6 pt / 0.22 | none | no |

The same values are in machine-readable form as `manifest.states.HEAT_RAMP_V3` and `bands`. The simplest code change
is to add a `BODY_MAP_RAMP` in `src/lib/heat.ts` with these stops and use it only for the body map, so legends and other
screens keep `HEAT_RAMP`. Then drop the `* 1.45` strength.

## Compositing (react-native-skia)
1. Draw the base.
2. **Tint (form-preserving):** for each visible muscle with alpha > 0,
   `a = mask^maskPower * alpha * (floor + gain * luma(base))`, then `out = screen(base, color * a)`.
   floor/gain per band: loaded 0.55/1.6, cooked 0.45/2.0 (pecs and abs still read through the heat), targeted 0.70/1.2.
   Recovering uses 0.25/2.6, so it reads as warm light on the muscle's
   highlights rather than a flat stain; that matters when 8 zones recover at once.
   Tying the tint to base luminance keeps highlights and shadows visible inside the glow, so the body form survives
   even at cooked. Use a RuntimeEffect:
   ```glsl
   uniform shader base; uniform shader mask; uniform half3 color; uniform half alpha;
   uniform half maskPower; uniform half formFloor; uniform half formGain;
   half4 main(float2 p) {
     half3 b = base.eval(p).rgb; half m = pow(mask.eval(p).r, maskPower);
     half L = dot(b, half3(0.2126, 0.7152, 0.0722));
     half a = clamp(m * alpha * (formFloor + formGain * L), 0.0, 1.0);
     return half4(1.0 - (1.0 - b) * (1.0 - color * a), 1.0);
   }
   ```
   Without a shader, use the v2 way (mask with `ColorFilter.MakeBlend(color, SrcIn)` in a `screen` group) with
   `a = mask * alpha * 0.85`. It is slightly flatter but fine.
3. **Glow, per band:** blur the tinted mask (`color * mask^maskPower * alpha`) with that band's sigma (pt × pixel ratio) and
   draw it with **plus** at the band's glow alpha. Draw one blurred group per band (at most 4), not one per muscle.
4. **Core** (loaded and cooked): `mask^2.5` in #FFC09A at the band's core alpha, blend plus.
5. **Pulse** (cooked only): animate the cooked group's alpha multiplier between 0.82 and 1.0 (sine, 1.6 s).
   Respect reduce-motion.
6. **Selection:** raise the selected muscle by +0.15 alpha and dim the others to about 0.75. No hard outlines.

## Tap hit-test
This is unchanged from v2: `hit[round(v*640), round(u*360)]` gives `ids[value-1]`, then call `tapTargets()`.
The callout anchor is `zones[id].centroidImageRight` (or Left).

## Display
At about 300 pt wide, use @3x on 3x devices. Fit by height with 9:16, or by width (the body's horizontal extent is
in `bodyBBox`). The bases are sharp enough to scale up to about 1.1x.

## License
The base mesh and targets are MakeHuman assets, CC0 1.0. The sculpt pass, renders and masks are original work
(CC0, no attribution needed). No third-party texture or normal map is used.
