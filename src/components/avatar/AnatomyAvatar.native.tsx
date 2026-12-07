import { Pressable, StyleSheet, View } from "react-native";
import {
  BlendColor,
  Blur,
  Canvas,
  Group,
  Image as SkiaImage,
  Paint,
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
import { useEffect } from "react";

import {
  PULSE_MS,
  useMinimalBodyMap,
  type AnatomyAvatarProps,
  type ZonePaint,
} from "@/components/avatar/minimal/bodyMapRuntime";
import type { RasterAsset } from "@/components/avatar/minimal/assets";
import { t } from "@/i18n";

export type { AnatomyAvatarProps } from "@/components/avatar/minimal/bodyMapRuntime";

/**
 * Native body map: Skia canvas with screen-blend mask tints + blurred glow.
 * Expo SDK 57 ships with @shopify/react-native-skia 2.6.x.
 */
export function AnatomyAvatar({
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
      withTiming(0.86, { duration: PULSE_MS / 2, easing: Easing.inOut(Easing.sin) }),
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
    >
      {artBox && layout.width > 0 ? (
        <Pressable
          disabled={!onSelectMuscle}
          onPress={(event) => onTap(event.nativeEvent.locationX, event.nativeEvent.locationY)}
          style={StyleSheet.absoluteFill}
          accessibilityRole={onSelectMuscle ? "button" : undefined}
          accessibilityLabel={onSelectMuscle ? t("avatar.pickMuscle") : undefined}
        >
          <View style={[styles.art, { left: artBox.x, top: artBox.y, width: artBox.width, height: artBox.height }]}>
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
  return (
    <Canvas style={{ width, height }} pointerEvents="none">
      {baseImage ? (
        <SkiaImage image={baseImage} x={0} y={0} width={width} height={height} fit="fill" />
      ) : null}
      {zones.map((zone) => (
        <TintedMask
          key={zone.muscle}
          source={zone.source}
          color={zone.color}
          opacity={zone.opacity}
          width={width}
          height={height}
          pulse={zone.pulse || zone.selected}
          pulseValue={pulse}
          reduceMotion={reduceMotion}
          blend="screen"
        />
      ))}
      <Group
        layer={
          <Paint blendMode="plus" opacity={0.55}>
            <Blur blur={(14 * width) / 360} mode="decal" />
          </Paint>
        }
      >
        {zones.map((zone) => (
          <TintedMask
            key={`glow-${zone.muscle}`}
            source={zone.source}
            color={zone.color}
            opacity={zone.opacity}
            width={width}
            height={height}
            pulse={false}
            pulseValue={pulse}
            reduceMotion
            blend="srcOver"
          />
        ))}
      </Group>
      {zones
        .filter((zone) => zone.hotCore)
        .map((zone) => (
          <TintedMask
            key={`core-${zone.muscle}`}
            source={zone.source}
            color="#FFC09A"
            opacity={Math.min(1, zone.opacity * 0.18)}
            width={width}
            height={height}
            pulse={false}
            pulseValue={pulse}
            reduceMotion
            blend="plus"
          />
        ))}
    </Canvas>
  );
}

function TintedMask({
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
  blend: "screen" | "plus" | "srcOver";
}) {
  const image = useImage(source as number);
  const animatedOpacity = useDerivedValue(() => {
    if (pulse && !reduceMotion) return opacity * pulseValue.value;
    return opacity;
  });
  if (!image) return null;
  return (
    <Group blendMode={blend} opacity={animatedOpacity}>
      <SkiaImage image={image} x={0} y={0} width={width} height={height} fit="fill">
        <BlendColor color={color} mode="srcIn" />
      </SkiaImage>
    </Group>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, width: "100%", height: "100%" },
  art: { position: "absolute", overflow: "hidden" },
});
