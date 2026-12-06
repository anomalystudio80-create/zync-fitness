import { MaterialCommunityIcons } from "@expo/vector-icons";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  FadeIn,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, Ellipse, Line, Path, RadialGradient, Stop } from "react-native-svg";

import { AnatomyAvatar } from "@/components/avatar/AnatomyAvatar";
import { MuscleSheet } from "@/components/avatar/MuscleSheet";
import type { AnatomyFacing } from "@/components/avatar/anatomySvg";
import { artViewBox, calloutAnchor, faceArt } from "@/components/avatar/art";
import { Text } from "@/components/ui/ScaledText";
import { useUserProfile } from "@/hooks/UserProfileProvider";
import {
  bodyHeightFor,
  bodyMapSummary,
  CALLOUT,
  calloutLayout,
  type CalloutLayout,
  calloutReadyLabel,
  facingForSelection,
  muscleA11yLabel,
  muscleDetail,
  type MuscleDetail,
  nextSelection,
  rankedChips,
  resolveBodyModel,
  type BodyMapSummary,
  type BodyModelChoice,
} from "@/lib/bodyMap";
import { TYPE } from "@/lib/fonts";
import { haptics } from "@/lib/haptics";
import { BODY_GLASS, heatLegend, heatOutline, heatSwatch } from "@/lib/heat";
import { type MuscleGroup } from "@/lib/muscles";
import { UI, ZYNC } from "@/lib/theme";
import { saveBodyModelChoice, useBodyModelChoice } from "@/services/bodyModelStore";
import type { MuscleStateMap } from "@/services/database";
import type { WorkoutWithExercises } from "@/types/database";
import { t } from "@/i18n";

type AvatarStageProps = {
  states: Partial<MuscleStateMap>;
  caption?: string;
  /** Body area height. Defaults to a share of the window so SE through Pro Max fit. */
  height?: number;
  targetMuscles?: MuscleGroup[];
  /** Feeds "last trained" in the muscle detail. */
  recentWorkouts?: WorkoutWithExercises[];
  onMarkSore?: (muscles: MuscleGroup[]) => void;
  onMarkRecovered?: (muscles: MuscleGroup[]) => void;
  onTargetToday?: (muscles: MuscleGroup[]) => void;
  /**
   * Fired once per newly opened muscle detail with offsets from the top of the
   * card, so the screen can scroll the panel into view without hiding the body.
   */
  onRevealDetail?: (layout: { stageTop: number; detailBottom: number }) => void;
  /** Preview / screenshot helpers — pin facing, selection and body model. */
  initialFacing?: AnatomyFacing;
  initialSelection?: MuscleGroup[] | null;
  forceModel?: BodyModelChoice;
};

const FLIP_MS = 520;
const SHIFT_MS = 280;
const LEGEND = heatLegend();

export function AvatarStage({
  states,
  caption,
  height,
  targetMuscles = [],
  recentWorkouts = [],
  onMarkSore,
  onMarkRecovered,
  onTargetToday,
  onRevealDetail,
  initialFacing = "front",
  initialSelection = null,
  forceModel,
}: AvatarStageProps) {
  const { bio } = useUserProfile();
  const model = forceModel ?? resolveBodyModel(useBodyModelChoice(), bio?.biologicalSex);
  const { height: windowHeight } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const [facing, setFacing] = useState<AnatomyFacing>(initialFacing);
  const [selection, setSelection] = useState<MuscleGroup[] | null>(initialSelection);
  // The back face mounts on the first turn, then stays for instant flips.
  const [backMounted, setBackMounted] = useState(false);
  if (facing === "back" && !backMounted) setBackMounted(true);
  const [stageWidth, setStageWidth] = useState(0);
  const stageTop = useRef(0);
  const revealed = useRef<string | null>(null);
  const bodyHeight = height ?? bodyHeightFor(windowHeight);
  const tappable = onMarkSore !== undefined && onMarkRecovered !== undefined && onTargetToday !== undefined;

  const summary = useMemo(() => bodyMapSummary(states), [states]);
  const chips = useMemo(() => rankedChips(states), [states]);
  const detail = useMemo(
    () =>
      selection
        ? muscleDetail({ muscles: selection, states, workouts: recentWorkouts, targeted: targetMuscles })
        : null,
    [recentWorkouts, selection, states, targetMuscles],
  );

  const callout = useMemo(() => {
    if (!selection) return null;
    const face = faceArt(model, facing);
    const anchor = calloutAnchor(face, selection);
    if (!anchor) return null;
    return calloutLayout({
      stageWidth,
      stageHeight: bodyHeight,
      box: artViewBox(face),
      bodyLeft: face.bounds[0],
      bodyRight: face.bounds[2],
      anchor,
    });
  }, [bodyHeight, facing, model, selection, stageWidth]);

  const flip = useSharedValue(facing === "back" ? 1 : 0);
  useEffect(() => {
    const next = facing === "back" ? 1 : 0;
    flip.value = withTiming(next, {
      duration: reduceMotion ? 160 : FLIP_MS,
      easing: Easing.inOut(Easing.cubic),
    });
  }, [facing, flip, reduceMotion]);

  // Two faces, one turn: front rotates away to 90°, back arrives from -90°.
  // Reduce Motion keeps a short cross-fade with no rotation or scale.
  const frontStyle = useAnimatedStyle(() => {
    const p = flip.value;
    if (reduceMotion) return { opacity: 1 - p };
    return {
      opacity: p < 0.5 ? 1 : 0,
      transform: [
        { perspective: 1200 },
        { rotateY: `${p * 180}deg` },
        { scale: 1 - 0.06 * Math.sin(Math.PI * p) },
      ],
    };
  });
  const backStyle = useAnimatedStyle(() => {
    const p = flip.value;
    if (reduceMotion) return { opacity: p };
    return {
      opacity: p >= 0.5 ? 1 : 0,
      transform: [
        { perspective: 1200 },
        { rotateY: `${(p - 1) * 180}deg` },
        { scale: 1 - 0.06 * Math.sin(Math.PI * p) },
      ],
    };
  });

  // The figure slides aside while a callout is up, so the card never covers it.
  const shift = useSharedValue(0);
  const shiftTo = callout?.shift ?? 0;
  useEffect(() => {
    shift.value = reduceMotion
      ? shiftTo
      : withTiming(shiftTo, { duration: SHIFT_MS, easing: Easing.out(Easing.cubic) });
  }, [reduceMotion, shift, shiftTo]);
  const shiftStyle = useAnimatedStyle(() => ({ transform: [{ translateX: -shift.value }] }));

  const turnTo = (next: AnatomyFacing) => {
    if (next === facing) return;
    haptics.impact();
    setFacing(next);
  };

  const changeModel = (next: BodyModelChoice) => {
    if (next === model) return;
    haptics.selection();
    void saveBodyModelChoice(next);
  };

  /** A tap on the body keeps the side that was tapped. */
  const pickOnBody = (muscle: MuscleGroup) => {
    haptics.selection();
    setSelection(nextSelection(selection, muscle));
  };

  /** A chip may name a muscle on the other side, so it can turn the body. */
  const pickFromList = (muscle: MuscleGroup) => {
    haptics.selection();
    const next = nextSelection(selection, muscle);
    setSelection(next);
    const nextFacing = facingForSelection(next, facing);
    if (nextFacing !== facing) setFacing(nextFacing);
  };

  const warm = summary.cooked + summary.recovering > 0;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <PillToggle
          a11yLabel={t("avatar.bodyType")}
          value={model}
          onChange={changeModel}
          options={[
            { value: "male", label: t("avatar.male") },
            { value: "female", label: t("avatar.female") },
          ]}
        />
        <PillToggle
          a11yLabel={t("avatar.flip")}
          value={facing}
          onChange={turnTo}
          options={[
            { value: "front", label: t("avatar.front") },
            { value: "back", label: t("avatar.back") },
          ]}
        />
      </View>

      <View
        onLayout={(event) => {
          stageTop.current = event.nativeEvent.layout.y;
          setStageWidth(event.nativeEvent.layout.width);
        }}
        style={[styles.stage, { height: bodyHeight }]}
      >
        {stageWidth > 0 ? <Backdrop width={stageWidth} height={bodyHeight} /> : null}
        <Animated.View style={[StyleSheet.absoluteFill, shiftStyle]}>
          <Animated.View
            pointerEvents={facing === "front" ? "auto" : "none"}
            style={[StyleSheet.absoluteFill, frontStyle]}
          >
            <AnatomyAvatar
              states={states}
              facing="front"
              targeted={targetMuscles}
              selected={selection}
              sex={model}
              active={facing === "front"}
              onSelectMuscle={tappable ? pickOnBody : undefined}
            />
          </Animated.View>
          {backMounted ? (
            <Animated.View
              pointerEvents={facing === "back" ? "auto" : "none"}
              style={[StyleSheet.absoluteFill, backStyle]}
            >
              <AnatomyAvatar
                states={states}
                facing="back"
                targeted={targetMuscles}
                selected={selection}
                sex={model}
                active={facing === "back"}
                onSelectMuscle={tappable ? pickOnBody : undefined}
              />
            </Animated.View>
          ) : null}
        </Animated.View>
        {callout && detail && tappable ? (
          <Callout
            key={`${model}-${facing}-${detail.muscles.join("+")}`}
            layout={callout}
            detail={detail}
            width={stageWidth}
            height={bodyHeight}
            delay={reduceMotion ? 0 : callout.shift > 0 ? SHIFT_MS - 80 : 60}
          />
        ) : null}
      </View>

      <Legend summary={summary} showTarget={targetMuscles.length > 0} />

      <View
        onLayout={(event) => {
          const key = selection?.join("+") ?? null;
          if (!key) {
            revealed.current = null;
            return;
          }
          if (revealed.current === key) return;
          revealed.current = key;
          const { y, height: footerHeight } = event.nativeEvent.layout;
          onRevealDetail?.({ stageTop: stageTop.current, detailBottom: y + footerHeight });
        }}
        style={styles.footer}
      >
        {detail && tappable ? (
          <MuscleSheet
            detail={detail}
            onClose={() => setSelection(null)}
            onMarkSore={onMarkSore}
            onMarkRecovered={onMarkRecovered}
            onTargetToday={onTargetToday}
          />
        ) : (
          <>
            {caption ? (
              <View style={styles.captionRow}>
                <MaterialCommunityIcons
                  name={warm ? "fire" : "check-circle-outline"}
                  size={14}
                  color={warm ? ZYNC.orange : BODY_GLASS.cyan}
                />
                <Text style={styles.caption}>{caption}</Text>
              </View>
            ) : null}
            {tappable ? (
              <>
                <Text style={styles.kicker}>{t("avatar.tapMuscle")}</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chips}
                  accessibilityLabel={t("avatar.pickMuscle")}
                >
                  {chips.map((chip) => (
                    <Pressable
                      key={chip.key}
                      accessibilityRole="button"
                      accessibilityLabel={muscleA11yLabel(chip.muscles, states)}
                      onPress={() => chip.muscles[0] && pickFromList(chip.muscles[0])}
                      style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}
                    >
                      <View
                        style={[
                          styles.chipDot,
                          { backgroundColor: heatSwatch(chip.fatigue), borderColor: heatOutline(chip.fatigue).color },
                        ]}
                      />
                      <Text style={styles.chipLabel}>{chip.label}</Text>
                      <Text style={styles.chipValue}>{chip.recovery}%</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </>
            ) : null}
          </>
        )}
      </View>
    </View>
  );
}

/** Faint grid, a cool glow behind the figure and a few drifting motes. */
const Backdrop = memo(function Backdrop({ width, height }: { width: number; height: number }) {
  const reduceMotion = useReducedMotion();
  const grid = useMemo(() => {
    const step = 26;
    let d = "";
    for (let x = (width / 2) % step; x < width; x += step) d += `M${x.toFixed(1)} 0V${height}`;
    for (let y = step; y < height; y += step) d += `M0 ${y}H${width}`;
    return d;
  }, [height, width]);
  const motes = useMemo(() => particles(width, height), [height, width]);

  const twinkle = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return;
    twinkle.value = withRepeat(withTiming(1, { duration: 2600, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [reduceMotion, twinkle]);
  const evenStyle = useAnimatedStyle(() => ({ opacity: 0.45 + 0.55 * twinkle.value }));
  const oddStyle = useAnimatedStyle(() => ({ opacity: 1 - 0.55 * twinkle.value }));

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width={width} height={height}>
        <Defs>
          <RadialGradient id="zyncStageGlow" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={BODY_GLASS.glow} stopOpacity={0.1} />
            <Stop offset="0.55" stopColor={BODY_GLASS.glow} stopOpacity={0.03} />
            <Stop offset="1" stopColor={ZYNC.obsidian} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Path d={grid} stroke={BODY_GLASS.rim} strokeOpacity={0.045} strokeWidth={1} fill="none" />
        <Ellipse cx={width / 2} cy={height * 0.46} rx={width * 0.46} ry={height * 0.52} fill="url(#zyncStageGlow)" />
      </Svg>
      {[evenStyle, oddStyle].map((style, group) => (
        <Animated.View key={group} style={[StyleSheet.absoluteFill, style]}>
          <Svg width={width} height={height}>
            {motes
              .filter((_, index) => index % 2 === group)
              .map((mote, index) => (
                <Circle key={index} cx={mote.x} cy={mote.y} r={mote.r} fill={BODY_GLASS.rim} fillOpacity={mote.opacity} />
              ))}
          </Svg>
        </Animated.View>
      ))}
    </View>
  );
});

/** Fixed pseudo-random motes, denser near the figure. Same layout every render. */
function particles(width: number, height: number): { x: number; y: number; r: number; opacity: number }[] {
  let seed = 41;
  const next = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  return Array.from({ length: 34 }, () => {
    const side = next() < 0.5 ? -1 : 1;
    const spread = 0.14 + 0.3 * Math.pow(next(), 1.4);
    return {
      x: width / 2 + side * spread * width,
      y: (0.06 + 0.86 * next()) * height,
      r: 0.5 + next() * 0.9,
      opacity: 0.18 + next() * 0.42,
    };
  });
}

/** Glass card on the right with a thin cyan leader to the muscle. */
function Callout({
  layout,
  detail,
  width,
  height,
  delay,
}: {
  layout: CalloutLayout;
  detail: MuscleDetail;
  width: number;
  height: number;
  delay: number;
}) {
  const cardY = layout.cardTop + CALLOUT.height / 2;
  return (
    <Animated.View
      pointerEvents="none"
      entering={FadeIn.delay(delay).duration(200)}
      style={StyleSheet.absoluteFill}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={width} height={height}>
        <Line
          x1={layout.dotX}
          y1={layout.dotY}
          x2={layout.cardLeft}
          y2={cardY}
          stroke={BODY_GLASS.cyan}
          strokeWidth={1}
          strokeOpacity={0.9}
        />
        <Circle cx={layout.dotX} cy={layout.dotY} r={5.5} fill={BODY_GLASS.cyan} fillOpacity={0.22} />
        <Circle cx={layout.dotX} cy={layout.dotY} r={2.4} fill={BODY_GLASS.cyan} />
        <Circle cx={layout.cardLeft} cy={cardY} r={1.6} fill={BODY_GLASS.cyan} />
      </Svg>
      <View style={[styles.callout, { left: layout.cardLeft, top: layout.cardTop }]}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={styles.calloutName}>
          {detail.label}
        </Text>
        <Text style={styles.calloutValue}>
          {detail.recovery}
          <Text style={styles.calloutUnit}>%</Text>
        </Text>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={styles.calloutReady}>
          {calloutReadyLabel(detail)}
        </Text>
      </View>
    </Animated.View>
  );
}

function PillToggle<T extends string>({
  a11yLabel,
  value,
  onChange,
  options,
}: {
  a11yLabel: string;
  value: T;
  onChange: (next: T) => void;
  options: readonly [{ value: T; label: string }, { value: T; label: string }];
}) {
  const reduceMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const index = value === options[1].value ? 1 : 0;
  const thumb = useSharedValue(index);
  useEffect(() => {
    thumb.value = reduceMotion ? index : withTiming(index, { duration: 260, easing: Easing.out(Easing.cubic) });
  }, [index, reduceMotion, thumb]);
  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: thumb.value * (width / 2) }],
  }));

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={a11yLabel}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width - 8)}
      style={styles.toggle}
    >
      {width > 0 ? <Animated.View style={[styles.toggleThumb, { width: width / 2 }, thumbStyle]} /> : null}
      {options.map((option) => {
        const on = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, checked: on }}
            onPress={() => onChange(option.value)}
            hitSlop={6}
            style={styles.toggleOption}
          >
            <Text numberOfLines={1} style={[styles.toggleLabel, on && styles.toggleLabelOn]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
      <View pointerEvents="none" style={styles.toggleDivider} />
    </View>
  );
}

function Legend({ summary, showTarget }: { summary: BodyMapSummary; showTarget: boolean }) {
  const rows = [
    { ...LEGEND[0], label: t("avatar.legendFatigued"), count: summary.cooked, a11y: t("avatar.summaryCooked", { count: summary.cooked }) },
    { ...LEGEND[1], label: t("avatar.legendRecovering"), count: summary.recovering, a11y: t("avatar.summaryRecovering", { count: summary.recovering }) },
    { ...LEGEND[2], label: t("avatar.legendReady"), count: summary.ready, a11y: t("avatar.summaryReady", { count: summary.ready }) },
  ];
  return (
    <View
      accessible
      accessibilityLabel={`${t("avatar.legendA11y")} ${rows.map((row) => row.a11y).join(", ")}`}
      style={styles.legend}
    >
      <View style={styles.legendRow}>
        {rows.map((row) => (
          <View key={row.label} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: row.fill, borderColor: row.outline }]} />
            <Text style={styles.legendLabel}>{row.label}</Text>
            <Text style={styles.legendCount}>{row.count}</Text>
          </View>
        ))}
      </View>
      {showTarget ? (
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, styles.legendPlan]} />
          <Text style={styles.legendLabel}>{t("avatar.legendTarget")}</Text>
        </View>
      ) : null}
    </View>
  );
}

const CYAN_FILL = "rgba(63,217,245,0.2)";
const CYAN_LINE = "rgba(63,217,245,0.85)";

const styles = StyleSheet.create({
  card: {
    overflow: "hidden",
    width: "100%",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: ZYNC.line,
    backgroundColor: ZYNC.obsidian,
    paddingTop: 14,
    paddingBottom: 14,
  },
  header: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 12,
  },
  toggle: {
    flex: 1,
    flexDirection: "row",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(201,244,255,0.14)",
    backgroundColor: "rgba(201,244,255,0.03)",
    padding: 4,
  },
  toggleThumb: {
    position: "absolute",
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: CYAN_LINE,
    backgroundColor: CYAN_FILL,
    shadowColor: BODY_GLASS.cyan,
    shadowOpacity: 0.55,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  toggleDivider: {
    position: "absolute",
    left: "50%",
    top: 12,
    bottom: 12,
    width: 1,
    backgroundColor: "rgba(201,244,255,0.12)",
  },
  toggleOption: { flex: 1, minHeight: 34, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  toggleLabel: { ...TYPE.satoshiBold, fontSize: 13, color: UI.softInk },
  toggleLabelOn: { color: ZYNC.ink },
  stage: {
    width: "100%",
    marginTop: 8,
  },
  callout: {
    position: "absolute",
    width: CALLOUT.width,
    height: CALLOUT.height,
    justifyContent: "center",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(63,217,245,0.6)",
    backgroundColor: "rgba(14,22,30,0.86)",
    paddingHorizontal: 10,
    shadowColor: BODY_GLASS.cyan,
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
  },
  calloutName: { ...TYPE.satoshiBold, fontSize: 12, lineHeight: 15, color: UI.softInk },
  calloutValue: { ...TYPE.clash, fontSize: 24, lineHeight: 28, letterSpacing: -0.4, color: ZYNC.ink },
  calloutUnit: { ...TYPE.satoshiBold, fontSize: 15, color: BODY_GLASS.cyan },
  calloutReady: { ...TYPE.satoshi, fontSize: 11, lineHeight: 14, color: UI.softInk },
  legend: { marginTop: 8, alignItems: "center", gap: 6, paddingHorizontal: 12 },
  legendRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 14, rowGap: 4 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendDot: { height: 10, width: 10, borderRadius: 5, borderWidth: 1 },
  legendPlan: { backgroundColor: BODY_GLASS.frostBright, borderColor: BODY_GLASS.cyan },
  legendLabel: { ...TYPE.satoshiBold, fontSize: 12, color: UI.softInk },
  legendCount: { ...TYPE.satoshiBold, fontSize: 12, color: ZYNC.ghost },
  footer: { marginTop: 14, paddingHorizontal: 12, gap: 8 },
  captionRow: { flexDirection: "row", alignItems: "flex-start", gap: 6, paddingHorizontal: 4 },
  caption: { ...TYPE.satoshi, flex: 1, fontSize: 12, lineHeight: 17, color: UI.softInk },
  kicker: {
    ...TYPE.satoshiBold,
    marginTop: 2,
    paddingHorizontal: 4,
    fontSize: 10,
    letterSpacing: 1,
    textTransform: "uppercase",
    color: ZYNC.ghost,
  },
  chips: { gap: 8, paddingHorizontal: 4, paddingVertical: 2 },
  chip: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: ZYNC.line,
    backgroundColor: UI.sunken,
    paddingHorizontal: 12,
  },
  chipPressed: { opacity: 0.8, transform: [{ scale: 0.97 }] },
  chipDot: { height: 10, width: 10, borderRadius: 5, borderWidth: 1 },
  chipLabel: { ...TYPE.satoshiBold, fontSize: 13, color: ZYNC.ink },
  chipValue: { ...TYPE.satoshiBold, fontSize: 12, color: ZYNC.ghost },
});
