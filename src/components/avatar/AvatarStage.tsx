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
import Svg, { Circle, Defs, Ellipse, Line, RadialGradient, Stop } from "react-native-svg";

import { AnatomyAvatar } from "@/components/avatar/AnatomyAvatar";
import { MuscleSheet } from "@/components/avatar/MuscleSheet";
import type { AnatomyFacing } from "@/components/avatar/anatomySvg";
import { USE_KIT_BODY_MAP } from "@/components/avatar/kit/assets";
import { framedKitCalloutLayout, kitCalloutAnchor } from "@/components/avatar/kit/callout";
import {
  framedCalloutLayout,
  minimalCalloutAnchor,
} from "@/components/avatar/minimal/callout";
import { LEGEND_SWATCHES } from "@/components/avatar/minimal/stateColor";
import { Text } from "@/components/ui/ScaledText";
import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import { useUserProfile } from "@/hooks/UserProfileProvider";
import {
  bodyHeightFor,
  bodyMapSummary,
  CALLOUT,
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
import { BODY_GLASS, heatOutline, heatSwatch } from "@/lib/heat";
import { type MuscleGroup } from "@/lib/muscles";
import {
  insightsForGroup,
  type MuscleInsightsSnapshot,
} from "@/lib/muscleIntelligence/insights";
import { hexAlpha } from "@/lib/routines/splitVisual";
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
  /** Muscle Intelligence v2 weekly volume + recovery. */
  muscleInsights?: MuscleInsightsSnapshot | null;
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

export function AvatarStage({
  states,
  caption,
  height,
  targetMuscles = [],
  recentWorkouts = [],
  muscleInsights = null,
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
  const selectedInsights = useMemo(
    () => (selection ? insightsForGroup(muscleInsights, selection) : []),
    [muscleInsights, selection],
  );

  const callout = useMemo(() => {
    if (!selection) return null;
    if (USE_KIT_BODY_MAP) {
      const anchor = kitCalloutAnchor(model, facing, selection);
      if (!anchor) return null;
      return framedKitCalloutLayout({
        stageWidth,
        stageHeight: bodyHeight,
        model,
        facing,
        anchor,
      });
    }
    const anchor = minimalCalloutAnchor(model, facing, selection);
    if (!anchor) return null;
    return framedCalloutLayout({
      stageWidth,
      stageHeight: bodyHeight,
      model,
      facing,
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
  const theme = useSplitTheme();

  return (
    <View
      style={[
        styles.card,
        {
          borderColor: hexAlpha(theme.a, 0.38),
          shadowColor: theme.a,
          shadowOpacity: 0.22,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 0 },
        },
      ]}
    >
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
            insights={selectedInsights}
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
                  color={warm ? ZYNC.orange : LEGEND_SWATCHES.targeted}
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

/** Soft vignette so the pre-rendered figure sits on deep obsidian (split-tinted wash). */
const Backdrop = memo(function Backdrop({ width, height }: { width: number; height: number }) {
  const theme = useSplitTheme();
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width={width} height={height}>
        <Defs>
          <RadialGradient id="zyncMinimalVignette" cx="50%" cy="48%" rx="48%" ry="55%">
            <Stop offset="0" stopColor={theme.deep} stopOpacity={0.7} />
            <Stop offset="0.45" stopColor={theme.a} stopOpacity={0.18} />
            <Stop offset="0.75" stopColor={ZYNC.obsidian} stopOpacity={0.12} />
            <Stop offset="1" stopColor={ZYNC.obsidian} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse
          cx={width / 2}
          cy={height * 0.48}
          rx={width * 0.42}
          ry={height * 0.5}
          fill="url(#zyncMinimalVignette)"
        />
      </Svg>
    </View>
  );
});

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
          stroke={LEGEND_SWATCHES.targeted}
          strokeWidth={1}
          strokeOpacity={0.9}
        />
        <Circle cx={layout.dotX} cy={layout.dotY} r={5.5} fill={LEGEND_SWATCHES.targeted} fillOpacity={0.22} />
        <Circle cx={layout.dotX} cy={layout.dotY} r={2.4} fill={LEGEND_SWATCHES.targeted} />
        <Circle cx={layout.cardLeft} cy={cardY} r={1.6} fill={LEGEND_SWATCHES.targeted} />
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
    {
      key: "cooked",
      label: t("avatar.legendFatigued"),
      fill: LEGEND_SWATCHES.cooked,
      count: summary.cooked,
      a11y: t("avatar.summaryCooked", { count: summary.cooked }),
    },
    {
      key: "loaded",
      label: t("avatar.legendLoaded"),
      fill: LEGEND_SWATCHES.loaded,
      count: null as number | null,
      a11y: t("avatar.legendLoaded"),
    },
    {
      key: "recovering",
      label: t("avatar.legendRecovering"),
      fill: LEGEND_SWATCHES.recovering,
      count: summary.recovering,
      a11y: t("avatar.summaryRecovering", { count: summary.recovering }),
    },
    {
      key: "ready",
      label: t("avatar.legendReady"),
      fill: LEGEND_SWATCHES.ready,
      count: summary.ready,
      a11y: t("avatar.summaryReady", { count: summary.ready }),
    },
  ];
  return (
    <View
      accessible
      accessibilityLabel={`${t("avatar.legendA11y")} ${rows.map((row) => row.a11y).join(", ")}`}
      style={styles.legend}
    >
      <View style={styles.legendRow}>
        {rows.map((row) => (
          <View key={row.key} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: row.fill, borderColor: row.fill }]} />
            <Text style={styles.legendLabel}>{row.label}</Text>
            {row.count !== null ? <Text style={styles.legendCount}>{row.count}</Text> : null}
          </View>
        ))}
        {showTarget ? (
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, styles.legendPlan]} />
            <Text style={styles.legendLabel}>{t("avatar.legendTarget")}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const STEEL_FILL = "rgba(106,138,168,0.22)";
const STEEL_LINE = "rgba(106,138,168,0.75)";

const styles = StyleSheet.create({
  card: {
    overflow: "hidden",
    width: "100%",
    borderRadius: 28,
    borderWidth: 1.5,
    borderColor: "rgba(44,46,58,0.9)",
    backgroundColor: "#12131A",
    paddingTop: 18,
    paddingBottom: 20,
  },
  header: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 16,
  },
  toggle: {
    flex: 1,
    flexDirection: "row",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(106,138,168,0.18)",
    backgroundColor: "rgba(28,30,38,0.7)",
    padding: 4,
  },
  toggleThumb: {
    position: "absolute",
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: STEEL_LINE,
    backgroundColor: STEEL_FILL,
    shadowColor: LEGEND_SWATCHES.targeted,
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  toggleDivider: {
    position: "absolute",
    left: "50%",
    top: 12,
    bottom: 12,
    width: 1,
    backgroundColor: "rgba(106,138,168,0.14)",
  },
  toggleOption: { flex: 1, minHeight: 34, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  toggleLabel: { ...TYPE.satoshiBold, fontSize: 13, color: UI.softInk },
  toggleLabelOn: { color: ZYNC.ink },
  stage: {
    width: "100%",
    marginTop: 14,
  },
  callout: {
    position: "absolute",
    width: CALLOUT.width,
    height: CALLOUT.height,
    justifyContent: "center",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(106,138,168,0.55)",
    backgroundColor: "rgba(18,19,26,0.92)",
    paddingHorizontal: 10,
    shadowColor: LEGEND_SWATCHES.targeted,
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
  },
  calloutName: { ...TYPE.satoshiBold, fontSize: 12, lineHeight: 15, color: UI.softInk },
  calloutValue: { ...TYPE.clash, fontSize: 24, lineHeight: 28, letterSpacing: -0.4, color: ZYNC.ink },
  calloutUnit: { ...TYPE.satoshiBold, fontSize: 15, color: LEGEND_SWATCHES.targeted },
  calloutReady: { ...TYPE.satoshi, fontSize: 11, lineHeight: 14, color: UI.softInk },
  legend: { marginTop: 14, alignItems: "center", gap: 8, paddingHorizontal: 16 },
  legendRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 16, rowGap: 8 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendDot: { height: 10, width: 10, borderRadius: 5, borderWidth: 1 },
  legendPlan: { backgroundColor: LEGEND_SWATCHES.targeted, borderColor: BODY_GLASS.frost },
  legendLabel: { ...TYPE.satoshiBold, fontSize: 12, color: UI.softInk },
  legendCount: { ...TYPE.satoshiBold, fontSize: 12, color: ZYNC.ghost },
  footer: { marginTop: 16, paddingHorizontal: 16, gap: 8 },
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
