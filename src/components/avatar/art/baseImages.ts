/**
 * Retired: backlit PNG bases were replaced by the minimal v2 WebP pack
 * (`src/components/avatar/minimal/assets.ts`). Kept as an empty module so
 * old design scripts that import the symbol name still typecheck if needed.
 */
export type BodyLayer = {
  body: number;
  backlight: number;
};

/** @deprecated Minimal v2 body map no longer uses backlit layers. */
export function bodyLayers(_model: "male" | "female", _facing: "front" | "back"): BodyLayer {
  throw new Error("backlit bodyLayers retired — use minimal assets");
}
