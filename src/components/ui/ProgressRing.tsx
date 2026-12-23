import { useEffect, useId, type ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient, Stop } from "react-native-svg";

import { ZYNC } from "@/lib/theme";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export const RING_AMBER = "#FFB020";

type ProgressRingProps = {
  size: number;
  stroke: number;
  /** 0..1 */
  progress: number;
  /** Animate from this value to `progress` on mount (e.g. last value before today's session). */
  from?: number;
  delayMs?: number;
  durationMs?: number;
  trackColor?: string;
  /** Arc gradient start → end. Defaults to brand orange → amber. */
  colors?: readonly [string, string];
  /** Outer glow color (iOS shadow follows the stroke). */
  glowColor?: string;
  /** Orange outer glow (iOS shadow follows the stroke). */
  glow?: boolean;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/** Gradient arc on a dark track, starting at 12 o'clock. Respects Reduce Motion. */
export function ProgressRing({
  size,
  stroke,
  progress,
  from,
  delayMs = 0,
  durationMs = 900,
  trackColor = "#262833",
  colors = [ZYNC.orange, RING_AMBER],
  glowColor,
  glow = false,
  children,
  style,
}: ProgressRingProps) {
  const reduceMotion = useReducedMotion();
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const target = clamp(progress);
  const value = useSharedValue(reduceMotion ? target : clamp(from ?? target));
  const [fromColor, toColor] = colors;
  const shadow = glowColor ?? fromColor;

  useEffect(() => {
    if (reduceMotion) {
      value.value = target;
      return;
    }
    if (from != null) value.value = clamp(from);
    value.value = withDelay(delayMs, withTiming(target, { duration: durationMs, easing: Easing.out(Easing.cubic) }));
  }, [delayMs, durationMs, from, reduceMotion, target, value]);

  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference * (1 - value.value),
  }));

  return (
    <View style={[{ width: size, height: size }, glow && [styles.glow, { shadowColor: shadow }], style]}>
      <Svg width={size} height={size} style={{ transform: [{ rotate: "-90deg" }] }}>
        <Defs>
          <LinearGradient id={`r${id}`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={fromColor} />
            <Stop offset="1" stopColor={toColor} />
          </LinearGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={radius} stroke={trackColor} strokeWidth={stroke} fill="none" />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={`url(#r${id})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          animatedProps={animatedProps}
          fill="none"
        />
      </Svg>
      {children ? <View style={[StyleSheet.absoluteFill, styles.center]}>{children}</View> : null}
    </View>
  );
}

function clamp(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center" },
  glow: {
    shadowOpacity: 0.6,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
  },
});
