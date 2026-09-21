import { useFonts } from "expo-font";

/**
 * Zync typefaces from the brand system: Clash Display for the wordmark,
 * Satoshi for metrics and body. Loaded at runtime so web and Expo Go both
 * pick them up without a native rebuild.
 */
export function useZyncFonts(): boolean {
  const [loaded] = useFonts({
    "ClashDisplay-Bold": require("../../assets/fonts/ClashDisplay-Bold.ttf"),
    "Satoshi-Regular": require("../../assets/fonts/Satoshi-Regular.ttf"),
    "Satoshi-Medium": require("../../assets/fonts/Satoshi-Medium.ttf"),
    "Satoshi-Bold": require("../../assets/fonts/Satoshi-Bold.ttf"),
  });
  return loaded;
}

export const FONTS = {
  clashBold: "ClashDisplay-Bold",
  satoshi: "Satoshi-Regular",
  satoshiMedium: "Satoshi-Medium",
  satoshiBold: "Satoshi-Bold",
} as const;

/** StyleSheet font families. Prefer these over NativeWind `font-bold`. */
export const TYPE = {
  clash: { fontFamily: FONTS.clashBold, fontWeight: "700" as const },
  satoshi: { fontFamily: FONTS.satoshiMedium, fontWeight: "500" as const },
  satoshiBold: { fontFamily: FONTS.satoshiBold, fontWeight: "700" as const },
};
