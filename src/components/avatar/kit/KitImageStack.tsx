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

const maskStyle = (uri: string): Record<string, string> => ({
  WebkitMaskImage: `url(${uri})`,
  maskImage: `url(${uri})`,
  WebkitMaskMode: "luminance",
  maskMode: "luminance",
  WebkitMaskSize: "100% 100%",
  maskSize: "100% 100%",
  WebkitMaskRepeat: "no-repeat",
  maskRepeat: "no-repeat",
});

/**
 * Kit compositor: ceramic base + exclusive greyscale masks.
 * Each zone is isolated + clipped to its own mask so adjacent glows never
 * screen-stack into a combined wash (Pedro thigh-overlap bug).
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
    () => zones.map((zone) => ({ zone, uri: assetUri(zone.source) })).filter((e) => Boolean(e.uri)),
    [zones],
  );

  return (
    <View style={{ width, height, backgroundColor: "#12131A" }} testID="kit-body-stack">
      <Image source={base} style={styles.fill} resizeMode="stretch" />

      {entries.map(({ zone, uri }) => {
        if (!uri || zone.opacity <= 0) return null;

        if (Platform.OS === "web") {
          const glow =
            zone.glowSigmaPt > 0
              ? createElement("div", {
                  key: `glow-${zone.id}`,
                  style: {
                    position: "absolute",
                    inset: 0,
                    backgroundColor: zone.color,
                    opacity: zone.glowAlpha,
                    filter: `blur(${zone.glowSigmaPt}px)`,
                    pointerEvents: "none",
                  },
                })
              : null;

          const fill = createElement("div", {
            key: `fill-${zone.id}`,
            style: {
              position: "absolute",
              inset: 0,
              backgroundColor: zone.color,
              opacity: zone.opacity,
              pointerEvents: "none",
            },
          });

          // Parent mask clips blur; isolation keeps screen blend from stacking
          // with neighbour zones into a muddy wash.
          const layer = createElement(
            "div",
            {
              key: zone.id,
              "data-kit-zone": zone.id,
              style: {
                position: "absolute",
                inset: 0,
                pointerEvents: "none",
                isolation: "isolate",
                mixBlendMode: "screen",
                ...maskStyle(uri),
              },
            },
            glow,
            fill,
          );

          if (zone.selected) {
            return (
              <Animated.View key={zone.id} style={[styles.fill, pulseStyle]} pointerEvents="none">
                {layer}
              </Animated.View>
            );
          }
          return layer;
        }

        const fill = (
          <Image
            key={`fill-${zone.id}`}
            source={zone.source}
            style={[styles.fill, { tintColor: zone.color, opacity: zone.opacity * 0.85 }]}
            resizeMode="stretch"
          />
        );

        return (
          <View key={zone.id} pointerEvents="none" style={styles.fill}>
            {zone.selected ? <Animated.View style={[styles.fill, pulseStyle]}>{fill}</Animated.View> : fill}
          </View>
        );
      })}
    </View>
  );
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
