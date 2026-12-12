import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useMemo, useState, type ReactNode } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from "react-native";

import { HeroMascot } from "@/components/routines/HeroMascot";
import { SplitGhostWord } from "@/components/routines/SplitGhostWord";
import { ProgressRing } from "@/components/ui/ProgressRing";
import { Text } from "@/components/ui/ScaledText";
import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import { TYPE } from "@/lib/fonts";
import { FREE_HOY, MERGED } from "@/lib/mergedChrome";
import { buildActiveWeekDays, type ActiveWeekDay } from "@/lib/routines";
import { WEEK_DAY_LETTERS } from "@/lib/routines/splitVisual";
import {
  chromeOn,
  fitMascotAboveActions,
  hoyMergedMascotLayout,
} from "@/lib/splitTheme";
import { UI, ZYNC } from "@/lib/theme";
import type { WeekSummary } from "@/lib/weekProgress";
import { t } from "@/i18n";

/**
 * Dev-only alternate free Hoy directions (V1/V2/V4). Shipped free path is V3.
 * Ignored in production builds.
 */
export type HoyExploreVariant = "v1" | "v2" | "v4";

type Props = {
  name: string;
  /** e.g. "45 min · 6 ejerc. · PHUL" */
  subtitle: string;
  week: WeekSummary;
  /** Override strip; defaults from week.days + split weekDays. */
  weekDays?: readonly ActiveWeekDay[];
  coachLabel: string;
  onCoach: () => void;
  primaryLabel: string;
  primaryIcon?: keyof typeof MaterialCommunityIcons.glyphMap;
  onPrimary: () => void;
  primaryDisabled?: boolean;
  loading?: boolean;
  children?: ReactNode;
  /**
   * __DEV__ only. Compare discarded free Hoy directions against shipped V3.
   * Production always ignores this prop.
   */
  exploreVariant?: HoyExploreVariant;
};

/**
 * Hoy merged hero — Rutinas-card language: Entreno de hoy pill, large mascot,
 * weekday strip + week count, Habla + Empezar.
 *
 * Free / no-split (`theme.id === "brand"`): Pedro V3 — warm orange gradient,
 * yellow hairline, larger workout name, week pill on top, dark Empezar,
 * reserved mascot gutter. No mascot / ghost / split wash.
 * Split themes keep the themed mascot card unchanged.
 */
export function HoyMergedHero({
  name,
  subtitle,
  week,
  weekDays,
  coachLabel,
  onCoach,
  primaryLabel,
  primaryIcon = "play",
  onPrimary,
  primaryDisabled,
  loading,
  children,
  exploreVariant,
}: Props) {
  const theme = useSplitTheme();
  const free = theme.id === "brand";
  // Dev-only forks of the free card. Production free path is always V3.
  const explore =
    free && typeof __DEV__ !== "undefined" && __DEV__ && exploreVariant ? exploreVariant : null;
  const blend = free; // shipped free = V3 blend
  const baseFit = hoyMergedMascotLayout(theme.id);
  const [cardW, setCardW] = useState(0);
  const [actionsTop, setActionsTop] = useState<number | null>(null);
  const mascotFit = fitMascotAboveActions(baseFit, actionsTop, 12);

  const accent = blend ? FREE_HOY.ink : theme.a;
  const checkOn = blend ? ZYNC.ink : chromeOn(theme);
  const titlePad = blend
    ? cardW > 0
      ? Math.round(cardW * 0.34)
      : 118
    : cardW > 0
      ? Math.round(cardW * 0.34)
      : Math.max(110, mascotFit.textInset - 48);
  const primaryLong = name.length >= 12;
  const weekLabel = `${week.done}/${week.target} ${t("progress.thisWeek")}`;
  const weekProgress = week.target > 0 ? week.done / week.target : 0;

  const strip = useMemo(() => {
    if (weekDays) return weekDays;
    const kind = theme.id === "brand" ? null : theme.id;
    const trainingDays = week.target > 0 ? week.target : undefined;
    const mapped = buildActiveWeekDays(kind, {
      trainingDays,
      todayIndex: week.days.findIndex((day) => day.isToday),
      doneIndexes: week.days.flatMap((day, index) => (day.done ? [index] : [])),
    });
    if (week.days.length === 7) {
      return week.days.map((day, index) => ({
        planned: mapped[index]?.planned ?? false,
        done: day.done,
        isToday: day.isToday,
      }));
    }
    return mapped;
  }, [theme.id, week.days, week.target, weekDays]);

  const cardColors = blend
    ? FREE_HOY.cardColors
    : ([theme.a, theme.b, theme.deep, "#06070C"] as const);

  const nameSize = blend
    ? primaryLong
      ? FREE_HOY.nameSizeLong
      : FREE_HOY.nameSize
    : undefined;

  // Dev forks: V1 = blend without yellow border; V2 = + glass; V4 = ring instead of dots.
  const showYellowBorder = blend && explore !== "v1";
  const showGlass = blend && explore === "v2";
  const showWeekRing = blend && explore === "v4";

  return (
    <View
      style={styles.wrap}
      testID="hoy-merged-hero"
      accessibilityHint={explore ? `explore-${explore}` : free ? "free-v3" : undefined}
    >
      {/*
        Glow must sit on the same rounded surface as the card. A separate
        blurred fill paints a square AABB behind the radius on web; an opaque
        rounded shell + box-shadow follows the corner curve instead.
      */}
      <View
        style={[
          styles.cardShell,
          blend ? styles.cardShellBlend : styles.cardShellSplit,
          blend
            ? Platform.OS === "web"
              ? // Web only: pure CSS shadows. Also setting shadowColor makes RN
                // web append `rgb(orange) 0 0 0 0` — a hard square ring behind the radius.
                ({
                  backgroundColor: FREE_HOY.orange,
                  boxShadow:
                    "0 18px 44px rgba(255,92,0,0.4), 0 0 32px rgba(255,176,32,0.2)",
                } as object)
              : {
                  backgroundColor: FREE_HOY.orange,
                  shadowColor: FREE_HOY.glow.color,
                  shadowOpacity: FREE_HOY.glow.opacity,
                  shadowRadius: FREE_HOY.glow.radius,
                  shadowOffset: { width: 0, height: FREE_HOY.glow.offsetY },
                }
            : { shadowColor: theme.a },
        ]}
      >
      <LinearGradient
        colors={[...cardColors]}
        locations={blend ? [...FREE_HOY.cardLocations] : [0, 0.36, 0.7, 1]}
        start={{ x: 0.12, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={[
          styles.card,
          blend && styles.cardBlend,
          showYellowBorder && styles.cardYellowBorder,
        ]}
        onLayout={(event) => setCardW(event.nativeEvent.layout.width)}
      >
        <LinearGradient
          colors={
            blend
              ? [...FREE_HOY.highlight]
              : ["rgba(255,255,255,0.14)", "rgba(255,255,255,0)"]
          }
          locations={blend ? [0, 0.35, 0.7] : [0, 0.42]}
          start={{ x: 0.9, y: 0 }}
          end={{ x: 0.25, y: 0.65 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        {showGlass ? (
          <View style={styles.glassSheet} pointerEvents="none">
            <LinearGradient
              colors={[
                "rgba(255,255,255,0.55)",
                "rgba(255,255,255,0.28)",
                "rgba(255,255,255,0.12)",
                "rgba(255,255,255,0.18)",
              ]}
              locations={[0, 0.28, 0.62, 1]}
              style={StyleSheet.absoluteFill}
            />
          </View>
        ) : null}

        {!free ? (
          <>
            <LinearGradient
              colors={["rgba(6,7,12,0.55)", "rgba(6,7,12,0.18)", "rgba(6,7,12,0)", "rgba(6,7,12,0.82)"]}
              locations={[0, 0.28, 0.55, 1]}
              style={styles.scrim}
              pointerEvents="none"
            />
            <LinearGradient
              colors={["transparent", "rgba(6,7,12,0.35)", "rgba(6,7,12,0.9)"]}
              locations={[0, 0.45, 1]}
              style={styles.deep}
              pointerEvents="none"
            />
            <SplitGhostWord word={theme.ghost} width={cardW} opacity={0.2} style={styles.ghost} />
            <HeroMascot theme={theme} fit={mascotFit} />
          </>
        ) : (
          <View style={styles.mascotReserve} pointerEvents="none" testID="hoy-free-mascot-reserve" />
        )}

        <View style={[styles.titles, { paddingRight: titlePad }]}>
          {blend ? (
            <>
              <View style={[styles.weekPill, styles.weekPillBlendTop]}>
                <Text style={[styles.weekPillText, styles.weekPillTextBlend]}>{weekLabel}</Text>
              </View>
              <Text style={[styles.pillText, styles.pillTextBlend, { marginTop: 10 }]}>
                {t("todayHero.todayWorkout")}
              </Text>
            </>
          ) : (
            <View style={styles.pill}>
              <View style={[styles.pillDot, { backgroundColor: accent, shadowColor: accent }]} />
              <Text style={styles.pillText}>{t("todayHero.todayWorkout")}</Text>
            </View>
          )}
          <Text
            style={[
              styles.name,
              primaryLong && styles.nameLong,
              blend && styles.nameBlend,
              nameSize != null && { fontSize: nameSize, lineHeight: nameSize + 2 },
            ]}
            numberOfLines={2}
            adjustsFontSizeToFit
            minimumFontScale={0.62}
            ellipsizeMode="clip"
          >
            {name}
          </Text>
          {subtitle ? (
            <Text style={[styles.meta, blend && styles.metaBlend]} numberOfLines={2}>
              {subtitle}
            </Text>
          ) : null}
          {!blend ? (
            <View style={styles.weekPill}>
              <Text style={styles.weekPillText}>{weekLabel}</Text>
            </View>
          ) : null}
        </View>

        {children}

        {showWeekRing ? (
          <View style={styles.weekRingRow} testID="hoy-merged-week">
            <ProgressRing
              size={72}
              stroke={7}
              progress={weekProgress}
              from={weekProgress}
              glow
              colors={[FREE_HOY.ink, FREE_HOY.ink]}
              trackColor="rgba(18,19,26,0.18)"
              glowColor="rgba(18,19,26,0.25)"
            >
              <View style={styles.weekRingCenter}>
                <Text style={styles.weekRingValue}>
                  {week.done}/{week.target}
                </Text>
                <Text style={styles.weekRingLabel}>{t("todayHero.weeklyGoal")}</Text>
              </View>
            </ProgressRing>
          </View>
        ) : (
          <View style={styles.weekRow} testID="hoy-merged-week">
            <View style={styles.week}>
              {strip.map((day, index) => (
                <WeekDot
                  key={WEEK_DAY_LETTERS[index]}
                  label={t(`todayHero.dow.${index}`)}
                  accent={blend ? FREE_HOY.ink : accent}
                  checkOn={checkOn}
                  planned={day.planned}
                  done={day.done}
                  isToday={day.isToday}
                  large={blend}
                  blend={blend}
                />
              ))}
            </View>
          </View>
        )}

        <View
          style={styles.actions}
          onLayout={(event) => setActionsTop(event.nativeEvent.layout.y)}
          testID="hoy-merged-actions"
        >
          <Pressable
            accessibilityRole="button"
            onPress={onCoach}
            style={[styles.coach, blend && styles.coachBlend]}
          >
            <MaterialCommunityIcons
              name="message-text-outline"
              size={16}
              color={blend ? FREE_HOY.ink : ZYNC.ink}
            />
            <Text style={[styles.coachText, blend && styles.coachTextBlend]}>{coachLabel}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: Boolean(primaryDisabled || loading) }}
            disabled={primaryDisabled || loading}
            onPress={onPrimary}
            style={({ pressed }) => [
              styles.start,
              blend && styles.startBlend,
              (pressed || primaryDisabled) && { opacity: 0.85 },
            ]}
          >
            {loading ? (
              <ActivityIndicator color={ZYNC.ink} />
            ) : (
              <>
                <MaterialCommunityIcons name={primaryIcon} size={18} color={ZYNC.ink} />
                <Text style={styles.startText}>{primaryLabel}</Text>
              </>
            )}
          </Pressable>
        </View>
      </LinearGradient>
      </View>
    </View>
  );
}

/** Slim kcal + active-minutes row under the merged hero. */
export function HoyStatsRow({
  kcal,
  activeLabel,
  emphasize = false,
}: {
  kcal: number;
  activeLabel: string;
  /** Larger Clash figures (free V3 Hoy). */
  emphasize?: boolean;
}) {
  return (
    <View style={styles.statsRow} testID="hoy-merged-stats">
      <View style={[styles.statChip, { borderColor: MERGED.border, backgroundColor: MERGED.panel }]}>
        <Text style={[styles.statValue, emphasize && styles.statValueEmphasize]}>
          {kcal.toLocaleString()}
        </Text>
        <Text style={styles.statLabel}>{t("todayHero.kcalWeek")}</Text>
      </View>
      <View style={[styles.statChip, { borderColor: MERGED.border, backgroundColor: MERGED.panel }]}>
        <Text style={[styles.statValue, emphasize && styles.statValueEmphasize]}>{activeLabel}</Text>
        <Text style={styles.statLabel}>{t("todayHero.active")}</Text>
      </View>
    </View>
  );
}

function WeekDot({
  label,
  accent,
  checkOn,
  planned,
  done,
  isToday,
  large = false,
  blend = false,
}: {
  label: string;
  accent: string;
  checkOn: string;
  planned: boolean;
  done: boolean;
  isToday: boolean;
  large?: boolean;
  blend?: boolean;
}) {
  const size = large ? MERGED.dotLarge : MERGED.dot;
  const inner = (
    <View
      style={[
        styles.dot,
        { width: size, height: size, borderRadius: size / 2 },
        done && {
          backgroundColor: accent,
          borderColor: accent,
          shadowColor: accent,
          shadowOpacity: blend ? 0.35 : 0.55,
          shadowRadius: large ? 8 : 7,
          shadowOffset: { width: 0, height: 0 },
        },
        !done &&
          planned && {
            backgroundColor: "transparent",
            borderColor: accent,
            borderStyle: "dashed",
            borderWidth: 1.5,
          },
        !done &&
          !planned && {
            backgroundColor: blend ? "rgba(18,19,26,0.14)" : "rgba(255,255,255,0.1)",
            borderColor: "transparent",
          },
      ]}
    >
      {done ? (
        <MaterialCommunityIcons name="check" size={large ? 14 : 12} color={checkOn} />
      ) : null}
    </View>
  );
  return (
    <View
      style={[styles.day, large && { width: 26 }]}
      accessible
      accessibilityLabel={`${label}${done ? `, ${t("todayHero.dayDone")}` : ""}`}
    >
      {isToday && !done ? (
        <View
          style={[
            styles.dotTodayRing,
            large && { width: 28, height: 28, borderRadius: 14 },
            blend && { borderColor: FREE_HOY.ink },
          ]}
        >
          {inner}
        </View>
      ) : (
        inner
      )}
      <Text
        style={[
          styles.dow,
          isToday && { color: blend ? FREE_HOY.ink : ZYNC.ink },
          blend && !isToday && { color: FREE_HOY.softInk },
        ]}
        maxFontSizeMultiplier={1.1}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 8,
    overflow: "visible",
  },
  cardShell: {
    borderRadius: UI.radius.hero,
  },
  cardShellSplit: {
    backgroundColor: "transparent",
    shadowOpacity: 0.3,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 12 },
  },
  cardShellBlend: {
    borderRadius: UI.radius.hero,
    // Filled so web box-shadow follows the radius (transparent shells go square).
    overflow: "visible",
  },
  card: {
    borderRadius: UI.radius.hero,
    overflow: "hidden",
    paddingTop: 16,
    paddingHorizontal: 16,
    paddingBottom: 14,
    minHeight: 300,
  },
  cardBlend: {
    minHeight: 300,
    borderWidth: 0,
  },
  cardYellowBorder: {
    borderWidth: FREE_HOY.borderWidth,
    borderColor: FREE_HOY.yellow,
  },
  glassSheet: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(255,255,255,0.18)",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.48)",
    borderRadius: UI.radius.hero,
  },
  mascotReserve: {
    position: "absolute",
    top: 18,
    right: 8,
    width: "36%",
    height: "48%",
  },
  scrim: { ...StyleSheet.absoluteFill },
  deep: { position: "absolute", left: 0, right: 0, bottom: 0, height: "58%" },
  ghost: { top: "5%", left: "16%" },
  titles: { flex: 1, minWidth: 0, zIndex: 5 },
  pill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: MERGED.pill,
    borderWidth: 1,
    borderColor: MERGED.pillBorder,
  },
  pillDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    shadowOpacity: 0.8,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 0 },
  },
  pillText: { ...TYPE.satoshiBold, fontSize: 12, color: ZYNC.ink },
  pillTextBlend: {
    color: FREE_HOY.ink,
    letterSpacing: 0.6,
    textTransform: "uppercase",
    fontSize: 11,
  },
  name: {
    ...TYPE.clash,
    marginTop: 12,
    fontSize: 30,
    lineHeight: 32,
    letterSpacing: -0.9,
    color: ZYNC.ink,
  },
  nameLong: { fontSize: 24, lineHeight: 26, letterSpacing: -0.6 },
  nameBlend: {
    marginTop: 8,
    color: FREE_HOY.ink,
    letterSpacing: -0.7,
  },
  meta: {
    ...TYPE.satoshi,
    marginTop: 8,
    fontSize: 13,
    lineHeight: 18,
    color: MERGED.meta,
  },
  metaBlend: {
    color: FREE_HOY.softInk,
  },
  weekPill: {
    alignSelf: "flex-start",
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(6,7,12,0.4)",
    borderWidth: 1,
    borderColor: MERGED.pillBorder,
  },
  weekPillBlendTop: {
    marginTop: 0,
    backgroundColor: FREE_HOY.weekPill,
    borderColor: FREE_HOY.weekPillBorder,
  },
  weekPillText: {
    ...TYPE.satoshiBold,
    fontSize: 11,
    color: "rgba(255,255,255,0.82)",
  },
  weekPillTextBlend: {
    color: FREE_HOY.ink,
  },
  weekRow: {
    marginTop: 16,
    zIndex: 8,
  },
  weekRingRow: {
    marginTop: 14,
    zIndex: 8,
    alignItems: "flex-start",
  },
  weekRingCenter: { alignItems: "center", justifyContent: "center" },
  weekRingValue: {
    ...TYPE.clash,
    fontSize: 16,
    lineHeight: 18,
    letterSpacing: -0.4,
    color: FREE_HOY.ink,
  },
  weekRingLabel: {
    ...TYPE.satoshiBold,
    marginTop: 1,
    fontSize: 7,
    letterSpacing: 0.6,
    textTransform: "uppercase",
    color: FREE_HOY.softInk,
  },
  week: { flexDirection: "row", alignItems: "flex-end", gap: 7 },
  day: { alignItems: "center", width: 22 },
  dot: {
    width: MERGED.dot,
    height: MERGED.dot,
    borderRadius: MERGED.dot / 2,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "transparent",
  },
  dotTodayRing: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  dow: {
    ...TYPE.satoshiBold,
    marginTop: 4,
    fontSize: 10,
    color: "rgba(255,255,255,0.72)",
  },
  actions: { marginTop: 14, gap: 10, zIndex: 8 },
  coach: {
    height: 46,
    borderRadius: 23,
    borderWidth: 1.5,
    borderColor: MERGED.glassBorder,
    backgroundColor: MERGED.glassFill,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  coachBlend: {
    borderColor: FREE_HOY.coachBorder,
    backgroundColor: FREE_HOY.coachFill,
  },
  coachText: { ...TYPE.satoshiBold, fontSize: 14, color: ZYNC.ink },
  coachTextBlend: { color: FREE_HOY.ink },
  start: {
    height: 54,
    borderRadius: 27,
    backgroundColor: ZYNC.orange,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  startBlend: {
    backgroundColor: FREE_HOY.ink,
  },
  startText: { ...TYPE.satoshiBold, fontSize: 15, color: ZYNC.ink },
  statsRow: {
    marginTop: 12,
    flexDirection: "row",
    gap: 10,
  },
  statChip: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  statValue: { ...TYPE.clash, fontSize: 22, letterSpacing: -0.4, color: ZYNC.ink },
  statValueEmphasize: { fontSize: 26, lineHeight: 28, letterSpacing: -0.6 },
  statLabel: { ...TYPE.satoshi, marginTop: 2, fontSize: 12, color: ZYNC.ghost },
});
