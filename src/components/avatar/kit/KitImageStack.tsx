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

import type { RasterAsset } from "@/components/avatar/kit/assets";
import type { KitStatus } from "@/components/avatar/kit/mapping";

export type KitZonePaint = {
  id: string;
  source: RasterAsset;
  color: string;
  opacity: number;
  glowSigmaPt: number;
  glowAlpha: number;
  selected: boolean;
  status: KitStatus;
};

type Props = {
  base: RasterAsset;
  zones: KitZonePaint[];
  width: number;
  height: number;
  active: boolean;
};

function assetUri(source: RasterAsset): string | null {
  try {
    if (source && typeof source === "object" && "uri" in (source as object)) {
      const uri = (source as { uri?: string }).uri;
      if (uri) return uri;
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
 * Kit compositor: ceramic base + exclusive greyscale masks.
 * Uses the proven minimal ImageStackBody path (per-tint CSS luminance mask +
 * screen blend). Exclusive masks already prevent thigh wash — do not wrap
 * zones in isolation (that killed all glow on RN-web).
 */
export function KitImageStack({ base, zones, width, height, active }: Props) {
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(1);

  useEffect(() => {
    const needsPulse = zones.some((z) => z.selected || z.status === "good");
    if (!needsPulse || reduceMotion || !active) {
      pulse.value = 1;
      return;
    }
    pulse.value = withRepeat(
      withTiming(0.88, { duration: 900, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
  }, [active, pulse, reduceMotion, zones]);

  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));

  const entries = useMemo(
    () =>
      zones
        .map((zone) => ({ zone, uri: assetUri(zone.source) }))
        .filter((e): e is { zone: KitZonePaint; uri: string } => Boolean(e.uri) && e.zone.opacity > 0),
    [zones],
  );

  const glowGroups = useMemo(() => {
    const groups = new Map<string, { zone: KitZonePaint; uri: string }[]>();
    for (const entry of entries) {
      if (entry.zone.glowSigmaPt <= 0 || entry.zone.glowAlpha <= 0) continue;
      const key = `${entry.zone.glowSigmaPt}:${entry.zone.glowAlpha}`;
      const list = groups.get(key) ?? [];
      list.push(entry);
      groups.set(key, list);
    }
    return [...groups.entries()];
  }, [entries]);

  return (
    <View style={{ width, height, backgroundColor: "#12131A" }} testID="kit-body-stack">
      <Image source={base} style={styles.fill} resizeMode="stretch" />

      {Platform.OS === "web"
        ? glowGroups.map(([key, group]) => {
            const sample = group[0]!.zone;
            return (
              <View
                key={`glow-${key}`}
                pointerEvents="none"
                style={[
                  styles.fill,
                  {
                    filter: `blur(${sample.glowSigmaPt}px)`,
                    opacity: sample.glowAlpha,
                    // Soft halo only — exclusive masks keep neighbours from stacking fills.
                    mixBlendMode: "plus-lighter",
                  } as object,
                ]}
              >
                {group.map(({ zone, uri }) => (
                  <KitMaskTint
                    key={`glow-${zone.id}`}
                    uri={uri}
                    color={zone.color}
                    opacity={Math.min(1, zone.opacity * 0.9)}
                  />
                ))}
              </View>
            );
          })
        : null}

      {entries.map(({ zone, uri }) => {
        const pulsing = (zone.selected || zone.status === "good") && !reduceMotion && active;
        const tint = (
          <KitMaskTint
            uri={uri}
            color={zone.color}
            opacity={Math.min(1, zone.opacity * 0.92)}
            blend="screen"
            source={zone.source}
          />
        );
        if (pulsing) {
          return (
            <Animated.View key={zone.id} style={[styles.fill, pulseStyle]} pointerEvents="none">
              {tint}
            </Animated.View>
          );
        }
        return (
          <View key={zone.id} style={styles.fill} pointerEvents="none">
            {tint}
          </View>
        );
      })}
    </View>
  );
}

function KitMaskTint({
  uri,
  color,
  opacity,
  blend,
  source,
}: {
  uri: string;
  color: string;
  opacity: number;
  blend?: string;
  source?: RasterAsset;
}) {
  if (Platform.OS === "web") {
    return createElement("div", {
      "aria-hidden": true,
      "data-kit-mask": true,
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
        mixBlendMode: blend ?? "normal",
        pointerEvents: "none",
      },
    });
  }

  // Native must not tint opaque greyscale masks (iOS paints a solid rectangle).
  // AnatomyAvatar.native uses KitSkiaStack (luminance→alpha) instead.
  void source;
  void color;
  void opacity;
  return null;
}

const styles = StyleSheet.create({
  fill: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: "100%",
    height: "100%",
  },
});
