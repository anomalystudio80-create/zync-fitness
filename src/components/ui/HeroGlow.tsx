import { LinearGradient } from "expo-linear-gradient";
import { useId } from "react";
import { StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Defs, Ellipse, RadialGradient, Stop } from "react-native-svg";

import { ZYNC } from "@/lib/theme";

type HeroGlowProps = {
  /** Height of the glow band from the top of its parent. */
  height?: number;
  /** "strong" for hero moments (paywall), "subtle" for everyday screens. */
  variant?: "subtle" | "strong";
  /** Vertical centre of the orange core, as a fraction of `height`. */
  focusY?: number;
  style?: StyleProp<ViewStyle>;
};

// "strong" is the paywall wash (warm top -> deep indigo -> Obsidian).
const TONES = {
  strong: { base: ["#2A1A16", "#1A1580", ZYNC.obsidian] as const, stops: [0, 0.55, 1] as const, indigo: 0.18, orange: 0.3 },
  subtle: { base: ["#1E1820", "#171452", ZYNC.obsidian] as const, stops: [0, 0.45, 1] as const, indigo: 0.14, orange: 0.12 },
};

/**
 * Indigo + orange light wash that sits behind the top of a screen and fades
 * into Obsidian. Absolute-positioned and non-interactive.
 */
export function HeroGlow({ height = 360, variant = "subtle", focusY = 0.45, style }: HeroGlowProps) {
  const { width } = useWindowDimensions();
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const tone = TONES[variant];

  return (
    <View pointerEvents="none" style={[styles.wrap, { height }, style]}>
      <LinearGradient colors={tone.base} locations={tone.stops} style={StyleSheet.absoluteFill} />
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id={`i${id}`} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor="#5B4BFF" stopOpacity={tone.indigo} />
            <Stop offset="0.6" stopColor="#3B2F9E" stopOpacity={tone.indigo * 0.35} />
            <Stop offset="1" stopColor="#3B2F9E" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id={`o${id}`} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={ZYNC.orange} stopOpacity={tone.orange} />
            <Stop offset="0.55" stopColor={ZYNC.ember} stopOpacity={tone.orange * 0.3} />
            <Stop offset="1" stopColor={ZYNC.ember} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Ellipse cx={width * 0.5} cy={height * 0.32} rx={width * 0.95} ry={height * 0.42} fill={`url(#i${id})`} />
        <Ellipse cx={width * 0.5} cy={height * focusY} rx={width * 0.62} ry={height * 0.4} fill={`url(#o${id})`} />
      </Svg>
      <LinearGradient
        colors={["rgba(18,19,26,0)", ZYNC.obsidian]}
        style={[StyleSheet.absoluteFill, { top: height * 0.62 }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", top: 0, left: 0, right: 0, overflow: "hidden" },
});
