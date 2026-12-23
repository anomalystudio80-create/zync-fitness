import { createElement, useEffect, useMemo, useState } from "react";
import { Image, Platform, StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

import { baseAsset, maskAsset, visibleMuscles, type RasterAsset } from "@/components/avatar/minimal/assets";
import type { MuscleGroup } from "@/lib/muscles";
import {
  preferredFacingForMuscles,
  splitDayBlueprints,
  type SplitKind,
} from "@/lib/routines";
import { ZYNC } from "@/lib/theme";

type Props = {
  kind: SplitKind;
  width?: number;
  height?: number;
  /** When false, hold on day 0 (side cards). */
  active?: boolean;
  /** Fires as the preview cycles days so the day list can highlight in sync. */
  onDayIndexChange?: (index: number) => void;
};

function assetUri(source: RasterAsset): string | null {
  try {
    if (source && typeof source === "object" && "uri" in source && source.uri) {
      return source.uri;
    }
    const resolved = Image.resolveAssetSource(source as number);
    if (resolved?.uri) return resolved.uri;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Asset } = require("expo-asset") as typeof import("expo-asset");
    const asset = Asset.fromModule(source as number);
    return asset.uri ?? asset.localUri ?? null;
  } catch {
    return null;
  }
}

/**
 * Neutral body with ONLY the highlighted day's muscles in brand orange.
 * Cycles days while `active`; facing follows the day's focus (front/back).
 * Web compositing matches ImageStackBody (luminance CSS masks + screen blend).
 */
export function SplitMusclePreview({
  kind,
  width = 140,
  height = 200,
  active = true,
  onDayIndexChange,
}: Props) {
  const reduceMotion = useReducedMotion();
  const days = useMemo(() => splitDayBlueprints(kind), [kind]);
  const [dayIndex, setDayIndex] = useState(0);
  const pulse = useSharedValue(1);

  useEffect(() => {
    setDayIndex(0);
    onDayIndexChange?.(0);
    // Only reset when the split changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  useEffect(() => {
    if (!active || reduceMotion || days.length <= 1) {
      setDayIndex(0);
      onDayIndexChange?.(0);
      return;
    }
    const id = setInterval(() => {
      setDayIndex((current) => {
        const next = (current + 1) % days.length;
        onDayIndexChange?.(next);
        return next;
      });
    }, 2000);
    return () => clearInterval(id);
  }, [active, days.length, onDayIndexChange, reduceMotion]);

  useEffect(() => {
    if (!active || reduceMotion) {
      pulse.value = 1;
      return;
    }
    pulse.value = withRepeat(
      withTiming(0.72, { duration: 900, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
  }, [active, pulse, reduceMotion]);

  const glowStyle = useAnimatedStyle(() => ({ opacity: 0.78 + pulse.value * 0.22 }));

  const day = days[dayIndex % Math.max(days.length, 1)];
  const focus = day?.muscles ?? [];
  const facing = preferredFacingForMuscles(focus);
  const view = `male_${facing}` as const;
  const visible = useMemo(() => new Set(visibleMuscles(view)), [view]);
  const glowMuscles = focus.filter((muscle) => visible.has(muscle));
  const base = baseAsset(view, "_2x", { png: true });

  const glowLayers = useMemo(
    () =>
      glowMuscles.map((muscle) => {
        const source = maskAsset(view, "_2x", muscle as MuscleGroup);
        return { muscle, source, uri: assetUri(source) };
      }),
    [glowMuscles, view],
  );

  return (
    <View style={[styles.frame, { width, height }]} testID="split-muscle-preview">
      <LinearGradient
        colors={["#161821", "#0C0D12", "#12131A"]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.floorGlow} pointerEvents="none" />

      <Image source={base as number} style={[styles.fill, styles.dimBase]} resizeMode="contain" />

      <Animated.View style={[styles.fill, glowStyle]} pointerEvents="none">
        {glowLayers.map(({ muscle, source, uri }) => {
          if (Platform.OS === "web") {
            if (!uri) return null;
            return (
              <GlowMask
                key={`${kind}-${facing}-${dayIndex}-${muscle}`}
                uri={uri}
                color="#FF5C00"
              />
            );
          }
          return (
            <Image
              key={`${kind}-${facing}-${dayIndex}-${muscle}`}
              source={source as number}
              style={[styles.fill, styles.mask]}
              resizeMode="contain"
            />
          );
        })}
      </Animated.View>
      <View style={styles.rim} pointerEvents="none" />
    </View>
  );
}

function GlowMask({ uri, color }: { uri: string; color: string }) {
  return createElement("div", {
    "aria-hidden": true,
    style: {
      position: "absolute",
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
      width: "100%",
      height: "100%",
      backgroundColor: color,
      opacity: 0.92,
      maskImage: `url("${uri}")`,
      WebkitMaskImage: `url("${uri}")`,
      maskSize: "contain",
      WebkitMaskSize: "contain",
      maskRepeat: "no-repeat",
      WebkitMaskRepeat: "no-repeat",
      maskPosition: "center",
      WebkitMaskPosition: "center",
      maskMode: "luminance",
      WebkitMaskMode: "luminance",
      mixBlendMode: "screen",
      pointerEvents: "none",
    },
  });
}

const styles = StyleSheet.create({
  frame: {
    alignSelf: "center",
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: "#0C0D12",
  },
  floorGlow: {
    position: "absolute",
    left: "14%",
    right: "14%",
    bottom: "5%",
    height: "32%",
    borderRadius: 999,
    backgroundColor: "rgba(255,92,0,0.28)",
    opacity: 0.9,
    ...(Platform.OS === "web" ? ({ filter: "blur(20px)" } as object) : null),
  },
  fill: {
    ...StyleSheet.absoluteFill,
    width: "100%",
    height: "100%",
  },
  dimBase: {
    opacity: 0.34,
  },
  mask: {
    tintColor: "#FF5C00",
    opacity: 0.95,
  },
  rim: {
    ...StyleSheet.absoluteFill,
    borderWidth: 1,
    borderColor: "rgba(255,92,0,0.18)",
    borderRadius: 18,
  },
});
