import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect } from "react";
import {
  Image,
  StyleSheet,
  useWindowDimensions,
  View,
  type ImageSourcePropType,
} from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, RadialGradient, Stop } from "react-native-svg";

import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import { ZYNC } from "@/lib/theme";

import celebrateMascot from "../../../assets/mascot-poses/celebrate.webp";

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

/**
 * Celebration hero: orbit rings in the active split accent, pulsing glow, and
 * either the celebrate mascot or a gradient emblem.
 */
export function RewardHero({
  icon,
  height = 214,
  emblemY = 118,
  mascot = celebrateMascot,
}: {
  icon: IconName;
  height?: number;
  emblemY?: number;
  mascot?: ImageSourcePropType | null;
}) {
  const theme = useSplitTheme();
  const { width } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(0);
  const pop = useSharedValue(reduceMotion ? 1 : 0.6);
  const cx = width / 2;
  const cy = emblemY;

  useEffect(() => {
    if (reduceMotion) {
      pop.value = 1;
      return;
    }
    pop.value = withSpring(1, { damping: 9, stiffness: 140 });
    pulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.quad) }),
        withTiming(0, { duration: 1800, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
    );
  }, [pop, pulse, reduceMotion]);

  const glowStyle = useAnimatedStyle(() => ({
    opacity: 0.75 + pulse.value * 0.25,
    transform: [{ scale: 0.92 + pulse.value * 0.16 }],
  }));
  const emblemStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));

  return (
    <View pointerEvents="none" style={{ width, height }}>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        {[56, 84, 114, 148].map((r, i) => (
          <Circle key={r} cx={cx} cy={cy} r={r} stroke={ZYNC.ink} strokeOpacity={0.1 - i * 0.02} strokeWidth={1} fill="none" />
        ))}
        <Circle
          cx={cx}
          cy={cy}
          r={84}
          stroke={theme.hi}
          strokeOpacity={0.75}
          strokeWidth={2}
          strokeLinecap="round"
          strokeDasharray={`${Math.PI * 84 * 0.28} ${Math.PI * 84 * 2}`}
          fill="none"
          transform={`rotate(-140 ${cx} ${cy})`}
        />
        <Circle
          cx={cx}
          cy={cy}
          r={114}
          stroke={theme.b}
          strokeOpacity={0.45}
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeDasharray={`${Math.PI * 114 * 0.18} ${Math.PI * 114 * 2}`}
          fill="none"
          transform={`rotate(20 ${cx} ${cy})`}
        />
        <Circle cx={cx + 84 * Math.cos(-0.7)} cy={cy + 84 * Math.sin(-0.7)} r={4} fill={theme.a} />
        <Circle cx={cx + 114 * Math.cos(2.5)} cy={cy + 114 * Math.sin(2.5)} r={3} fill={theme.b} />
      </Svg>
      <Animated.View style={[styles.glow, { left: cx - 80, top: cy - 80 }, glowStyle]}>
        <Svg width={160} height={160}>
          <Defs>
            <RadialGradient id="rewardGlow" cx="80" cy="80" r="80" gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={theme.a} stopOpacity="0.85" />
              <Stop offset="0.5" stopColor={theme.b} stopOpacity="0.25" />
              <Stop offset="1" stopColor={theme.deep} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={80} cy={80} r={80} fill="url(#rewardGlow)" />
        </Svg>
      </Animated.View>
      <Animated.View
        style={[
          mascot ? styles.mascotWrap : styles.emblemWrap,
          { left: cx - (mascot ? 72 : 38), top: cy - (mascot ? 96 : 38), shadowColor: theme.a },
          emblemStyle,
        ]}
      >
        {mascot ? (
          <Image source={mascot} style={styles.mascot} resizeMode="contain" />
        ) : (
          <LinearGradient colors={[theme.a, theme.b]} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={styles.emblem}>
            <MaterialCommunityIcons name={icon} size={38} color={theme.on} />
          </LinearGradient>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  glow: { position: "absolute", width: 160, height: 160 },
  emblemWrap: {
    position: "absolute",
    width: 76,
    height: 76,
    borderRadius: 24,
    shadowOpacity: 0.7,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
  },
  mascotWrap: {
    position: "absolute",
    width: 144,
    height: 168,
    shadowOpacity: 0.45,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
  },
  mascot: { width: "100%", height: "100%" },
  emblem: {
    flex: 1,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
});
