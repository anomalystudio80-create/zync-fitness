import { LinearGradient } from "expo-linear-gradient";
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { hexAlpha, type HoyMascotLayout, type SplitTheme } from "@/lib/splitTheme";

type Props = {
  theme: SplitTheme;
  fit: HoyMascotLayout;
  style?: StyleProp<ViewStyle>;
};

/**
 * Hoy / Rutinas hero mascot: mid-right frame with rim light + floor glow behind
 * the cutout, and a bottom veil that sits under the feet (never a full-rect
 * wash over transparent pixels — that read as a pasted box).
 */
export function HeroMascot({ theme, fit, style }: Props) {
  const crop = Math.min(0.45, Math.max(0, fit.cropLeft ?? 0));
  const drawW = Math.round(fit.height * (560 / 747));
  return (
    <View
      pointerEvents="none"
      style={[
        styles.wrap,
        {
          width: fit.width,
          height: fit.height,
          right: fit.right,
          top: fit.top,
        },
        style,
      ]}
      testID="hero-mascot"
    >
      {/* Soft ambient rim behind the figure (split-colored). */}
      <LinearGradient
        colors={[hexAlpha(theme.b, 0.48), hexAlpha(theme.a, 0.2), "transparent"]}
        locations={[0, 0.4, 1]}
        start={{ x: 0.8, y: 0 }}
        end={{ x: 0.1, y: 1 }}
        style={styles.rim}
      />
      {/* Contact / floor glow under the feet. */}
      <View
        style={[
          styles.floor,
          {
            backgroundColor: hexAlpha(theme.a, 0.4),
            shadowColor: theme.b,
          },
        ]}
      />
      <Image
        source={theme.mascot}
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          width: drawW,
          height: fit.height,
          transform: crop > 0 ? [{ translateX: Math.round(drawW * crop) }] : undefined,
        }}
        resizeMode="contain"
      />
      {/* Bottom veil only — softens feet into the deep panel without boxing the cutout. */}
      <LinearGradient
        colors={["transparent", hexAlpha(theme.deep, 0.55), hexAlpha(theme.deep, 0.92)]}
        locations={[0, 0.55, 1]}
        style={styles.fade}
        pointerEvents="none"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    zIndex: 3,
    overflow: "visible",
  },
  rim: {
    position: "absolute",
    top: "10%",
    right: "2%",
    width: "72%",
    height: "68%",
    borderRadius: 999,
    opacity: 0.85,
  },
  floor: {
    position: "absolute",
    left: "10%",
    right: "6%",
    bottom: 0,
    height: 20,
    borderRadius: 999,
    opacity: 0.88,
    shadowOpacity: 0.6,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
  },
  fade: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: "36%",
  },
});
