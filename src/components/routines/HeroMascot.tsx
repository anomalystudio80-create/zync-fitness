import { useId } from "react";
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Defs, Ellipse, FeGaussianBlur, Filter, RadialGradient, Stop } from "react-native-svg";

import { type HoyMascotLayout, type SplitTheme } from "@/lib/splitTheme";

type Props = {
  theme: SplitTheme;
  fit: HoyMascotLayout;
  style?: StyleProp<ViewStyle>;
};

/** Extra SVG canvas so Gaussian blur can fade before hitting a hard viewport edge. */
const BLOOM_PAD = 48;

/**
 * Hoy / Rutinas hero mascot. Rim + floor are soft SVG radial ellipses on an
 * oversized canvas (blur must not be scissored into a rectangle by the viewBox).
 */
export function HeroMascot({ theme, fit, style }: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const crop = Math.min(0.45, Math.max(0, fit.cropLeft ?? 0));
  const drawW = Math.round(fit.height * (560 / 747));
  const w = fit.width;
  const h = fit.height;
  const svgW = w + BLOOM_PAD * 2;
  const svgH = h + BLOOM_PAD * 2;
  return (
    <View
      pointerEvents="none"
      style={[
        styles.wrap,
        {
          width: w,
          height: h,
          right: fit.right,
          top: fit.top,
        },
        style,
      ]}
      testID="hero-mascot"
    >
      <Svg
        width={svgW}
        height={svgH}
        style={{ position: "absolute", top: -BLOOM_PAD, left: -BLOOM_PAD }}
        pointerEvents="none"
      >
        <Defs>
          <Filter id={`soft${uid}`} x="-50%" y="-50%" width="200%" height="200%">
            <FeGaussianBlur stdDeviation="18" />
          </Filter>
          <RadialGradient id={`rim${uid}`} cx="50%" cy="45%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={theme.b} stopOpacity={0.32} />
            <Stop offset="0.55" stopColor={theme.a} stopOpacity={0.12} />
            <Stop offset="1" stopColor={theme.a} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={`floor${uid}`} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={theme.a} stopOpacity={0.3} />
            <Stop offset="0.6" stopColor={theme.b} stopOpacity={0.1} />
            <Stop offset="1" stopColor={theme.a} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse
          cx={BLOOM_PAD + w * 0.5}
          cy={BLOOM_PAD + h * 0.4}
          rx={w * 0.34}
          ry={h * 0.32}
          fill={`url(#rim${uid})`}
          filter={`url(#soft${uid})`}
        />
        <Ellipse
          cx={BLOOM_PAD + w * 0.5}
          cy={BLOOM_PAD + h * 0.9}
          rx={w * 0.28}
          ry={h * 0.09}
          fill={`url(#floor${uid})`}
          filter={`url(#soft${uid})`}
        />
      </Svg>
      <Image
        source={theme.mascot}
        style={{
          position: "absolute",
          top: 0,
          right: Math.max(4, Math.round(w * 0.06)),
          width: drawW,
          height: fit.height,
          transform: crop > 0 ? [{ translateX: Math.round(drawW * crop) }] : undefined,
        }}
        resizeMode="contain"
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
});
