import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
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

import { REWARD, ZYNC } from "@/lib/theme";

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

/**
 * Paywall-style hero for reward screens: orbit rings, orange/blue satellites,
 * pulsing glow and the gradient emblem. Pops in once; Reduce Motion = static.
 */
export function RewardHero({ icon, height = 214, emblemY = 118 }: { icon: IconName; height?: number; emblemY?: number }) {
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
          stroke={ZYNC.orange}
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
          stroke={REWARD.blue}
          strokeOpacity={0.45}
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeDasharray={`${Math.PI * 114 * 0.18} ${Math.PI * 114 * 2}`}
          fill="none"
          transform={`rotate(20 ${cx} ${cy})`}
        />
        <Circle cx={cx + 84 * Math.cos(-0.7)} cy={cy + 84 * Math.sin(-0.7)} r={4} fill={ZYNC.orange} />
        <Circle cx={cx + 114 * Math.cos(2.5)} cy={cy + 114 * Math.sin(2.5)} r={3} fill={REWARD.blue} />
      </Svg>
      <Animated.View style={[styles.glow, { left: cx - 80, top: cy - 80 }, glowStyle]}>
        <Svg width={160} height={160}>
          <Defs>
            <RadialGradient id="rewardGlow" cx="80" cy="80" r="80" gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={ZYNC.orange} stopOpacity="0.85" />
              <Stop offset="0.5" stopColor={ZYNC.ember} stopOpacity="0.25" />
              <Stop offset="1" stopColor={ZYNC.ember} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={80} cy={80} r={80} fill="url(#rewardGlow)" />
        </Svg>
      </Animated.View>
      <Animated.View style={[styles.emblemWrap, { left: cx - 38, top: cy - 38 }, emblemStyle]}>
        <LinearGradient colors={REWARD.emblem} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={styles.emblem}>
          <MaterialCommunityIcons name={icon} size={38} color={ZYNC.ink} />
        </LinearGradient>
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
    shadowColor: ZYNC.orange,
    shadowOpacity: 0.7,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
  },
  emblem: {
    flex: 1,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
});
