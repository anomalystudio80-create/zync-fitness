import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, Ellipse, RadialGradient, Stop } from "react-native-svg";

import { AnatomyAvatar } from "@/components/avatar/AnatomyAvatar";
import { MuscleSheet } from "@/components/avatar/MuscleSheet";
import type { AnatomyFacing } from "@/components/avatar/anatomySvg";
import { Text } from "@/components/ui/ScaledText";
import { useUserProfile } from "@/hooks/UserProfileProvider";
import {
  bodyHeightFor,
  bodyMapSummary,
  facingForSelection,
  muscleA11yLabel,
  muscleDetail,
  nextSelection,
  rankedChips,
  type BodyMapSummary,
} from "@/lib/bodyMap";
import { FATIGUE } from "@/lib/fatigue";
import { TYPE } from "@/lib/fonts";
import { haptics } from "@/lib/haptics";
import { heatLegendStops, heatSwatch } from "@/lib/heat";
import { type MuscleGroup } from "@/lib/muscles";
import { UI, ZYNC } from "@/lib/theme";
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
};

const FLIP_MS = 520;
const LEGEND_STOPS = heatLegendStops();
const LEGEND_COLORS = LEGEND_STOPS.map((stop) => stop.color) as unknown as readonly [string, string, ...string[]];
const LEGEND_LOCATIONS = LEGEND_STOPS.map((stop) => stop.offset) as unknown as readonly [number, number, ...number[]];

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
}: AvatarStageProps) {
  const { bio } = useUserProfile();
  const sex = bio?.biologicalSex ?? "male";
  const { height: windowHeight } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const [facing, setFacing] = useState<AnatomyFacing>("front");
  const [selection, setSelection] = useState<MuscleGroup[] | null>(null);
  // The back face mounts on the first turn, then stays for instant flips.
  const [backMounted, setBackMounted] = useState(false);
  if (facing === "back" && !backMounted) setBackMounted(true);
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
  const spotlightStyle = useAnimatedStyle(() => ({
    opacity: interpolate(Math.sin(Math.PI * flip.value), [0, 1], [1, 0.7]),
  }));

  const turnTo = (next: AnatomyFacing) => {
    if (next === facing) return;
    haptics.impact();
    setFacing(next);
  };

  const pick = (muscle: MuscleGroup) => {
    haptics.selection();
    const next = nextSelection(selection, muscle);
    setSelection(next);
    const nextFacing = facingForSelection(next, facing);
    if (nextFacing !== facing) setFacing(nextFacing);
  };

  const warm = summary.cooked + summary.recovering > 0;

  return (
    <View style={styles.card}>
      <LinearGradient
        colors={warm ? ["rgba(255,92,0,0.10)", "rgba(18,19,26,0)"] : ["rgba(169,190,230,0.08)", "rgba(18,19,26,0)"]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 0.6 }}
        style={StyleSheet.absoluteFill}
      />

      <View style={styles.header}>
        <Summary summary={summary} />
        <FacingToggle facing={facing} onChange={turnTo} />
      </View>

      <View
        onLayout={(event) => {
          stageTop.current = event.nativeEvent.layout.y;
        }}
        style={[styles.stage, { height: bodyHeight }]}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, spotlightStyle]}>
          <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
            <Defs>
              <RadialGradient id="zyncSpot" cx="50%" cy="42%" rx="50%" ry="50%">
                <Stop offset="0" stopColor={warm ? ZYNC.orange : "#A9BEE6"} stopOpacity={warm ? 0.16 : 0.1} />
                <Stop offset="0.6" stopColor={warm ? ZYNC.orange : "#A9BEE6"} stopOpacity={warm ? 0.05 : 0.03} />
                <Stop offset="1" stopColor={ZYNC.obsidian} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Ellipse cx={50} cy={44} rx={44} ry={50} fill="url(#zyncSpot)" />
          </Svg>
        </Animated.View>
        <Animated.View
          pointerEvents={facing === "front" ? "auto" : "none"}
          style={[StyleSheet.absoluteFill, frontStyle]}
        >
          <AnatomyAvatar
            states={states}
            facing="front"
            targeted={targetMuscles}
            selected={selection}
            sex={sex}
            active={facing === "front"}
            onSelectMuscle={tappable ? pick : undefined}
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
              sex={sex}
              active={facing === "back"}
              onSelectMuscle={tappable ? pick : undefined}
            />
          </Animated.View>
        ) : null}
      </View>

      <Legend showTarget={targetMuscles.length > 0} />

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
                  color={warm ? ZYNC.orange : "#A9BEE6"}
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
                      onPress={() => chip.muscles[0] && pick(chip.muscles[0])}
                      style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}
                    >
                      <View
                        style={[
                          styles.chipDot,
                          {
                            backgroundColor: heatSwatch(chip.fatigue),
                            borderColor: chip.fatigue > FATIGUE.FRESH_MAX ? "transparent" : "#A9BEE6",
                          },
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

function Summary({ summary }: { summary: BodyMapSummary }) {
  const rows: { key: string; count: number; color: string; label: string }[] = [
    { key: "cooked", count: summary.cooked, color: heatSwatch(90), label: t("avatar.summaryCooked", { count: summary.cooked }) },
    {
      key: "recovering",
      count: summary.recovering,
      color: heatSwatch(48),
      label: t("avatar.summaryRecovering", { count: summary.recovering }),
    },
    { key: "ready", count: summary.ready, color: "#A9BEE6", label: t("avatar.summaryReady", { count: summary.ready }) },
  ];
  return (
    <View accessible accessibilityLabel={rows.map((row) => row.label).join(", ")} style={styles.summary}>
      {rows.map((row) => (
        <View key={row.key} style={[styles.summaryRow, row.count === 0 && styles.summaryRowMuted]}>
          <View style={[styles.summaryDot, { backgroundColor: row.color }]} />
          <Text style={styles.summaryLabel}>{row.label}</Text>
        </View>
      ))}
    </View>
  );
}

function FacingToggle({ facing, onChange }: { facing: AnatomyFacing; onChange: (next: AnatomyFacing) => void }) {
  const reduceMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const thumb = useSharedValue(facing === "back" ? 1 : 0);
  useEffect(() => {
    const next = facing === "back" ? 1 : 0;
    thumb.value = reduceMotion ? next : withTiming(next, { duration: 260, easing: Easing.out(Easing.cubic) });
  }, [facing, reduceMotion, thumb]);
  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: thumb.value * (width / 2) }],
  }));

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t("avatar.flip")}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width - 6)}
      style={styles.toggle}
    >
      {width > 0 ? <Animated.View style={[styles.toggleThumb, { width: width / 2 }, thumbStyle]} /> : null}
      {(["front", "back"] as const).map((side) => {
        const on = side === facing;
        return (
          <Pressable
            key={side}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, checked: on }}
            onPress={() => onChange(side)}
            hitSlop={6}
            style={styles.toggleOption}
          >
            <Text style={[styles.toggleLabel, on && styles.toggleLabelOn]}>
              {side === "front" ? t("avatar.front") : t("avatar.back")}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Legend({ showTarget }: { showTarget: boolean }) {
  return (
    <View accessible accessibilityLabel={t("avatar.legendA11y")} style={styles.legend}>
      <LinearGradient
        colors={LEGEND_COLORS}
        locations={LEGEND_LOCATIONS}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={styles.legendBar}
      />
      <View style={styles.legendLabels}>
        <Text style={styles.legendLabel}>{t("avatar.legendCooked")}</Text>
        <Text style={styles.legendLabel}>{t("avatar.legendRecovering")}</Text>
        <Text style={styles.legendLabel}>{t("avatar.legendReady")}</Text>
      </View>
      {showTarget ? (
        <View style={styles.legendTarget}>
          <View style={styles.legendDash} />
          <Text style={styles.legendLabel}>{t("avatar.legendTarget")}</Text>
        </View>
      ) : null}
    </View>
  );
}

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
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 16,
  },
  summary: { flex: 1, gap: 3 },
  summaryRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  summaryRowMuted: { opacity: 0.45 },
  summaryDot: { height: 8, width: 8, borderRadius: 4 },
  summaryLabel: { ...TYPE.satoshiBold, fontSize: 12, letterSpacing: 0.2, color: UI.softInk },
  toggle: {
    flexDirection: "row",
    width: 168,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: ZYNC.line,
    backgroundColor: UI.sunken,
    padding: 3,
  },
  toggleThumb: {
    position: "absolute",
    top: 3,
    bottom: 3,
    left: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: UI.orangeLine,
    backgroundColor: "rgba(255,92,0,0.18)",
  },
  toggleOption: { flex: 1, minHeight: 32, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  toggleLabel: {
    ...TYPE.satoshiBold,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: "uppercase",
    color: ZYNC.ghost,
  },
  toggleLabelOn: { color: ZYNC.orange },
  stage: {
    width: "100%",
    marginTop: 6,
  },
  legend: { marginTop: 6, paddingHorizontal: 16 },
  legendBar: { height: 6, borderRadius: 3 },
  legendLabels: { marginTop: 6, flexDirection: "row", justifyContent: "space-between" },
  legendLabel: {
    ...TYPE.satoshiBold,
    fontSize: 10,
    letterSpacing: 0.8,
    textTransform: "uppercase",
    color: ZYNC.ghost,
  },
  legendTarget: { marginTop: 6, flexDirection: "row", alignItems: "center", gap: 6 },
  legendDash: {
    height: 10,
    width: 18,
    borderRadius: 3,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: ZYNC.steel,
    backgroundColor: "rgba(10,132,255,0.22)",
  },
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
