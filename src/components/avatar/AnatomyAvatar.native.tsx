import { useEffect, useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import {
  BlendColor,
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
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { USE_KIT_BODY_MAP } from "@/components/avatar/kit/assets";
import { useKitBodyMap } from "@/components/avatar/kit/bodyMapRuntime";
import { KitSkiaStack } from "@/components/avatar/kit/KitSkiaStack";
import {
  PULSE_MS,
  useMinimalBodyMap,
  type AnatomyAvatarProps,
  type ZonePaint,
} from "@/components/avatar/minimal/bodyMapRuntime";
import type { RasterAsset } from "@/components/avatar/minimal/assets";
import { t } from "@/i18n";

export type { AnatomyAvatarProps } from "@/components/avatar/minimal/bodyMapRuntime";

/** Tint-only contribution: screen-blend over the base. Alpha carries luma-scaled mask. */
const FORM_TINT = `
uniform shader base;
uniform shader mask;
uniform float3 color;
uniform float alpha;
uniform float maskPower;
uniform float formFloor;
uniform float formGain;

half4 main(float2 p) {
  half3 b = base.eval(p).rgb;
  half m = pow(mask.eval(p).r, maskPower);
  half L = dot(b, half3(0.2126, 0.7152, 0.0722));
  half a = clamp(m * alpha * (formFloor + formGain * L), 0.0, 1.0);
  return half4(color * a, a);
}
`;

const formEffect = Skia.RuntimeEffect.Make(FORM_TINT);

function hexToRgb01(hex: string): [number, number, number] {
  const raw = hex.replace("#", "");
  const value = Number.parseInt(raw.length === 3 ? raw.replace(/./g, "$&$&") : raw, 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

/**
 * Native body map. Kit ceramic path is the 1.2 default; USE_KIT_BODY_MAP=false
 * restores the Skia minimal v3 compositor.
 */
export function AnatomyAvatar(props: AnatomyAvatarProps) {
  return USE_KIT_BODY_MAP ? <KitNativeAvatar {...props} /> : <MinimalSkiaAvatar {...props} />;
}

function KitNativeAvatar({
  states = {},
  facing = "front",
  targeted = [],
  selected = null,
  onSelectMuscle,
  compact = false,
  sex = "male",
  active = true,
}: AnatomyAvatarProps) {
  void compact;
  const { layout, setLayout, artBox, onTap, zones, baseSource, contentOffset } = useKitBodyMap({
    states,
    facing,
    targeted,
    selected,
    onSelectMuscle,
    sex,
    active,
    preferPngBase: true,
  });

  return (
    <View
      style={styles.root}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setLayout((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
      }}
      accessibilityLabel={t("avatar.bodyMap")}
      testID="anatomy-avatar-kit"
    >
      {artBox && layout.width > 0 ? (
        <Pressable
          disabled={!onSelectMuscle}
          onPress={(event) => onTap(event.nativeEvent.locationX, event.nativeEvent.locationY)}
          style={StyleSheet.absoluteFill}
          hitSlop={8}
          accessibilityRole={onSelectMuscle ? "button" : undefined}
          accessibilityLabel={onSelectMuscle ? t("avatar.pickMuscle") : undefined}
        >
          <View
            style={[
              styles.art,
              { left: artBox.x, top: artBox.y, width: artBox.width, height: artBox.height },
            ]}
          >
            <View
              style={{
                width: artBox.width,
                height: artBox.height,
                transform: [{ translateX: contentOffset.dx * artBox.scale }, { translateY: contentOffset.dy * artBox.scale }],
              }}
            >
              <KitSkiaStack
                base={baseSource}
                zones={zones}
                width={artBox.width}
                height={artBox.height}
                active={active}
              />
            </View>
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

function MinimalSkiaAvatar({
  states = {},
  facing = "front",
  targeted = [],
  selected = null,
  onSelectMuscle,
  compact = false,
  sex = "male",
  active = true,
}: AnatomyAvatarProps) {
  void compact;
  const { layout, setLayout, artBox, onTap, zones, baseSource, selectedSet, reduceMotion } =
    useMinimalBodyMap({
      states,
      facing,
      targeted,
      selected,
      onSelectMuscle,
      sex,
      active,
      preferPngBase: false,
    });

  const pulse = useSharedValue(1);
  useEffect(() => {
    const needsPulse = zones.some((zone) => zone.pulse) || selectedSet.size > 0;
    if (!needsPulse || reduceMotion || !active) {
      pulse.value = 1;
      return;
    }
    pulse.value = withRepeat(
      withTiming(0.82, { duration: PULSE_MS / 2, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
  }, [active, pulse, reduceMotion, selectedSet.size, zones]);

  return (
    <View
      style={styles.root}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setLayout((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
      }}
      accessibilityLabel={t("avatar.bodyMap")}
      testID="anatomy-avatar-minimal"
    >
      {artBox && layout.width > 0 ? (
        <Pressable
          disabled={!onSelectMuscle}
          onPress={(event) => onTap(event.nativeEvent.locationX, event.nativeEvent.locationY)}
          style={StyleSheet.absoluteFill}
          accessibilityRole={onSelectMuscle ? "button" : undefined}
          accessibilityLabel={onSelectMuscle ? t("avatar.pickMuscle") : undefined}
        >
          <View
            style={[
              styles.art,
              { left: artBox.x, top: artBox.y, width: artBox.width, height: artBox.height },
            ]}
          >
            <SkiaBody
              baseSource={baseSource}
              zones={zones}
              width={artBox.width}
              height={artBox.height}
              pulse={pulse}
              reduceMotion={!!reduceMotion}
            />
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

function SkiaBody({
  baseSource,
  zones,
  width,
  height,
  pulse,
  reduceMotion,
}: {
  baseSource: number;
  zones: ZonePaint[];
  width: number;
  height: number;
  pulse: SharedValue<number>;
  reduceMotion: boolean;
}) {
  const baseImage = useImage(baseSource);
  const byBand = useMemo(() => {
    const groups: Record<string, ZonePaint[]> = {};
    for (const zone of zones) {
      const key = zone.pulse
        ? "cooked"
        : zone.targeted
          ? "targeted"
          : zone.coreAlpha > 0.08
            ? "loaded"
            : "recovering";
      (groups[key] ??= []).push(zone);
    }
    return groups;
  }, [zones]);

  return (
    <Canvas style={{ width, height }} pointerEvents="none">
      {baseImage ? (
        <SkiaImage image={baseImage} x={0} y={0} width={width} height={height} fit="fill" />
      ) : null}

      {zones.map((zone) => (
        <FormTint
          key={zone.muscle}
          base={baseImage}
          source={zone.source}
          zone={zone}
          width={width}
          height={height}
          pulse={zone.pulse || zone.selected}
          pulseValue={pulse}
          reduceMotion={reduceMotion}
        />
      ))}

      {Object.entries(byBand).map(([band, bandZones]) => {
        const sample = bandZones[0]!;
        return (
          <Group
            key={`glow-${band}`}
            layer={
              <Paint blendMode="plus" opacity={sample.glowAlpha}>
                <Blur blur={(sample.glowSigmaPt * width) / 360} mode="decal" />
              </Paint>
            }
          >
            {bandZones.map((zone) => (
              <GlowMask
                key={`glow-${zone.muscle}`}
                source={zone.source}
                color={zone.color}
                opacity={zone.opacity}
                width={width}
                height={height}
              />
            ))}
          </Group>
        );
      })}

      {zones
        .filter((zone) => zone.coreAlpha > 0)
        .map((zone) => (
          <GlowMask
            key={`core-${zone.muscle}`}
            source={zone.source}
            color="#FFC09A"
            opacity={Math.min(1, zone.opacity * zone.coreAlpha)}
            width={width}
            height={height}
            blend="plus"
          />
        ))}
    </Canvas>
  );
}

function FormTint({
  base,
  source,
  zone,
  width,
  height,
  pulse,
  pulseValue,
  reduceMotion,
}: {
  base: ReturnType<typeof useImage>;
  source: RasterAsset;
  zone: ZonePaint;
  width: number;
  height: number;
  pulse: boolean;
  pulseValue: SharedValue<number>;
  reduceMotion: boolean;
}) {
  const mask = useImage(source as number);
  const opacity = useDerivedValue(() => {
    const baseOp = pulse && !reduceMotion ? zone.opacity * pulseValue.value : zone.opacity;
    return formEffect ? baseOp : baseOp * 0.85;
  });
  const rgb = hexToRgb01(zone.color);

  if (!mask || !base) return null;

  if (formEffect) {
    return (
      <Group blendMode="screen" opacity={opacity}>
        <Fill>
          <Shader
            source={formEffect}
            uniforms={{
              color: rgb,
              alpha: 1,
              maskPower: zone.maskPower,
              formFloor: zone.formFloor,
              formGain: zone.formGain,
            }}
          >
            <ImageShader image={base} fit="fill" width={width} height={height} tx="clamp" ty="clamp" />
            <ImageShader image={mask} fit="fill" width={width} height={height} tx="clamp" ty="clamp" />
          </Shader>
        </Fill>
      </Group>
    );
  }

  // Fallback without RuntimeEffect: flat screen tint × 0.85.
  return (
    <Group blendMode="screen" opacity={opacity}>
      <SkiaImage image={mask} x={0} y={0} width={width} height={height} fit="fill">
        <BlendColor color={zone.color} mode="srcIn" />
      </SkiaImage>
    </Group>
  );
}

function GlowMask({
  source,
  color,
  opacity,
  width,
  height,
  blend = "srcOver",
}: {
  source: RasterAsset;
  color: string;
  opacity: number;
  width: number;
  height: number;
  blend?: "srcOver" | "plus" | "screen";
}) {
  const mask = useImage(source as number);
  if (!mask) return null;
  return (
    <Group blendMode={blend} opacity={opacity}>
      <SkiaImage image={mask} x={0} y={0} width={width} height={height} fit="fill">
        <BlendColor color={color} mode="srcIn" />
      </SkiaImage>
    </Group>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, width: "100%", height: "100%" },
  art: { position: "absolute", overflow: "hidden" },
});
