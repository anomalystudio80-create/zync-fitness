import { memo, type RefObject, useEffect, useId, useMemo, useRef } from "react";
import { Image as RNImage, Platform, StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, {
  ClipPath,
  Defs,
  Ellipse,
  G,
  Image as SvgImage,
  Mask,
  Path,
  RadialGradient,
  Stop,
} from "react-native-svg";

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
/** Soft glow extent beyond the region ellipse. */
const GLOW_PAD = 1.55;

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
 * Backlit silhouette body map: charcoal body + soft backlight as SVG images
 * sharing one viewBox with clipped RadialGradient region glows. One coordinate
 * frame keeps the figure centered and the washes on the right body parts.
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
  const backlightUri = assetUri(layersRaster.backlight);
  const bodyUri = assetUri(layersRaster.body);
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

  const breathe = useSharedValue(reduceMotion || compact ? 1 : 0.94);
  useEffect(() => {
    if (!active || reduceMotion || compact) {
      cancelAnimation(breathe);
      breathe.value = 1;
      return;
    }
    breathe.value = withRepeat(
      withTiming(1, { duration: BREATHE_MS, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
    return () => cancelAnimation(breathe);
  }, [active, breathe, compact, reduceMotion]);

  const backlightProps = useAnimatedProps(() => ({
    opacity: reduceMotion || compact ? 1 : 0.9 + 0.1 * breathe.value,
  }));

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`${t("today.bodyMap")}, ${facing === "front" ? t("avatar.front") : t("avatar.back")}`}
      style={compact ? styles.compact : styles.stage}
    >
      <View style={[styles.art, { aspectRatio: box.width / box.height }]}>
        <Svg
          width="100%"
          height="100%"
          viewBox={viewBox}
          preserveAspectRatio="xMidYMid meet"
          style={StyleSheet.absoluteFill}
        >
          <Defs>
            <ClipPath id={`${gid}clip`}>
              <Path d={face.silhouette} />
            </ClipPath>
            {/* PNG alpha mask tracks the charcoal body exactly (path clip is a fallback). */}
            {bodyUri ? (
              <Mask
                id={`${gid}mask`}
                x={box.x}
                y={box.y}
                width={box.width}
                height={box.height}
                maskUnits="userSpaceOnUse"
                // Web expects CSS mask-type; native uses maskType.
                {...(Platform.OS === "web"
                  ? ({ style: { maskType: "alpha" } } as object)
                  : { maskType: "alpha" })}
              >
                <SvgImage
                  href={bodyUri}
                  x={box.x}
                  y={box.y}
                  width={box.width}
                  height={box.height}
                  preserveAspectRatio="xMidYMid meet"
                />
              </Mask>
            ) : null}
            {layers.map((layer) => {
              const paint = heatPaint(fatigueOf(states, layer.muscle), pinned.has(layer.muscle));
              return layer.pieces.map((piece) => {
                const glow = glowOf(piece);
                const rx = glow.rx * GLOW_PAD;
                const ry = glow.ry * GLOW_PAD;
                // Web SVG radialGradient only honors `r` (not rx/ry). Scale the
                // circle into an ellipse so falloff stays soft on every platform.
                const r = Math.max(rx, ry, 1);
                const id = `${gid}rg-${piece.id}`;
                const transform = `translate(${glow.cx} ${glow.cy}) scale(${rx / r} ${ry / r}) translate(${-glow.cx} ${-glow.cy})`;
                return (
                  <RadialGradient
                    key={id}
                    id={id}
                    cx={glow.cx}
                    cy={glow.cy}
                    r={r}
                    fx={glow.cx}
                    fy={glow.cy}
                    gradientUnits="userSpaceOnUse"
                    gradientTransform={transform}
                  >
                    <Stop offset="0%" stopColor={paint.color} stopOpacity={1} />
                    <Stop offset="35%" stopColor={paint.color} stopOpacity={0.55} />
                    <Stop offset="68%" stopColor={paint.color} stopOpacity={0.18} />
                    <Stop offset="100%" stopColor={paint.color} stopOpacity={0} />
                  </RadialGradient>
                );
              });
            })}
          </Defs>

          <AnimatedG animatedProps={backlightProps}>
            {backlightUri ? (
              <SvgImage
                href={backlightUri}
                x={box.x}
                y={box.y}
                width={box.width}
                height={box.height}
                preserveAspectRatio="xMidYMid meet"
              />
            ) : null}
          </AnimatedG>

          {bodyUri ? (
            <SvgImage
              href={bodyUri}
              x={box.x}
              y={box.y}
              width={box.width}
              height={box.height}
              preserveAspectRatio="xMidYMid meet"
            />
          ) : null}

          <G
            clipPath={`url(#${gid}clip)`}
            mask={bodyUri ? `url(#${gid}mask)` : undefined}
          >
            {layers.map((layer) => (
              <RegionGlow
                key={layer.muscle}
                gid={gid}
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

type RegionGlowProps = {
  gid: string;
  layer: MuscleLayer;
  fatigue: number;
  targeted: boolean;
  selected: boolean;
  pulse: SharedValue<number>;
  dim: SharedValue<number>;
  reduceMotion: boolean;
};

/** Soft radial wash for one catalog muscle (both sides), clipped by the parent. */
const RegionGlow = memo(function RegionGlow({
  gid,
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
        return (
          <Ellipse
            key={piece.id}
            cx={glow.cx}
            cy={glow.cy}
            rx={glow.rx * GLOW_PAD}
            ry={glow.ry * GLOW_PAD}
            fill={`url(#${gid}rg-${piece.id})`}
          />
        );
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

type RasterSource = number | string | { uri?: string; default?: string | { uri?: string } };

/**
 * Metro asset id (native), packed `{ uri }` (web), or URL string → href for
 * react-native-svg Image. RN web has no Image.resolveAssetSource.
 */
function assetUri(source: RasterSource | null | undefined): string | null {
  if (source == null) return null;
  if (typeof source === "string") return source;
  if (typeof source === "object") {
    if (typeof source.uri === "string" && source.uri.length > 0) return source.uri;
    const nested = source.default;
    if (typeof nested === "string") return nested;
    if (nested && typeof nested === "object" && typeof nested.uri === "string") return nested.uri;
    return null;
  }
  const resolve = RNImage.resolveAssetSource;
  if (typeof resolve === "function") {
    const resolved = resolve(source);
    return resolved?.uri ?? null;
  }
  return null;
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
    width: "100%",
    alignSelf: "center",
  },
});
