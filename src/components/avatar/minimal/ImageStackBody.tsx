import { createElement, useEffect, useMemo } from "react";
import { Image, Platform, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

import type { RasterAsset } from "@/components/avatar/minimal/assets";

export type StackZone = {
  muscle: string;
  color: string;
  opacity: number;
  pulse: boolean;
  hotCore: boolean;
  selected: boolean;
  source: RasterAsset;
};

type ImageStackBodyProps = {
  base: RasterAsset;
  zones: StackZone[];
  width: number;
  height: number;
  active: boolean;
};

function assetUri(source: RasterAsset): string | null {
  try {
    if (source && typeof source === "object" && "uri" in source && source.uri) {
      return source.uri;
    }
    const resolved = Image.resolveAssetSource(source as number);
    if (resolved?.uri) return resolved.uri;
    // Expo web sometimes only exposes a numeric packager path — rebuild via Asset API.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Asset } = require("expo-asset") as typeof import("expo-asset");
    const asset = Asset.fromModule(source as number);
    if (asset.uri) return asset.uri;
    if (asset.localUri) return asset.localUri;
    return null;
  } catch {
    return null;
  }
}

/**
 * Cross-platform compositor: base Image + greyscale masks used as luminance
 * alpha over a tint fill (tintColor alone would paint the whole opaque mask
 * plate). Soft glow via CSS blur on web.
 */
export function ImageStackBody({ base, zones, width, height, active }: ImageStackBodyProps) {
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(1);

  useEffect(() => {
    const needsPulse = zones.some((zone) => zone.pulse) || zones.some((zone) => zone.selected);
    if (!needsPulse || reduceMotion || !active) {
      pulse.value = 1;
      return;
    }
    pulse.value = withRepeat(
      withTiming(0.86, { duration: 800, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
  }, [active, pulse, reduceMotion, zones]);

  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));

  const zoneUris = useMemo(
    () => zones.map((zone) => ({ zone, uri: assetUri(zone.source) })),
    [zones],
  );

  return (
    <View style={{ width, height, backgroundColor: "#12131A" }} testID="minimal-body-stack">
      <Image source={base as number} style={styles.fill} resizeMode="stretch" />

      {/* Soft glow underlay */}
      <View
        pointerEvents="none"
        style={[
          styles.fill,
          Platform.OS === "web" ? ({ filter: "blur(14px)", opacity: 0.55 } as object) : { opacity: 0.35 },
        ]}
      >
        {zoneUris.map(({ zone, uri }) =>
          uri ? (
            <MaskTint key={`glow-${zone.muscle}`} uri={uri} color={zone.color} opacity={zone.opacity} />
          ) : null,
        )}
      </View>

      {zoneUris.map(({ zone, uri }) => {
        if (!uri) return null;
        const pulsing = (zone.pulse || zone.selected) && !reduceMotion && active;
        const tint = (
          <MaskTint
            uri={uri}
            color={zone.color}
            opacity={zone.opacity}
            blend={Platform.OS === "web" ? "screen" : undefined}
          />
        );
        if (pulsing) {
          return (
            <Animated.View key={zone.muscle} style={[styles.fill, pulseStyle]}>
              {tint}
            </Animated.View>
          );
        }
        return (
          <View key={zone.muscle} style={styles.fill}>
            {tint}
          </View>
        );
      })}

      {zoneUris
        .filter(({ zone }) => zone.hotCore)
        .map(({ zone, uri }) =>
          uri ? (
            <MaskTint
              key={`core-${zone.muscle}`}
              uri={uri}
              color="#FFC09A"
              opacity={Math.min(1, zone.opacity * 0.18)}
              blend={Platform.OS === "web" ? "plus-lighter" : undefined}
            />
          ) : null,
        )}
    </View>
  );
}

function MaskTint({
  uri,
  color,
  opacity,
  blend,
}: {
  uri: string;
  color: string;
  opacity: number;
  blend?: string;
}) {
  if (Platform.OS === "web") {
    // Use a DOM div — RN-web View strips CSS mask* props.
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
        opacity,
        maskImage: `url("${uri}")`,
        WebkitMaskImage: `url("${uri}")`,
        maskSize: "100% 100%",
        WebkitMaskSize: "100% 100%",
        maskRepeat: "no-repeat",
        WebkitMaskRepeat: "no-repeat",
        maskMode: "luminance",
        WebkitMaskMode: "luminance",
        mixBlendMode: blend ?? "screen",
        pointerEvents: "none",
      },
    });
  }

  // Native Image tint approximates a hard fill; prefer Skia path on native.
  return (
    <Image
      source={{ uri }}
      style={[styles.fill, { tintColor: color, opacity }]}
      resizeMode="stretch"
    />
  );
}

const styles = StyleSheet.create({
  fill: {
    ...StyleSheet.absoluteFill,
    width: "100%",
    height: "100%",
  },
});
