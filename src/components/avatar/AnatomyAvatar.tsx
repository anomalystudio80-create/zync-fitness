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
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Stop } from "react-native-svg";

import type { AnatomyFacing } from "@/components/avatar/anatomySvg";
import { type FacePath, type MuscleLayer, prepareTrace, resolveFill } from "@/components/avatar/bodyTrace";
import { traceForSex } from "@/components/avatar/traces";
import { fatigueOf, shouldPulse } from "@/lib/bodyMap";
import { FATIGUE } from "@/lib/fatigue";
import { HEAT_RAMP, TARGET_RAMP } from "@/lib/heat";
import { type MuscleGroup } from "@/lib/muscles";
import { ZYNC } from "@/lib/theme";
import type { BiologicalSex } from "@/types/database";
import type { MuscleStateMap } from "@/services/database";
import { t } from "@/i18n";

const AnimatedG = Animated.createAnimatedComponent(G);

const COLOR_MS = 550;
const PULSE_MS = 800;
const SELECT_MS = 240;
/** Base anatomy opacity while another muscle is selected. */
const DIMMED = 0.4;

type AnatomyAvatarProps = {
  states?: Partial<MuscleStateMap>;
  facing?: AnatomyFacing;
  targeted?: MuscleGroup[];
  /** Lifted with a glow; everything else dims. */
  selected?: readonly MuscleGroup[] | null;
  onSelectMuscle?: (muscle: MuscleGroup) => void;
  compact?: boolean;
  sex?: BiologicalSex | null;
  /** Hidden faces (mid-flip) stop pulsing. */
  active?: boolean;
};

/**
 * Anatomical body map. The traced anatomy is drawn in graphite (shading kept),
 * then one heat layer per muscle group sits on top with an animated colour from
 * the recovery ramp. Pinned muscles get a dashed steel outline; the selected
 * group is redrawn above a dimmed body with a soft glow.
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
  const trace = prepareTrace(traceForSex(sex));
  const face = facing === "front" ? trace.front : trace.back;
  const pinned = useMemo(() => new Set(targeted), [targeted]);
  const lifted = face.muscles.filter((layer) => selected?.includes(layer.muscle));
  const selectRef = useRef(onSelectMuscle);
  selectRef.current = onSelectMuscle;

  const pulse = useSharedValue(0);
  const pulsing = active && !reduceMotion && face.muscles.some((layer) => shouldPulse(fatigueOf(states, layer.muscle)));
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
  const baseProps = useAnimatedProps(() => ({ opacity: 1 - (1 - DIMMED) * dim.value }));

  const { box } = face;
  const floor = { cx: box.x + box.width / 2, cy: box.y + box.height * 0.965, rx: box.width * 0.3, ry: box.height * 0.016 };

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`${t("today.bodyMap")}, ${facing === "front" ? t("avatar.front") : t("avatar.back")}`}
      style={compact ? styles.compact : styles.stage}
    >
      <Svg width="100%" height="100%" viewBox={face.viewBox} preserveAspectRatio="xMidYMid meet">
        <Defs>
          {trace.gradients.map((gradient) => (
            <LinearGradient
              key={gradient.id}
              id={`${gid}${gradient.id}`}
              x1={gradient.x1}
              y1={gradient.y1}
              x2={gradient.x2}
              y2={gradient.y2}
              gradientUnits="userSpaceOnUse"
            >
              {gradient.stops.map((stop, index) => (
                <Stop key={index} offset={stop.offset} stopColor={stop.color} stopOpacity={stop.opacity} />
              ))}
            </LinearGradient>
          ))}
          <RadialGradient id={`${gid}floor`} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor="#000000" stopOpacity={0.55} />
            <Stop offset="1" stopColor="#000000" stopOpacity={0} />
          </RadialGradient>
        </Defs>

        <Ellipse cx={floor.cx} cy={floor.cy} rx={floor.rx} ry={floor.ry} fill={`url(#${gid}floor)`} />

        <AnimatedG animatedProps={baseProps}>
          <BaseLayer paths={face.base} gid={gid} />
          {face.muscles
            .filter((layer) => pinned.has(layer.muscle))
            .map((layer) => (
              <G key={layer.muscle}>
                <PinOutline paths={layer.paths} />
                <MuscleBase paths={layer.paths} gid={gid} />
              </G>
            ))}
          {face.muscles.map((layer) => (
            <HeatLayer
              key={layer.muscle}
              paths={layer.paths}
              fatigue={fatigueOf(states, layer.muscle)}
              targeted={pinned.has(layer.muscle)}
              pulse={pulse}
              reduceMotion={reduceMotion}
            />
          ))}
        </AnimatedG>

        {lifted.map((layer) => (
          <LiftedMuscle
            key={layer.muscle}
            paths={layer.paths}
            gid={gid}
            fatigue={fatigueOf(states, layer.muscle)}
            targeted={pinned.has(layer.muscle)}
            pulse={pulse}
            reduceMotion={reduceMotion}
          />
        ))}

        {onSelectMuscle ? <HitLayer muscles={face.muscles} onSelect={selectRef} /> : null}
      </Svg>
    </View>
  );
}

/** ~150 static traced paths; memoised so selection and heat changes skip them. */
const BaseLayer = memo(function BaseLayer({ paths, gid }: { paths: FacePath[]; gid: string }) {
  return (
    <G>
      {paths.map((path, index) => (
        <Path key={index} d={path.d} fill={resolveFill(path.fill, gid)} />
      ))}
    </G>
  );
});

/**
 * Invisible tap targets. Wide strokes catch near misses on thin muscles
 * (forearms, calves) and the gaps between traced pieces; exact fills go on
 * top so a tap inside a muscle always picks that muscle.
 */
const HitLayer = memo(function HitLayer({
  muscles,
  onSelect,
}: {
  muscles: MuscleLayer[];
  onSelect: RefObject<((muscle: MuscleGroup) => void) | undefined>;
}) {
  return (
    <G fill="#000000" fillOpacity={0.001}>
      {muscles.map((layer) => (
        <G key={`near-${layer.muscle}`} stroke="#000000" strokeOpacity={0.001} strokeWidth={44} strokeLinejoin="round">
          {layer.paths.map((path, index) => (
            <Path key={index} d={path.d} {...pressProps(() => onSelect.current?.(layer.muscle))} />
          ))}
        </G>
      ))}
      {muscles.map((layer) => (
        <G key={`hit-${layer.muscle}`}>
          {layer.paths.map((path, index) => (
            <Path key={index} d={path.d} {...pressProps(() => onSelect.current?.(layer.muscle))} />
          ))}
        </G>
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

type HeatLayerProps = {
  paths: FacePath[];
  fatigue: number;
  targeted: boolean;
  pulse: SharedValue<number>;
  reduceMotion: boolean;
};

const HeatLayer = memo(function HeatLayer({ paths, fatigue, targeted, pulse, reduceMotion }: HeatLayerProps) {
  const animatedProps = useHeatProps(fatigue, targeted, pulse, reduceMotion);
  return (
    <AnimatedG animatedProps={animatedProps}>
      {paths.map((path, index) => (
        <Path key={index} d={path.d} />
      ))}
    </AnimatedG>
  );
});

function useHeatProps(fatigue: number, targeted: boolean, pulse: SharedValue<number>, reduceMotion: boolean) {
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

  return useAnimatedProps(() => {
    const f = level.value;
    const heat = interpolateColor(f, HEAT_RAMP.fatigue, HEAT_RAMP.color, "RGB", { gamma: 1 });
    const steel = interpolateColor(f, TARGET_RAMP.fatigue, TARGET_RAMP.color, "RGB", { gamma: 1 });
    const heatOpacity = interpolate(f, HEAT_RAMP.fatigue, HEAT_RAMP.opacity, Extrapolation.CLAMP);
    const steelOpacity = interpolate(f, TARGET_RAMP.fatigue, TARGET_RAMP.opacity, Extrapolation.CLAMP);
    const breathe = interpolate(f, [FATIGUE.AI_AVOID - 4, FATIGUE.AI_AVOID + 6], [0, 0.3], Extrapolation.CLAMP);
    return {
      fill: animatedFill(interpolateColor(pin.value, [0, 1], [heat, steel], "RGB", { gamma: 1 })),
      fillOpacity: (heatOpacity + (steelOpacity - heatOpacity) * pin.value) * (1 - breathe * pulse.value),
    };
  });
}

const IS_WEB = Platform.OS === "web";

/**
 * react-native-svg's web `setNativeProps` ignores string fills and only applies
 * the native brush shape `{ type: 0, payload: ARGB int }`; iOS takes the string.
 */
function animatedFill(color: string): string {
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

/**
 * Dashed steel ring for a muscle in today's plan. Drawn under a fresh copy of
 * the muscle's own fills, so only the outer half of the stroke shows: one clean
 * silhouette instead of dashes over every inner seam.
 */
function PinOutline({ paths }: { paths: FacePath[] }) {
  return (
    <G fill="none" stroke={ZYNC.steel} strokeWidth={8} strokeDasharray="14 9" strokeLinejoin="round">
      {paths.map((path, index) => (
        <Path key={index} d={path.d} />
      ))}
    </G>
  );
}

function MuscleBase({ paths, gid }: { paths: FacePath[]; gid: string }) {
  return (
    <G>
      {paths.map((path, index) => (
        <Path key={index} d={path.d} fill={resolveFill(path.fill, gid)} />
      ))}
    </G>
  );
}

function LiftedMuscle({
  paths,
  gid,
  fatigue,
  targeted,
  pulse,
  reduceMotion,
}: HeatLayerProps & { gid: string }) {
  const shown = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    shown.value = reduceMotion ? 1 : withTiming(1, { duration: SELECT_MS, easing: Easing.out(Easing.cubic) });
  }, [reduceMotion, shown]);
  const liftProps = useAnimatedProps(() => ({ opacity: shown.value }));

  return (
    <AnimatedG animatedProps={liftProps}>
      <G fill="none" stroke={ZYNC.ink} strokeLinejoin="round">
        <G strokeOpacity={0.1} strokeWidth={30}>
          {paths.map((path, index) => (
            <Path key={index} d={path.d} />
          ))}
        </G>
        <G strokeOpacity={0.22} strokeWidth={14}>
          {paths.map((path, index) => (
            <Path key={index} d={path.d} />
          ))}
        </G>
        <G strokeOpacity={0.9} strokeWidth={7}>
          {paths.map((path, index) => (
            <Path key={index} d={path.d} />
          ))}
        </G>
      </G>
      {targeted ? <PinOutline paths={paths} /> : null}
      <MuscleBase paths={paths} gid={gid} />
      <HeatLayer paths={paths} fatigue={fatigue} targeted={targeted} pulse={pulse} reduceMotion={reduceMotion} />
    </AnimatedG>
  );
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    width: "100%",
  },
  compact: {
    height: 210,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
});
