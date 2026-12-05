import { memo, type RefObject, useEffect, useId, useMemo, useRef } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  interpolateColor,
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { ClipPath, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";

import {
  ART_STROKE,
  type ArtPiece,
  artViewBox,
  faceArt,
  faceFibers,
  type FaceArt,
  type MuscleLayer,
  muscleLayers,
} from "@/components/avatar/art";
import type { AnatomyFacing } from "@/components/avatar/anatomySvg";
import { fatigueOf, shouldPulse } from "@/lib/bodyMap";
import { FATIGUE } from "@/lib/fatigue";
import { BODY_GLASS, HEAT_RAMP, OUTLINE_RAMP, TARGET_RAMP } from "@/lib/heat";
import { type MuscleGroup } from "@/lib/muscles";
import type { BiologicalSex } from "@/types/database";
import type { MuscleStateMap } from "@/services/database";
import { t } from "@/i18n";

const AnimatedG = Animated.createAnimatedComponent(G);
const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedRect = Animated.createAnimatedComponent(Rect);

const COLOR_MS = 550;
const PULSE_MS = 1100;
const SELECT_MS = 240;
const SCAN_MS = 2600;
const SCAN_REST_MS = 6400;
const SCAN_BAND = 150;
/** Opacity of the other muscles while one group is selected. */
const DIMMED = 0.64;
/** Hit strokes in canvas units: small groups get the wider one. */
const HIT_STROKE = { small: 46, large: 26 } as const;
const SMALL_GROUP_AREA = 5200;

type AnatomyAvatarProps = {
  states?: Partial<MuscleStateMap>;
  facing?: AnatomyFacing;
  targeted?: MuscleGroup[];
  /** Redrawn on top with a bright outline; everything else dims. */
  selected?: readonly MuscleGroup[] | null;
  onSelectMuscle?: (muscle: MuscleGroup) => void;
  compact?: boolean;
  /** Body model to draw. */
  sex?: BiologicalSex | null;
  /** Hidden faces (mid-flip) stop pulsing and scanning. */
  active?: boolean;
};

/**
 * Anatomical body map drawn from the hand-authored art: a smoky glass figure
 * with a cyan rim, and every muscle as its own closed path. Each catalog group
 * paints with one animated fill and outline from the recovery ramp, so colour
 * stays exactly inside the muscle's own edge.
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
  const face = faceArt(sex, facing);
  const layers = muscleLayers(face);
  const box = artViewBox(face);
  const viewBox = `${box.x} ${box.y} ${box.width} ${box.height}`;
  const pinned = useMemo(() => new Set(targeted), [targeted]);
  const lifted = useMemo(() => liftedSides(face, selected), [face, selected]);
  const selectRef = useRef(onSelectMuscle);
  selectRef.current = onSelectMuscle;

  const pulse = useSharedValue(0);
  const pulsing = active && !reduceMotion && layers.some((layer) => shouldPulse(fatigueOf(states, layer.muscle)));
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

  const dim = useSharedValue(lifted.length > 0 ? 1 : 0);
  useEffect(() => {
    const next = lifted.length > 0 ? 1 : 0;
    dim.value = reduceMotion ? next : withTiming(next, { duration: SELECT_MS });
  }, [dim, lifted.length, reduceMotion]);
  const dimProps = useAnimatedProps(() => ({ opacity: 1 - (1 - DIMMED) * dim.value }));

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`${t("today.bodyMap")}, ${facing === "front" ? t("avatar.front") : t("avatar.back")}`}
      style={compact ? styles.compact : styles.stage}
    >
      <View style={[styles.art, { aspectRatio: box.width / box.height }]}>
        <Svg width="100%" height="100%" viewBox={viewBox} preserveAspectRatio="xMidYMid meet">
          <Defs>
            <LinearGradient id={`${gid}glass`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={BODY_GLASS.top} />
              <Stop offset="0.5" stopColor={BODY_GLASS.mid} />
              <Stop offset="1" stopColor={BODY_GLASS.bottom} />
            </LinearGradient>
            <LinearGradient id={`${gid}gloss`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.26} />
              <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={0} />
              <Stop offset="1" stopColor="#000000" stopOpacity={0.26} />
            </LinearGradient>
            <LinearGradient id={`${gid}scan`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={BODY_GLASS.glow} stopOpacity={0} />
              <Stop offset="0.8" stopColor={BODY_GLASS.glow} stopOpacity={0.2} />
              <Stop offset="0.96" stopColor={BODY_GLASS.rim} stopOpacity={0.75} />
              <Stop offset="1" stopColor={BODY_GLASS.rim} stopOpacity={0} />
            </LinearGradient>
            <RadialGradient id={`${gid}floor`} cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0" stopColor="#000000" stopOpacity={0.6} />
              <Stop offset="1" stopColor="#000000" stopOpacity={0} />
            </RadialGradient>
            <ClipPath id={`${gid}clip`}>
              <Path d={face.silhouette} />
            </ClipPath>
          </Defs>

          <Ellipse cx={face.width / 2} cy={face.bounds[3] + 4} rx={face.width * 0.3} ry={12} fill={`url(#${gid}floor)`} />
          <BodyLayer face={face} gid={gid} />

          <AnimatedG animatedProps={dimProps}>
            {layers.map((layer) => (
              <MusclePaint
                key={layer.muscle}
                d={layer.d}
                fatigue={fatigueOf(states, layer.muscle)}
                targeted={pinned.has(layer.muscle)}
                pulse={pulse}
                reduceMotion={reduceMotion}
              />
            ))}
            <TextureLayer pieces={face.pieces} fibers={faceFibers(face)} gid={gid} />
          </AnimatedG>

          {!compact && active && !reduceMotion ? <ScanLine face={face} gid={gid} /> : null}
          {onSelectMuscle ? <HitLayer layers={layers} onSelect={selectRef} /> : null}
        </Svg>

        {lifted.map((side) => (
          <LiftedSide
            key={side.key}
            side={side}
            viewBox={viewBox}
            box={box}
            gid={gid}
            states={states}
            pinned={pinned}
            pulse={pulse}
            reduceMotion={reduceMotion}
          />
        ))}
      </View>
    </View>
  );
}

/** Rim glow, glass body and anatomy lines. Static, so selection and heat changes skip it. */
const BodyLayer = memo(function BodyLayer({ face, gid }: { face: FaceArt; gid: string }) {
  return (
    <G>
      <G fill="none" stroke={BODY_GLASS.glow} strokeLinejoin="round">
        <Path d={face.silhouette} strokeWidth={16} strokeOpacity={0.05} />
        <Path d={face.silhouette} strokeWidth={9} strokeOpacity={0.08} />
        <Path d={face.silhouette} strokeWidth={4.5} strokeOpacity={0.16} />
      </G>
      <Path
        d={face.silhouette}
        fill={`url(#${gid}glass)`}
        fillOpacity={0.94}
        stroke={BODY_GLASS.rim}
        strokeOpacity={0.85}
        strokeWidth={ART_STROKE.rim}
        strokeLinejoin="round"
      />
      <Path
        d={face.details}
        fill="none"
        stroke={BODY_GLASS.line}
        strokeOpacity={0.28}
        strokeWidth={ART_STROKE.detail}
        strokeLinecap="round"
      />
    </G>
  );
});

/** Per-muscle top light and the fiber striations, laid over the animated fills. */
const TextureLayer = memo(function TextureLayer({
  pieces,
  fibers,
  gid,
}: {
  pieces: readonly ArtPiece[];
  fibers: string;
  gid: string;
}) {
  return (
    <G>
      <G fill={`url(#${gid}gloss)`}>
        {pieces.map((piece) => (
          <Path key={piece.id} d={piece.d} />
        ))}
      </G>
      <Path
        d={fibers}
        fill="none"
        stroke="#FFFFFF"
        strokeOpacity={0.26}
        strokeWidth={ART_STROKE.fiber}
        strokeLinecap="round"
      />
    </G>
  );
});

/** A soft line that sweeps down the figure now and then, clipped to the body. */
function ScanLine({ face, gid }: { face: FaceArt; gid: string }) {
  const sweep = useSharedValue(0);
  useEffect(() => {
    sweep.value = withDelay(
      900,
      withRepeat(
        withSequence(
          withTiming(1, { duration: SCAN_MS, easing: Easing.inOut(Easing.quad) }),
          withDelay(SCAN_REST_MS, withTiming(0, { duration: 0 })),
        ),
        -1,
      ),
    );
    return () => cancelAnimation(sweep);
  }, [sweep]);

  const top = face.bounds[1] - SCAN_BAND;
  const travel = face.bounds[3] - face.bounds[1] + SCAN_BAND;
  const animatedProps = useAnimatedProps(() => ({
    y: top + travel * sweep.value,
    opacity: Math.sin(Math.PI * sweep.value),
  }));

  return (
    <G clipPath={`url(#${gid}clip)`}>
      <AnimatedRect
        x={0}
        y={top}
        width={face.width}
        height={SCAN_BAND}
        opacity={0}
        fill={`url(#${gid}scan)`}
        animatedProps={animatedProps}
      />
    </G>
  );
}

/**
 * Invisible tap targets. Wide strokes catch near misses, widest on the small
 * groups and drawn last so they win around their own muscle; exact fills go on
 * top so a tap inside a muscle always picks that muscle.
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
      <G stroke="#000000" strokeOpacity={0.001} strokeLinejoin="round">
        {bySize.map((layer) => (
          <Path
            key={`near-${layer.muscle}`}
            d={layer.d}
            strokeWidth={layer.area < SMALL_GROUP_AREA ? HIT_STROKE.small : HIT_STROKE.large}
            {...pressProps(() => onSelect.current?.(layer.muscle))}
          />
        ))}
      </G>
      {layers.map((layer) => (
        <Path key={`hit-${layer.muscle}`} d={layer.d} {...pressProps(() => onSelect.current?.(layer.muscle))} />
      ))}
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

type MusclePaintProps = {
  d: string;
  fatigue: number;
  targeted: boolean;
  pulse: SharedValue<number>;
  reduceMotion: boolean;
  /** Selected copy: fixed bright outline instead of the ramp's. */
  lifted?: boolean;
};

/** One muscle group: fill and outline animate along the recovery ramp. */
const MusclePaint = memo(function MusclePaint({ d, fatigue, targeted, pulse, reduceMotion, lifted = false }: MusclePaintProps) {
  const level = useSharedValue(fatigue);
  const pin = useSharedValue(targeted ? 1 : 0);

  useEffect(() => {
    level.value = reduceMotion
      ? fatigue
      : withTiming(fatigue, { duration: COLOR_MS, easing: Easing.out(Easing.cubic) });
  }, [fatigue, level, reduceMotion]);

  useEffect(() => {
    const next = targeted ? 1 : 0;
    pin.value = reduceMotion ? next : withTiming(next, { duration: COLOR_MS });
  }, [pin, reduceMotion, targeted]);

  const animatedProps = useAnimatedProps(() => {
    const f = level.value;
    const heat = interpolateColor(f, HEAT_RAMP.fatigue, HEAT_RAMP.color, "RGB", { gamma: 1 });
    const plan = interpolateColor(f, TARGET_RAMP.fatigue, TARGET_RAMP.color, "RGB", { gamma: 1 });
    const heatOpacity = interpolate(f, HEAT_RAMP.fatigue, HEAT_RAMP.opacity, Extrapolation.CLAMP);
    const planOpacity = interpolate(f, TARGET_RAMP.fatigue, TARGET_RAMP.opacity, Extrapolation.CLAMP);
    const breathe = interpolate(f, [FATIGUE.AI_AVOID - 4, FATIGUE.AI_AVOID + 6], [0, 0.24], Extrapolation.CLAMP);
    const fill = animatedColor(interpolateColor(pin.value, [0, 1], [heat, plan], "RGB", { gamma: 1 }));
    const fillOpacity = (heatOpacity + (planOpacity - heatOpacity) * pin.value) * (1 - breathe * pulse.value);
    if (lifted) return { fill, fillOpacity, stroke: animatedColor("rgba(255, 255, 255, 1)"), strokeOpacity: 1 };
    const outline = interpolateColor(f, OUTLINE_RAMP.fatigue, OUTLINE_RAMP.color, "RGB", { gamma: 1 });
    const outlineOpacity = interpolate(f, OUTLINE_RAMP.fatigue, OUTLINE_RAMP.opacity, Extrapolation.CLAMP);
    return {
      fill,
      fillOpacity,
      stroke: animatedColor(interpolateColor(pin.value, [0, 1], [outline, BODY_GLASS.cyan], "RGB", { gamma: 1 })),
      strokeOpacity: outlineOpacity + (1 - outlineOpacity) * pin.value,
    };
  });

  return (
    <AnimatedPath
      d={d}
      strokeLinejoin="round"
      strokeWidth={lifted ? ART_STROKE.selected : ART_STROKE.outline}
      animatedProps={animatedProps}
    />
  );
});

const IS_WEB = Platform.OS === "web";

/**
 * react-native-svg's web `setNativeProps` ignores string colours and only
 * applies the native brush shape `{ type: 0, payload: ARGB int }`; iOS parses
 * the `rgba()` string Reanimated produces.
 */
function animatedColor(color: string): string {
  "worklet";
  if (!IS_WEB) return color;
  const open = color.indexOf("(");
  const parts = color.slice(open + 1, color.length - 1).split(",");
  const r = Math.round(Number(parts[0])) & 255;
  const g = Math.round(Number(parts[1])) & 255;
  const b = Math.round(Number(parts[2])) & 255;
  const a = Math.round((parts[3] === undefined ? 1 : Number(parts[3])) * 255) & 255;
  return { type: 0, payload: ((a << 24) | (r << 16) | (g << 8) | b) >>> 0 } as unknown as string;
}

type Lifted = {
  key: string;
  groups: { muscle: MuscleGroup; d: string }[];
  pieces: ArtPiece[];
  fibers: string;
  /** Centre the group scales around, in canvas units. */
  cx: number;
  cy: number;
};

/** Selected pieces split per side of the body, so each side scales around its own centre. */
function liftedSides(face: FaceArt, selected: readonly MuscleGroup[] | null): Lifted[] {
  if (!selected || selected.length === 0) return [];
  const sides: Lifted[] = [];
  for (const side of ["l", "r"] as const) {
    const pieces = face.pieces.filter((piece) => piece.side === side && selected.includes(piece.muscle));
    if (pieces.length === 0) continue;
    const muscles = [...new Set(pieces.map((piece) => piece.muscle))];
    const minX = Math.min(...pieces.map((piece) => piece.box[0]));
    const minY = Math.min(...pieces.map((piece) => piece.box[1]));
    const maxX = Math.max(...pieces.map((piece) => piece.box[2]));
    const maxY = Math.max(...pieces.map((piece) => piece.box[3]));
    sides.push({
      key: `${side}-${muscles.join("+")}`,
      groups: muscles.map((muscle) => ({
        muscle,
        d: pieces
          .filter((piece) => piece.muscle === muscle)
          .map((piece) => piece.d)
          .join(""),
      })),
      pieces,
      fibers: pieces.map((piece) => piece.fibers).join(""),
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
    });
  }
  return sides;
}

/**
 * The selected muscle, redrawn above the dimmed body with a bright outline.
 * It lives in its own view so the slight scale and pulse are plain view
 * transforms around the muscle's centre.
 */
function LiftedSide({
  side,
  viewBox,
  box,
  gid,
  states,
  pinned,
  pulse,
  reduceMotion,
}: {
  side: Lifted;
  viewBox: string;
  box: { x: number; y: number; width: number; height: number };
  gid: string;
  states: Partial<MuscleStateMap>;
  pinned: Set<MuscleGroup>;
  pulse: SharedValue<number>;
  reduceMotion: boolean;
}) {
  const shown = useSharedValue(reduceMotion ? 1 : 0);
  const beat = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) {
      shown.value = 1;
      return;
    }
    shown.value = withTiming(1, { duration: SELECT_MS, easing: Easing.out(Easing.cubic) });
    beat.value = withRepeat(withTiming(1, { duration: 900, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(beat);
  }, [beat, reduceMotion, shown]);

  const style = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ scale: reduceMotion ? 1 : 1 + 0.03 * shown.value + 0.025 * beat.value }],
  }));
  const origin = `${(((side.cx - box.x) / box.width) * 100).toFixed(2)}% ${(((side.cy - box.y) / box.height) * 100).toFixed(2)}%`;

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { transformOrigin: origin }, style]}>
      <Svg width="100%" height="100%" viewBox={viewBox} preserveAspectRatio="xMidYMid meet">
        <Defs>
          <LinearGradient id={`${gid}liftgloss`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.3} />
            <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={0} />
            <Stop offset="1" stopColor="#000000" stopOpacity={0.22} />
          </LinearGradient>
        </Defs>
        <Path d={side.pieces.map((piece) => piece.d).join("")} fill={BODY_GLASS.mid} />
        {side.groups.map((group) => (
          <MusclePaint
            key={group.muscle}
            d={group.d}
            fatigue={fatigueOf(states, group.muscle)}
            targeted={pinned.has(group.muscle)}
            pulse={pulse}
            reduceMotion={reduceMotion}
            lifted
          />
        ))}
        <G fill={`url(#${gid}liftgloss)`}>
          {side.pieces.map((piece) => (
            <Path key={piece.id} d={piece.d} />
          ))}
        </G>
        <Path
          d={side.fibers}
          fill="none"
          stroke="#FFFFFF"
          strokeOpacity={0.3}
          strokeWidth={ART_STROKE.fiber}
          strokeLinecap="round"
        />
      </Svg>
    </Animated.View>
  );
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
