import { useFonts } from "expo-font";

/**
 * Zync typefaces from the brand system: Clash Display for the wordmark,
 * Satoshi for metrics and body. Loaded at runtime so web and Expo Go both
 * pick them up without a native rebuild.
 */
export function useZyncFonts(): boolean {
  const [loaded, error] = useFonts({
    "ClashDisplay-Bold": require("../../assets/fonts/ClashDisplay-Bold.ttf"),
    "Satoshi-Regular": require("../../assets/fonts/Satoshi-Regular.ttf"),
    "Satoshi-Medium": require("../../assets/fonts/Satoshi-Medium.ttf"),
    "Satoshi-Bold": require("../../assets/fonts/Satoshi-Bold.ttf"),
  });
  // Ready once loaded, or if loading failed (fall back rather than block the app).
  return loaded || Boolean(error);
}

export const FONTS = {
  clashBold: "ClashDisplay-Bold",
  satoshi: "Satoshi-Regular",
  satoshiMedium: "Satoshi-Medium",
  satoshiBold: "Satoshi-Bold",
} as const;

/**
 * StyleSheet font families. Prefer these over NativeWind `font-bold`.
 *
 * Each family string is the font's exact PostScript name, so no `fontWeight`
 * is set: pairing a weight with a single-weight custom family makes iOS and
 * Android re-resolve (or synthesize) the face instead of using the file.
 *
 * Note: the bundled .ttf files shipped with a broken `name` table (PostScript
 * name "false" on all four), so iOS registered them under one colliding name
 * and every Satoshi style rendered as Clash Display. The files in
 * assets/fonts were repaired (names only, glyphs untouched) on 2026-11-11.
 */
export const TYPE = {
  clash: { fontFamily: FONTS.clashBold },
  satoshiRegular: { fontFamily: FONTS.satoshi },
  satoshi: { fontFamily: FONTS.satoshiMedium },
  satoshiBold: { fontFamily: FONTS.satoshiBold },
};

/**
 * Clash Display's sidebearings are already tight. Negative tracking on iOS
 * collapses word spaces (`Editar rutina` → `Editarrutina`). Keep display
 * headings at or above 0.
 */
export const CLASH_TRACKING = {
  display: 0.4,
  headline: 0.25,
} as const;
