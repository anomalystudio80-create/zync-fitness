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
import type { ZonePaint } from "@/components/avatar/minimal/bodyMapRuntime";

type ImageStackBodyProps = {
  base: RasterAsset;
  zones: ZonePaint[];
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
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Asset } = require("expo-asset") as typeof import("expo-asset");
    const asset = Asset.fromModule(source as number);
    return asset.uri ?? asset.localUri ?? null;
  } catch {
    return null;
  }
}

/**
 * Web compositor: base Image + greyscale masks as luminance CSS masks.
 * Approximates v3 form tint with screen blend at 0.85 (INTEGRATION fallback);
 * glow blur sigma follows the band.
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
      withTiming(0.82, { duration: 800, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
  }, [active, pulse, reduceMotion, zones]);

  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));

  const zoneUris = useMemo(
    () => zones.map((zone) => ({ zone, uri: assetUri(zone.source) })),
    [zones],
  );

  const glowGroups = useMemo(() => {
    const groups = new Map<string, { zone: ZonePaint; uri: string }[]>();
    for (const entry of zoneUris) {
      if (!entry.uri) continue;
      const key = `${entry.zone.glowSigmaPt}:${entry.zone.glowAlpha}`;
      const list = groups.get(key) ?? [];
      list.push({ zone: entry.zone, uri: entry.uri });
      groups.set(key, list);
    }
    return [...groups.entries()];
  }, [zoneUris]);

  return (
    <View style={{ width, height, backgroundColor: "#12131A" }} testID="minimal-body-stack">
      <Image source={base as number} style={styles.fill} resizeMode="stretch" />

      {glowGroups.map(([key, entries]) => {
        const sample = entries[0]!.zone;
        return (
          <View
            key={`glow-${key}`}
            pointerEvents="none"
            style={[
              styles.fill,
              Platform.OS === "web"
                ? ({
                    filter: `blur(${sample.glowSigmaPt}px)`,
                    opacity: sample.glowAlpha,
                    mixBlendMode: "plus-lighter",
                  } as object)
                : { opacity: sample.glowAlpha * 0.5 },
            ]}
          >
            {entries.map(({ zone, uri }) => (
              <MaskTint key={`glow-${zone.muscle}`} uri={uri} color={zone.color} opacity={zone.opacity * 0.85} />
            ))}
          </View>
        );
      })}

      {zoneUris.map(({ zone, uri }) => {
        if (!uri) return null;
        const pulsing = (zone.pulse || zone.selected) && !reduceMotion && active;
        // Web fallback: screen at 0.85 (no luma shader). Recovering stays readable via low opacity.
        const tint = (
          <MaskTint uri={uri} color={zone.color} opacity={zone.opacity * 0.85} blend="screen" />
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
        .filter(({ zone }) => zone.coreAlpha > 0)
        .map(({ zone, uri }) =>
          uri ? (
            <MaskTint
              key={`core-${zone.muscle}`}
              uri={uri}
              color="#FFC09A"
              opacity={Math.min(1, zone.opacity * zone.coreAlpha)}
              blend="plus-lighter"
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
