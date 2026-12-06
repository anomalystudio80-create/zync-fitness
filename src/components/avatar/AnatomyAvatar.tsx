import { memo, type RefObject, useEffect, useId, useMemo, useRef } from "react";
import { Image, Platform, StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { ClipPath, Defs, Ellipse, G, Path } from "react-native-svg";

import {
  artViewBox,
  faceArt,
  type MuscleLayer,
  muscleLayers,
} from "@/components/avatar/art";
import { glowOf } from "@/components/avatar/art/backlit";
import { bodyLayers } from "@/components/avatar/art/baseImages";
import type { AnatomyFacing } from "@/components/avatar/anatomySvg";
import { fatigueOf, shouldPulse } from "@/lib/bodyMap";
import { FATIGUE } from "@/lib/fatigue";
import { heatPaint } from "@/lib/heat";
import { type MuscleGroup } from "@/lib/muscles";
import type { BiologicalSex } from "@/types/database";
import type { MuscleStateMap } from "@/services/database";
import { t } from "@/i18n";

const AnimatedG = Animated.createAnimatedComponent(G);

const COLOR_MS = 550;
const PULSE_MS = 1100;
const SELECT_MS = 240;
const BREATHE_MS = 4200;
/** Other regions while one group is selected. */
const DIMMED = 0.72;
/** Hit pad beyond the glow ellipse, in image units. */
const HIT_PAD = 1.55;

type AnatomyAvatarProps = {
  states?: Partial<MuscleStateMap>;
  facing?: AnatomyFacing;
  targeted?: MuscleGroup[];
  /** Brightens and pulses these groups on both sides. */
  selected?: readonly MuscleGroup[] | null;
  onSelectMuscle?: (muscle: MuscleGroup) => void;
  compact?: boolean;
  /** Body model to draw. */
  sex?: BiologicalSex | null;
  /** Hidden faces (mid-flip) stop pulsing and breathing. */
  active?: boolean;
};

/**
 * Backlit silhouette body map: matte charcoal figure over a soft warm
 * backlight, with translucent region glows clipped to the body. Recovered
 * regions stay dark; fatigued / recovering wash orange / amber from inside.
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
  const reduceMotion = useReducedMotion();
  const rawId = useId();
  const gid = useMemo(() => rawId.replace(/[^a-zA-Z0-9]/g, "") || "a", [rawId]);
  const model = sex === "female" ? "female" : "male";
  const face = faceArt(model, facing);
  const layers = muscleLayers(face);
  const box = artViewBox(face);
  const viewBox = `${box.x} ${box.y} ${box.width} ${box.height}`;
  const layersRaster = bodyLayers(model, facing);
  const pinned = useMemo(() => new Set(targeted), [targeted]);
  const selectedSet = useMemo(() => new Set(selected ?? []), [selected]);
  const selectRef = useRef(onSelectMuscle);
  selectRef.current = onSelectMuscle;

  const pulse = useSharedValue(0);
  const pulsing =
    active &&
    !reduceMotion &&
    (layers.some((layer) => shouldPulse(fatigueOf(states, layer.muscle))) || selectedSet.size > 0);
  useEffect(() => {
    if (!pulsing) {
      cancelAnimation(pulse);
      pulse.value = withTiming(0, { duration: 200 });
      return;
    }
    pulse.value = withRepeat(
      withTiming(1, { duration: PULSE_MS, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
    return () => cancelAnimation(pulse);
  }, [pulse, pulsing]);

  const dim = useSharedValue(selectedSet.size > 0 ? 1 : 0);
  useEffect(() => {
    const next = selectedSet.size > 0 ? 1 : 0;
    dim.value = reduceMotion ? next : withTiming(next, { duration: SELECT_MS });
  }, [dim, selectedSet.size, reduceMotion]);

  const breathe = useSharedValue(0);
  useEffect(() => {
    if (!active || reduceMotion || compact) {
      cancelAnimation(breathe);
      breathe.value = 0;
      return;
    }
    breathe.value = withRepeat(
      withTiming(1, { duration: BREATHE_MS, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
    return () => cancelAnimation(breathe);
  }, [active, breathe, compact, reduceMotion]);

  const backlightStyle = useAnimatedStyle(() => ({
    opacity: reduceMotion || compact ? 1 : 0.92 + 0.08 * breathe.value,
  }));

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`${t("today.bodyMap")}, ${facing === "front" ? t("avatar.front") : t("avatar.back")}`}
      style={compact ? styles.compact : styles.stage}
    >
      <View style={[styles.art, { aspectRatio: box.width / box.height }]}>
        <Animated.View style={[StyleSheet.absoluteFill, backlightStyle]} pointerEvents="none">
          <Image
            source={layersRaster.backlight}
            style={StyleSheet.absoluteFill}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
          />
        </Animated.View>
        <Image
          source={layersRaster.body}
          style={StyleSheet.absoluteFill}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
        />
        <Svg width="100%" height="100%" viewBox={viewBox} preserveAspectRatio="xMidYMid meet" style={StyleSheet.absoluteFill}>
          <Defs>
            <ClipPath id={`${gid}clip`}>
              <Path d={face.silhouette} />
            </ClipPath>
          </Defs>

          <G clipPath={`url(#${gid}clip)`}>
            {layers.map((layer) => (
              <RegionGlow
                key={layer.muscle}
                layer={layer}
                fatigue={fatigueOf(states, layer.muscle)}
                targeted={pinned.has(layer.muscle)}
                selected={selectedSet.has(layer.muscle)}
                pulse={pulse}
                dim={dim}
                reduceMotion={reduceMotion}
              />
            ))}
          </G>

          {onSelectMuscle ? <HitLayer layers={layers} onSelect={selectRef} /> : null}
        </Svg>
      </View>
    </View>
  );
}

/** Nested soft rings approximate a RadialGradient falloff without hard edges. */
const GLOW_RINGS = [
  { scale: 1.55, weight: 0.22 },
  { scale: 1.15, weight: 0.38 },
  { scale: 0.72, weight: 0.55 },
] as const;

type RegionGlowProps = {
  layer: MuscleLayer;
  fatigue: number;
  targeted: boolean;
  selected: boolean;
  pulse: SharedValue<number>;
  dim: SharedValue<number>;
  reduceMotion: boolean;
};

/** Soft radial wash for one catalog muscle (both sides). */
const RegionGlow = memo(function RegionGlow({
  layer,
  fatigue,
  targeted,
  selected,
  pulse,
  dim,
  reduceMotion,
}: RegionGlowProps) {
  const paint = heatPaint(fatigue, targeted);
  const baseOpacity = paint.opacity;
  const lift = useSharedValue(selected ? 1 : 0);
  const shown = useSharedValue(baseOpacity);
  const hot = useSharedValue(fatigue > FATIGUE.AI_AVOID ? 1 : 0);

  useEffect(() => {
    shown.value = reduceMotion
      ? baseOpacity
      : withTiming(baseOpacity, { duration: COLOR_MS, easing: Easing.out(Easing.cubic) });
    hot.value = fatigue > FATIGUE.AI_AVOID ? 1 : 0;
  }, [baseOpacity, fatigue, hot, reduceMotion, shown]);

  useEffect(() => {
    const next = selected ? 1 : 0;
    lift.value = reduceMotion ? next : withTiming(next, { duration: SELECT_MS });
  }, [lift, reduceMotion, selected]);

  const groupProps = useAnimatedProps(() => {
    const cookedPulse = 0.14 * hot.value * pulse.value * (1 - lift.value);
    const selectBoost = 0.2 * lift.value + 0.14 * lift.value * pulse.value;
    const dimFactor = 1 - (1 - DIMMED) * dim.value * (1 - lift.value);
    const opacity = (shown.value * (1 - cookedPulse) + selectBoost) * dimFactor;
    return { opacity: Math.max(0, Math.min(1, opacity)) };
  });

  return (
    <AnimatedG animatedProps={groupProps}>
      {layer.pieces.map((piece) => {
        const glow = glowOf(piece);
        return GLOW_RINGS.map((ring, index) => (
          <Ellipse
            key={`${piece.id}-${index}`}
            cx={glow.cx}
            cy={glow.cy}
            rx={glow.rx * ring.scale}
            ry={glow.ry * ring.scale}
            fill={paint.color}
            fillOpacity={ring.weight}
          />
        ));
      })}
    </AnimatedG>
  );
});

/**
 * Generous elliptical hit areas. Larger groups first so small limbs win on
 * overlap; exact glow fills drawn last.
 */
const HitLayer = memo(function HitLayer({
  layers,
  onSelect,
}: {
  layers: MuscleLayer[];
  onSelect: RefObject<((muscle: MuscleGroup) => void) | undefined>;
}) {
  const bySize = [...layers].sort((a, b) => b.area - a.area);
  return (
    <G fill="#000000" fillOpacity={0.001}>
      {bySize.map((layer) =>
        layer.pieces.map((piece) => {
          const glow = glowOf(piece);
          return (
            <Ellipse
              key={`near-${piece.id}`}
              cx={glow.cx}
              cy={glow.cy}
              rx={glow.rx * HIT_PAD}
              ry={glow.ry * HIT_PAD}
              {...pressProps(() => onSelect.current?.(layer.muscle))}
            />
          );
        }),
      )}
      {layers.map((layer) =>
        layer.pieces.map((piece) => {
          const glow = glowOf(piece);
          return (
            <Ellipse
              key={`hit-${piece.id}`}
              cx={glow.cx}
              cy={glow.cy}
              rx={glow.rx}
              ry={glow.ry}
              {...pressProps(() => onSelect.current?.(layer.muscle))}
            />
          );
        }),
      )}
    </G>
  );
});

/**
 * react-native-svg's web shim turns `onPress` into `onClick` but also spreads
 * responder props onto the DOM node, which React warns about on every render.
 * It only leaves our own `onClick` alone when `onPress` is exactly null.
 */
function pressProps(handler: () => void): { onPress?: () => void } {
  if (Platform.OS === "web") return { onClick: handler, onPress: null } as unknown as { onPress?: () => void };
  return { onPress: handler };
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    width: "100%",
    alignItems: "center",
  },
  compact: {
    height: 210,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  art: {
    height: "100%",
    maxWidth: "100%",
  },
});
