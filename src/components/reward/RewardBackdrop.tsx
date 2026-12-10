import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useId } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, Ellipse, RadialGradient, Stop } from "react-native-svg";

import { REWARD, ZYNC } from "@/lib/theme";

type Props = {
  /** Fraction of the screen the wash covers from the top. */
  heightFraction?: number;
  /** Fade the wash in (celebration). Otherwise it is shown at rest. */
  animateIn?: boolean;
  /** Gentle breathing after it lands. Off with Reduce Motion. */
  breathe?: boolean;
  /** Lower intensity for the "calm thereafter" state. */
  intensity?: number;
  /** Warm orange bloom at the top-right (Today after a session). */
  orangeBloom?: boolean;
};

/**
 * Indigo/blue/purple + orange wash for REWARD moments only (workout complete,
 * streak celebration, macros complete). Absolute, non-interactive.
 */
export function RewardBackdrop({
  heightFraction = 0.62,
  animateIn = false,
  breathe = false,
  intensity = 1,
  orangeBloom = false,
}: Props) {
  const { width, height: screenH } = useWindowDimensions();
  const height = Math.round(screenH * heightFraction);
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(animateIn && !reduceMotion ? 0.12 : intensity);

  useEffect(() => {
    if (reduceMotion) {
      opacity.value = intensity;
      return;
    }
    if (!animateIn && !breathe) {
      opacity.value = withTiming(intensity, { duration: 800 });
      return;
    }
    if (animateIn) opacity.value = 0.12;
    const land = withTiming(intensity, { duration: 700, easing: Easing.out(Easing.cubic) });
    const loop = withRepeat(
      withSequence(
        withTiming(intensity * 0.86, { duration: 700, easing: Easing.inOut(Easing.quad) }),
        withTiming(intensity, { duration: 700, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
    );
    opacity.value = animateIn
      ? breathe
        ? withSequence(withDelay(80, land), loop)
        : withDelay(80, land)
      : loop;
  }, [animateIn, breathe, intensity, opacity, reduceMotion]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View pointerEvents="none" style={[styles.wrap, { height }, style]}>
      <LinearGradient colors={REWARD.base} locations={REWARD.baseStops} style={StyleSheet.absoluteFill} />
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id={`a${id}`} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={REWARD.indigo} stopOpacity={0.2} />
            <Stop offset="0.5" stopColor="#3B2F9E" stopOpacity={0.08} />
            <Stop offset="1" stopColor="#3B2F9E" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={`b${id}`} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={REWARD.deepIndigo} stopOpacity={0.5} />
            <Stop offset="1" stopColor={REWARD.deepIndigo} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={`c${id}`} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={REWARD.blue} stopOpacity={0.16} />
            <Stop offset="1" stopColor={REWARD.blue} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={`d${id}`} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={ZYNC.orange} stopOpacity={0.28} />
            <Stop offset="1" stopColor={ZYNC.orange} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx={width * 0.5} cy={0} rx={width} ry={height * 0.52} fill={`url(#a${id})`} />
        <Ellipse cx={width * 0.06} cy={height * 0.06} rx={width * 0.7} ry={height * 0.42} fill={`url(#b${id})`} />
        <Ellipse cx={width * 0.96} cy={height * 0.04} rx={width * 0.55} ry={height * 0.34} fill={`url(#c${id})`} />
        {orangeBloom ? (
          <Ellipse cx={width * 0.78} cy={height * 0.08} rx={width * 0.8} ry={height * 0.4} fill={`url(#d${id})`} />
        ) : null}
      </Svg>
      <LinearGradient colors={["rgba(18,19,26,0)", ZYNC.obsidian]} style={[StyleSheet.absoluteFill, { top: height * 0.55 }]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", top: 0, left: 0, right: 0, overflow: "hidden" },
});

/** Static sparkles + confetti bits that drift in once (FX layer for celebrations). */
export function Confetti({
  play,
  topInset = 0,
  colors = REWARD.confetti,
}: {
  play: boolean;
  topInset?: number;
  /** Palette for confetti chips (defaults to reward indigo/orange). */
  colors?: readonly string[];
}) {
  const { width } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(play && !reduceMotion ? 0 : 1);
  const palette = colors.length > 0 ? colors : REWARD.confetti;

  useEffect(() => {
    if (!play || reduceMotion) {
      progress.value = 1;
      return;
    }
    progress.value = 0;
    progress.value = withDelay(750, withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) }));
  }, [play, progress, reduceMotion]);

  const style = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * -10 }],
  }));

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      {CONFETTI.map((bit, index) => (
        <View
          key={index}
          style={{
            position: "absolute",
            left: bit.x * width,
            top: topInset + bit.y,
            width: bit.w,
            height: bit.h,
            borderRadius: bit.round ? bit.w / 2 : 1.5,
            backgroundColor: palette[index % palette.length],
            opacity: bit.o,
            transform: [{ rotate: `${bit.r}deg` }],
          }}
        />
      ))}
      {SPARKLES.map((sparkle, index) => (
        <Sparkle key={`s${index}`} x={sparkle.x * width} y={topInset + sparkle.y} size={sparkle.s} />
      ))}
    </Animated.View>
  );
}

function Sparkle({ x, y, size }: { x: number; y: number; size: number }) {
  return (
    <View style={{ position: "absolute", left: x - size, top: y - size, width: size * 2, height: size * 2 }}>
      <View style={[sparkle.bar, { width: size * 2, height: 1.5, top: size - 0.75 }]} />
      <View style={[sparkle.bar, { width: 1.5, height: size * 2, left: size - 0.75 }]} />
    </View>
  );
}

const sparkle = StyleSheet.create({
  bar: { position: "absolute", backgroundColor: "rgba(255,255,255,0.65)", borderRadius: 1 },
});

const CONFETTI = [
  { x: 0.06, y: 46, w: 4, h: 12, r: 24, o: 0.9, round: false },
  { x: 0.62, y: 18, w: 5, h: 5, r: 0, o: 0.8, round: true },
  { x: 0.74, y: 150, w: 4, h: 11, r: -32, o: 0.85, round: false },
  { x: 0.9, y: 206, w: 5, h: 5, r: 0, o: 0.7, round: true },
  { x: 0.04, y: 210, w: 4, h: 10, r: 60, o: 0.75, round: false },
  { x: 0.56, y: 120, w: 3, h: 9, r: 12, o: 0.7, round: false },
  { x: 0.33, y: 6, w: 4, h: 4, r: 0, o: 0.6, round: true },
];

const SPARKLES = [
  { x: 0.1, y: 22, s: 5 },
  { x: 0.82, y: 44, s: 6 },
  { x: 0.7, y: 136, s: 4 },
  { x: 0.08, y: 162, s: 4 },
];
