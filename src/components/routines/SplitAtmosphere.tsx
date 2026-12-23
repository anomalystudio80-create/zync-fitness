import { createElement, useEffect, useMemo, useState } from "react";
import { Image, Platform, StyleSheet, View, useWindowDimensions } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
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
  /** Soften the wash further (e.g. behind dense UI). */
  intensity?: number;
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
 * Soft, oversized, blurred silhouette of the focused split's day-1 figure.
 * Crossfades when `kind` changes — used by the swipe carousel and paywall.
 */
export function SplitAtmosphere({ kind, intensity = 1 }: Props) {
  const { width, height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const [shown, setShown] = useState(kind);
  const [outgoing, setOutgoing] = useState<SplitKind | null>(null);
  const fade = useSharedValue(1);

  useEffect(() => {
    if (kind === shown) return;
    setOutgoing(shown);
    fade.value = 0;
    if (reduceMotion) {
      setShown(kind);
      setOutgoing(null);
      fade.value = 1;
      return;
    }
    fade.value = withTiming(1, { duration: 560, easing: Easing.out(Easing.cubic) });
    const id = setTimeout(() => {
      setShown(kind);
      setOutgoing(null);
    }, 560);
    return () => clearTimeout(id);
  }, [fade, kind, reduceMotion, shown]);

  const inStyle = useAnimatedStyle(() => ({ opacity: fade.value }));
  const outStyle = useAnimatedStyle(() => ({ opacity: 1 - fade.value }));

  const figureW = Math.round(width * 1.55);
  const figureH = Math.round(height * 1.05);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" testID="split-atmosphere">
      <View style={[StyleSheet.absoluteFill, { backgroundColor: ZYNC.obsidian }]} />
      {outgoing ? (
        <Animated.View style={[StyleSheet.absoluteFill, outStyle]}>
          <Silhouette kind={outgoing} width={figureW} height={figureH} intensity={intensity} />
        </Animated.View>
      ) : null}
      <Animated.View style={[StyleSheet.absoluteFill, inStyle]}>
        <Silhouette kind={shown} width={figureW} height={figureH} intensity={intensity} />
      </Animated.View>
      <LinearGradient
        colors={["rgba(18,19,26,0.22)", "rgba(18,19,26,0.05)", "rgba(18,19,26,0.62)"]}
        locations={[0, 0.4, 1]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

function Silhouette({
  kind,
  width,
  height,
  intensity,
}: {
  kind: SplitKind;
  width: number;
  height: number;
  intensity: number;
}) {
  const day = splitDayBlueprints(kind)[0];
  const muscles = day?.muscles ?? [];
  const facing = preferredFacingForMuscles(muscles);
  const view = `male_${facing}` as const;
  const visible = useMemo(() => new Set(visibleMuscles(view)), [view]);
  const glow = muscles.filter((m) => visible.has(m));
  const base = baseAsset(view, "_2x", { png: true });
  const baseUri = assetUri(base);

  const nativeLayer = (
    <View style={{ width, height, opacity: 0.42 * intensity }}>
      <Image source={base as number} style={styles.figure} resizeMode="contain" />
      {glow.map((muscle) => (
        <Image
          key={`${kind}-${facing}-${muscle}`}
          source={maskAsset(view, "_2x", muscle as MuscleGroup) as number}
          style={[styles.figure, styles.glowMask]}
          resizeMode="contain"
        />
      ))}
    </View>
  );

  return (
    <View style={styles.stage}>
      <View
        style={[
          styles.bloom,
          {
            opacity: 0.55 * intensity,
            ...(Platform.OS === "web" ? ({ filter: "blur(56px)" } as object) : null),
          },
        ]}
      />
      {Platform.OS === "web" && baseUri
        ? createElement("div", {
            style: {
              width,
              height,
              opacity: 0.48 * intensity,
              filter: "blur(26px)",
              WebkitFilter: "blur(26px)",
              transform: "scale(1.12)",
              position: "relative",
              backgroundImage: `url("${baseUri}")`,
              backgroundSize: "contain",
              backgroundRepeat: "no-repeat",
              backgroundPosition: "center",
            },
            children: glow.map((muscle) => {
              const uri = assetUri(maskAsset(view, "_2x", muscle as MuscleGroup));
              if (!uri) return null;
              return createElement("div", {
                key: muscle,
                style: {
                  position: "absolute",
                  inset: 0,
                  backgroundColor: "#FF5C00",
                  opacity: 0.88,
                  WebkitMaskImage: `url("${uri}")`,
                  maskImage: `url("${uri}")`,
                  WebkitMaskSize: "contain",
                  maskSize: "contain",
                  WebkitMaskRepeat: "no-repeat",
                  maskRepeat: "no-repeat",
                  WebkitMaskPosition: "center",
                  maskPosition: "center",
                  WebkitMaskMode: "luminance",
                  maskMode: "luminance",
                },
              });
            }),
          })
        : nativeLayer}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  bloom: {
    position: "absolute",
    width: "78%",
    height: "58%",
    borderRadius: 999,
    backgroundColor: "rgba(255,92,0,0.62)",
  },
  figure: {
    ...StyleSheet.absoluteFill,
    width: "100%",
    height: "100%",
  },
  glowMask: {
    tintColor: "#FF5C00",
    opacity: 0.9,
  },
});
