import { useEffect, useMemo, useState } from "react";
import { Image, Platform, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

import { baseAsset, maskAsset } from "@/components/avatar/minimal/assets";
import type { MuscleGroup } from "@/lib/muscles";
import { splitDayBlueprints, type SplitKind } from "@/lib/routines";
import { ZYNC } from "@/lib/theme";

type Props = {
  kind: SplitKind;
  width?: number;
  height?: number;
  /** When false, hold still (side cards / static paywall). */
  active?: boolean;
};

/**
 * Compact front-facing body with brand-orange muscle glows.
 * Cycles focus muscles through the split's days while `active`.
 */
export function SplitMusclePreview({ kind, width = 140, height = 200, active = true }: Props) {
  const reduceMotion = useReducedMotion();
  const days = useMemo(() => splitDayBlueprints(kind), [kind]);
  const [dayIndex, setDayIndex] = useState(0);
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (!active || reduceMotion || days.length <= 1) return;
    const id = setInterval(() => {
      setDayIndex((current) => (current + 1) % days.length);
    }, 1800);
    return () => clearInterval(id);
  }, [active, days.length, reduceMotion]);

  useEffect(() => {
    if (!active || reduceMotion) {
      pulse.value = 1;
      return;
    }
    pulse.value = withRepeat(
      withTiming(0.55, { duration: 900, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
  }, [active, pulse, reduceMotion]);

  const glowStyle = useAnimatedStyle(() => ({ opacity: 0.4 + pulse.value * 0.5 }));

  const focus = days[dayIndex % Math.max(days.length, 1)]?.muscles ?? [];
  // PNG base is reliable on web; WebP can fail silently in some preview shells.
  const base = baseAsset("male_front", "_2x", { png: true });

  return (
    <View style={[styles.frame, { width, height }]} testID="split-muscle-preview">
      <Image source={base as number} style={styles.fill} resizeMode="contain" />
      {focus.map((muscle) => {
        const source = maskAsset("male_front", "_2x", muscle as MuscleGroup) as number;
        if (Platform.OS === "web") {
          return (
            <Animated.View
              key={`${kind}-${dayIndex}-${muscle}`}
              pointerEvents="none"
              style={[styles.fill, glowStyle, webMask(source)]}
            />
          );
        }
        return (
          <Animated.Image
            key={`${kind}-${dayIndex}-${muscle}`}
            source={source}
            style={[styles.fill, styles.mask, glowStyle]}
            resizeMode="contain"
          />
        );
      })}
      <View style={styles.rim} pointerEvents="none" />
    </View>
  );
}

function webMask(source: number): object {
  try {
    const resolved = Image.resolveAssetSource(source);
    const uri = resolved?.uri;
    if (!uri) return { backgroundColor: "rgba(255,92,0,0.15)" };
    return {
      backgroundColor: ZYNC.orange,
      WebkitMaskImage: `url(${uri})`,
      maskImage: `url(${uri})`,
      WebkitMaskSize: "contain",
      maskSize: "contain",
      WebkitMaskRepeat: "no-repeat",
      maskRepeat: "no-repeat",
      WebkitMaskPosition: "center",
      maskPosition: "center",
      mixBlendMode: "screen",
    };
  } catch {
    return { backgroundColor: "rgba(255,92,0,0.15)" };
  }
}

const styles = StyleSheet.create({
  frame: {
    alignSelf: "center",
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: "#0E0F14",
  },
  fill: {
    ...StyleSheet.absoluteFill,
    width: "100%",
    height: "100%",
  },
  mask: {
    tintColor: ZYNC.orange,
  },
  rim: {
    ...StyleSheet.absoluteFill,
    borderWidth: 1,
    borderColor: "rgba(255,92,0,0.12)",
    borderRadius: 18,
  },
});
