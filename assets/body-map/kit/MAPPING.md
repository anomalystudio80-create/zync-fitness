# Kit muscle groups ↔ Zync MuscleGroup

The ChatGPT ceramic kit exposes **16 visual groups**. Zync stores fatigue on **12** `MuscleGroup` ids. Mapping:

| Kit group | App `MuscleGroup` | Notes |
|-----------|-------------------|--------|
| chest | chest | |
| shoulders | shoulders | |
| biceps | biceps | |
| triceps | triceps | |
| forearms | forearms | |
| abs | core | shares core fatigue |
| obliques | core | shares core fatigue |
| traps | back | shares back fatigue |
| upper_back | back | shares back fatigue |
| lower_back | back | shares back fatigue |
| lats | lats | |
| glutes | glutes | |
| quads | quads | |
| adductors | quads | no separate adductors row; inherits quads |
| hamstrings | hamstrings | |
| calves | calves | |

## Status palette → fatigue

| Kit status | Color | When |
|------------|-------|------|
| good | `#FF6500` | fatigue > 50 (loaded / cooked) — most vivid |
| moderate | `#FFBF24` | 35 < fatigue ≤ 50 — softer amber |
| light | `#FFF09A` | reserved / subtle only |
| blue | `#399DFF` | protocol target while fresh |
| none | — | no overlay |

## Hit / paint exclusivity

Masks are mutually exclusive within a view (priority claim; zero shared lit pixels).  
Web: `KitImageStack` uses CSS luminance masks + screen blend.  
iOS: `KitSkiaStack` reads mask luma as alpha via RuntimeEffect — never
`Image tintColor` on opaque greyscale PNGs (that painted a solid rectangle).  
`kitContentOffset` recenters the ~70px off-center kit crop; hit tests and
`kitCalloutAnchor` use the same offset. Callouts frame with `KIT_ART` 640×853,
not the minimal 720×1280 layout.

Hit priority (top wins):  
`adductors → calves → forearms → obliques → biceps → triceps → shoulders → glutes → abs → lats → lower_back → upper_back → traps → hamstrings → quads → chest`.

Exact taps use path interiors in that order. ~44pt pad only applies in gaps
outside every neighbour shape (invisible hitSlop; no visible oval overlap).

## Female kit notes

Female ceramic bases + masks ship; ear/hair retouch on female-back is still
best-effort vs male. Prefer female PNG bases on web until WebP decode is verified.

## Rollback

`USE_KIT_BODY_MAP` in `src/components/avatar/kit/assets.ts` — set `false` to restore minimal v3.
