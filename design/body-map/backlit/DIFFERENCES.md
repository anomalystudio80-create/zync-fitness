# Backlit silhouette — differences from reference

**Approach chosen:** Pre-rendered PNG charcoal body + soft orange backlight drawn as `react-native-svg` `Image` nodes in the **same** 720×1280 viewBox as the region glows. Soft `RadialGradient` fills (with `r` + elliptical `gradientTransform` so web matches native) are clipped by silhouette `ClipPath` and masked to the body PNG alpha. RN `Image` absolute-fill was retired — on web it scaled the body into a bottom-right blob while SVG glows stayed centered.

## Matches
- Faceless matte dark charcoal body; no traced muscle masks or sticker outlines
- Soft warm orange (#FF5C00) backlight fading into obsidian #12131A, centered behind the figure
- Thin delicate warm rim (baked into the body PNG), not a thick neon stroke
- Soft translucent internal region glows with smooth falloff (no nested-ellipse banding); L+R together; recovered = no glow
- Glows sit on the correct parts (arms on arms, glutes on glutes, upper back on upper back) and stay inside the silhouette
- Faint floor glow; faint dust in the backlight PNG
- Four views with toggles; glass callout + Fatigado / Recuperando / Listo legend
- Selection brightens both sides and pulses (reduce-motion disables pulse / backlight breathing / stage motes)

## Remaining differences
- Body proportions come from the existing base figures; the reference’s 3D silhouette is slightly smoother at the limbs
- Region glows are elliptical radial washes, a bit less airbrushed than the painted ref
- Arms selection lights biceps + triceps (plus fatigued forearms in sample data); the arms ref paints mainly the forearms
- Callout leader stays steel blue for UI chrome; heat stays warm orange/amber
- Stage grid + UI chrome are app chrome; the naked refs have neither
