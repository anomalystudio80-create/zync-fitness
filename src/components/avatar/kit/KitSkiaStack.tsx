/**
 * Native kit compositor: ceramic base + exclusive greyscale masks via Skia.
 * Reads mask luminance as alpha — never uses RN Image tintColor (opaque L-mode
 * PNGs would tint into a solid rectangle on iOS).
 */
import { useEffect, useMemo } from "react";
import {
  Blur,
  Canvas,
  Fill,
  Group,
  Image as SkiaImage,
  ImageShader,
  Paint,
  Shader,
  Skia,
  useImage,
} from "@shopify/react-native-skia";
import {
  Easing,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import type { RasterAsset } from "@/components/avatar/kit/assets";
import type { KitZonePaint } from "@/components/avatar/kit/KitImageStack";

/** Soft screen tint: mask.r (luma) → alpha. */
const KIT_TINT = `
uniform shader mask;
uniform float3 color;
uniform float alpha;

half4 main(float2 p) {
  half m = mask.eval(p).r;
  half a = clamp(m * alpha, 0.0, 1.0);
  return half4(color * a, a);
}
`;

const kitTintEffect = Skia.RuntimeEffect.Make(KIT_TINT);

function hexToRgb01(hex: string): [number, number, number] {
  const raw = hex.replace("#", "");
  const value = Number.parseInt(raw.length === 3 ? raw.replace(/./g, "$&$&") : raw, 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

type Props = {
  base: RasterAsset;
  zones: KitZonePaint[];
  width: number;
  height: number;
  active: boolean;
};

export function KitSkiaStack({ base, zones, width, height, active }: Props) {
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(1);
  const baseImage = useImage(base as number);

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

  const glowGroups = useMemo(() => {
    const groups = new Map<string, KitZonePaint[]>();
    for (const zone of zones) {
      if (zone.opacity <= 0 || zone.glowSigmaPt <= 0 || zone.glowAlpha <= 0) continue;
      const key = `${zone.glowSigmaPt}:${zone.glowAlpha}`;
      const list = groups.get(key) ?? [];
      list.push(zone);
      groups.set(key, list);
    }
    return [...groups.entries()];
  }, [zones]);

  return (
    <Canvas style={{ width, height, backgroundColor: "#12131A" }} pointerEvents="none">
      {baseImage ? (
        <SkiaImage image={baseImage} x={0} y={0} width={width} height={height} fit="fill" />
      ) : null}

      {glowGroups.map(([key, group]) => {
        const sample = group[0]!;
        return (
          <Group
            key={`glow-${key}`}
            layer={
              <Paint blendMode="plus" opacity={sample.glowAlpha}>
                <Blur blur={(sample.glowSigmaPt * width) / 360} mode="decal" />
              </Paint>
            }
          >
            {group.map((zone) => (
              <KitLumaTint
                key={`glow-${zone.id}`}
                source={zone.source}
                color={zone.color}
                opacity={Math.min(1, zone.opacity * 0.9)}
                width={width}
                height={height}
                pulse={false}
                pulseValue={pulse}
                reduceMotion
                blend="srcOver"
              />
            ))}
          </Group>
        );
      })}

      {zones.map((zone) => {
        if (zone.opacity <= 0) return null;
        const pulsing = (zone.selected || zone.status === "good") && !reduceMotion && active;
        return (
          <KitLumaTint
            key={zone.id}
            source={zone.source}
            color={zone.color}
            opacity={Math.min(1, zone.opacity * 0.92)}
            width={width}
            height={height}
            pulse={pulsing}
            pulseValue={pulse}
            reduceMotion={!!reduceMotion}
            blend="screen"
          />
        );
      })}
    </Canvas>
  );
}

function KitLumaTint({
  source,
  color,
  opacity,
  width,
  height,
  pulse,
  pulseValue,
  reduceMotion,
  blend,
}: {
  source: RasterAsset;
  color: string;
  opacity: number;
  width: number;
  height: number;
  pulse: boolean;
  pulseValue: SharedValue<number>;
  reduceMotion: boolean;
  blend: "screen" | "srcOver";
}) {
  const mask = useImage(source as number);
  const rgb = hexToRgb01(color);
  const animatedOpacity = useDerivedValue(() => {
    const baseOp = pulse && !reduceMotion ? opacity * pulseValue.value : opacity;
    return baseOp;
  });

  if (!mask) return null;

  if (kitTintEffect) {
    return (
      <Group blendMode={blend} opacity={animatedOpacity}>
        <Fill>
          <Shader source={kitTintEffect} uniforms={{ color: rgb, alpha: 1 }}>
            <ImageShader image={mask} fit="fill" width={width} height={height} tx="clamp" ty="clamp" />
          </Shader>
        </Fill>
      </Group>
    );
  }

  // Fallback without RuntimeEffect: refuse opaque-mask tinting (iOS solid-rect bug).
  return null;
}
