# Backlit silhouette — differences from reference

**Approach chosen:** Pre-rendered PNG layers for the matte charcoal body and soft orange backlight (stacked falloff + floor glow + faint static dust), plus react-native-svg region glows as nested translucent ellipses clipped to the silhouette with ClipPath. Pure SVG alone could not match the reference’s diffuse backlight as closely.

## Matches
- Faceless matte dark charcoal body; no traced muscle masks or sticker outlines
- Soft warm orange (#FF5C00) backlight fading into obsidian #12131A
- Thin delicate warm rim (baked into the body PNG), not a thick neon stroke
- Soft translucent internal region glows, L+R together; recovered = no glow
- Faint floor glow; faint dust in the backlight PNG
- Four views with toggles; glass callout + Fatigado / Recuperando / Listo legend
- Selection brightens both sides and pulses (reduce-motion disables pulse / backlight breathing / stage motes)

## Remaining differences
- Body proportions come from the existing base figures; the reference’s 3D silhouette is slightly smoother at the limbs
- Region glows are elliptical washes (nested SVG ellipses), a bit less airbrushed than the painted ref
- Arms selection lights biceps + triceps + forearms (tapTargets); the arms ref paints mainly the forearms
- Callout leader stays steel blue for UI chrome; heat stays warm orange/amber
- Backlight peak is tuned softer than the first pass but may still read a touch hotter than the ref on some displays
