import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useMemo, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { HeroMascot } from "@/components/routines/HeroMascot";
import { SplitGhostWord } from "@/components/routines/SplitGhostWord";
import { ProgressRing } from "@/components/ui/ProgressRing";
import { Text } from "@/components/ui/ScaledText";
import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import { TYPE } from "@/lib/fonts";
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

/** Preview-only free Hoy explorations. Never applied unless explicitly passed. */
export type HoyExploreVariant = "v1" | "v2" | "v3" | "v4";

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
   * Preview-only visual directions for free / no-split Hoy.
   * Omit (default) for the shipped neutral card. Pedro picks before any go live.
   */
  exploreVariant?: HoyExploreVariant;
};

const BLEND = {
  orange: "#FF5C00",
  amber: "#FFB020",
  yellow: "#FFD56A",
  ink: "#12131A",
  softInk: "rgba(18,19,26,0.78)",
  glass: "rgba(255,255,255,0.22)",
  glassBorder: "rgba(255,255,255,0.38)",
  coachBorder: "rgba(18,19,26,0.35)",
} as const;

/**
 * Hoy merged hero — Rutinas-card language: Entreno de hoy pill, large mascot,
 * weekday strip + week count, Habla + Empezar. Replaces WeekCard + TodayPickCard.
 *
 * Free / no-split (`theme.id === "brand"`): neutral obsidian card — no mascot,
 * no ghost word, no split wash. Brand orange only on Empezar.
 * Pass `exploreVariant` only from preview routes.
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
  const neutral = theme.id === "brand";
  // Explore directions only paint on the free no-split path.
  const explore = neutral && exploreVariant ? exploreVariant : null;
  const baseFit = hoyMergedMascotLayout(theme.id);
  const [cardW, setCardW] = useState(0);
  const [actionsTop, setActionsTop] = useState<number | null>(null);
  // Feet / props stay above Habla; CTAs paint above the mascot in z-order.
  const mascotFit = fitMascotAboveActions(baseFit, actionsTop, 12);
  // Split accent for themed heroes; muted chrome for free no-split.
  const accent = explore ? BLEND.ink : neutral ? ZYNC.ghost : theme.a;
  const checkOn = explore ? ZYNC.ink : neutral ? ZYNC.ink : chromeOn(theme);
  // V1–V3 reserve right-side mascot gutter even without a mascot.
  const titlePad = explore
    ? cardW > 0
      ? Math.round(cardW * 0.34)
      : 118
    : neutral
      ? 8
      : cardW > 0
        ? Math.round(cardW * 0.34)
        : Math.max(110, mascotFit.textInset - 48);
  const primaryLong = name.length >= 12;
  const weekLabel = `${week.done}/${week.target} ${t("progress.thisWeek")}`;
  const weekProgress = week.target > 0 ? week.done / week.target : 0;

  const strip = useMemo(() => {
    if (weekDays) return weekDays;
    const kind = theme.id === "brand" ? null : theme.id;
    // Prefer the live weekly target (routine.days.length) so Full Body 2-day
    // paints two dots, not the template's three.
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

  const cardColors = explore
    ? ([BLEND.orange, "#FF7A18", BLEND.amber, "#E8890A"] as const)
    : neutral
      ? ([ZYNC.surface, "#171821", ZYNC.obsidian, "#06070C"] as const)
      : ([theme.a, theme.b, theme.deep, "#06070C"] as const);

  const startBg = explore ? BLEND.ink : ZYNC.orange;
  const startFg = explore ? ZYNC.ink : ZYNC.ink;
  const nameSize = explore === "v3" ? (primaryLong ? 30 : 38) : explore ? (primaryLong ? 26 : 32) : undefined;

  return (
    <View
      style={[
        styles.wrap,
        explore
          ? styles.wrapBlend
          : { shadowColor: neutral ? "#000" : theme.a, shadowOpacity: neutral ? 0.35 : 0.3 },
      ]}
      testID="hoy-merged-hero"
      // Preview captures also key off explore-* on the outer HoyPreview.
      accessibilityHint={explore ? `explore-${explore}` : undefined}
    >
      <LinearGradient
        colors={[...cardColors]}
        locations={explore ? [0, 0.28, 0.62, 1] : [0, 0.36, 0.7, 1]}
        start={{ x: 0.12, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={[
          styles.card,
          neutral && !explore && styles.cardNeutral,
          explore && styles.cardBlend,
          explore === "v3" && styles.cardYellowBorder,
        ]}
        onLayout={(event) => setCardW(event.nativeEvent.layout.width)}
      >
        <LinearGradient
          colors={
            explore
              ? ["rgba(255,255,255,0.34)", "rgba(255,255,255,0.05)", "rgba(255,176,32,0)"]
              : neutral
                ? ["rgba(255,255,255,0.06)", "rgba(255,255,255,0)"]
                : ["rgba(255,255,255,0.14)", "rgba(255,255,255,0)"]
          }
          locations={explore ? [0, 0.35, 0.7] : [0, 0.42]}
          start={{ x: 0.9, y: 0 }}
          end={{ x: 0.25, y: 0.65 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        {explore === "v2" ? (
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

        {!neutral ? (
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
        ) : explore ? (
          // Keep right gutter clear for a future mascot — no asset, no ghost.
          <View style={styles.mascotReserve} pointerEvents="none" testID="hoy-explore-mascot-reserve" />
        ) : (
          <LinearGradient
            colors={["transparent", "rgba(6,7,12,0.55)"]}
            locations={[0.55, 1]}
            style={styles.deep}
            pointerEvents="none"
          />
        )}

        <View style={[styles.titles, { paddingRight: titlePad }]}>
          {explore ? (
            <View style={[styles.weekPill, styles.weekPillBlendTop]}>
              <Text style={[styles.weekPillText, styles.weekPillTextBlend]}>{weekLabel}</Text>
            </View>
          ) : (
            <View style={styles.pill}>
              <View
                style={[
                  styles.pillDot,
                  {
                    backgroundColor: neutral ? ZYNC.orange : accent,
                    shadowColor: neutral ? ZYNC.orange : accent,
                  },
                ]}
              />
              <Text style={styles.pillText}>{t("todayHero.todayWorkout")}</Text>
            </View>
          )}
          {!explore ? null : (
            <Text style={[styles.pillText, styles.pillTextBlend, { marginTop: 10 }]}>
              {t("todayHero.todayWorkout")}
            </Text>
          )}
          <Text
            style={[
              styles.name,
              primaryLong && styles.nameLong,
              explore && styles.nameBlend,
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
            <Text style={[styles.meta, explore && styles.metaBlend]} numberOfLines={2}>
              {subtitle}
            </Text>
          ) : null}
          {/* Default: week count under titles. Explore V1–V3 move it to the top. */}
          {!explore ? (
            <View style={styles.weekPill}>
              <Text style={styles.weekPillText}>{weekLabel}</Text>
            </View>
          ) : null}
        </View>

        {children}

        {explore === "v4" ? (
          <View style={styles.weekRingRow} testID="hoy-merged-week">
            <ProgressRing
              size={72}
              stroke={7}
              progress={weekProgress}
              from={weekProgress}
              glow
              colors={[BLEND.ink, BLEND.ink]}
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
                  accent={explore ? BLEND.ink : day.done && neutral ? ZYNC.orange : accent}
                  checkOn={checkOn}
                  planned={day.planned}
                  done={day.done}
                  isToday={day.isToday}
                  large={Boolean(explore)}
                  blend={Boolean(explore)}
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
            style={[styles.coach, explore && styles.coachBlend]}
          >
            <MaterialCommunityIcons
              name="message-text-outline"
              size={16}
              color={explore ? BLEND.ink : ZYNC.ink}
            />
            <Text style={[styles.coachText, explore && styles.coachTextBlend]}>{coachLabel}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: Boolean(primaryDisabled || loading) }}
            disabled={primaryDisabled || loading}
            onPress={onPrimary}
            style={({ pressed }) => [
              styles.start,
              { backgroundColor: startBg },
              (pressed || primaryDisabled) && { opacity: 0.85 },
            ]}
          >
            {loading ? (
              <ActivityIndicator color={startFg} />
            ) : (
              <>
                <MaterialCommunityIcons name={primaryIcon} size={18} color={startFg} />
                <Text style={[styles.startText, { color: startFg }]}>{primaryLabel}</Text>
              </>
            )}
          </Pressable>
        </View>
      </LinearGradient>
    </View>
  );
}

/** Slim kcal + active-minutes row under the merged hero. */
export function HoyStatsRow({
  kcal,
  activeLabel,
  explore = false,
}: {
  kcal: number;
  activeLabel: string;
  /** Bigger numbers for blend explore previews. */
  explore?: boolean;
}) {
  return (
    <View style={styles.statsRow} testID="hoy-merged-stats">
      <View style={styles.statChip}>
        <Text style={[styles.statValue, explore && styles.statValueExplore]}>
          {kcal.toLocaleString()}
        </Text>
        <Text style={styles.statLabel}>{t("todayHero.kcalWeek")}</Text>
      </View>
      <View style={styles.statChip}>
        <Text style={[styles.statValue, explore && styles.statValueExplore]}>{activeLabel}</Text>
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
  const size = large ? 24 : 20;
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
            blend && { borderColor: BLEND.ink },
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
          isToday && { color: blend ? BLEND.ink : ZYNC.ink },
          blend && !isToday && { color: BLEND.softInk },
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
    shadowOpacity: 0.3,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 12 },
  },
  wrapBlend: {
    shadowColor: BLEND.orange,
    shadowOpacity: 0.55,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 14 },
    elevation: 16,
  },
  card: {
    borderRadius: UI.radius.hero,
    overflow: "hidden",
    paddingTop: 16,
    paddingHorizontal: 16,
    paddingBottom: 14,
    minHeight: 300,
  },
  cardNeutral: {
    minHeight: 280,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  cardBlend: {
    minHeight: 300,
    borderWidth: 0,
  },
  cardYellowBorder: {
    borderWidth: 2.5,
    borderColor: BLEND.yellow,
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
    backgroundColor: "rgba(6,7,12,0.45)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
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
    color: BLEND.ink,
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
    color: BLEND.ink,
    letterSpacing: -0.7,
  },
  meta: {
    ...TYPE.satoshi,
    marginTop: 8,
    fontSize: 13,
    lineHeight: 18,
    color: "rgba(255,255,255,0.7)",
  },
  metaBlend: {
    color: BLEND.softInk,
  },
  weekPill: {
    alignSelf: "flex-start",
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(6,7,12,0.4)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  weekPillBlendTop: {
    marginTop: 0,
    backgroundColor: "rgba(18,19,26,0.18)",
    borderColor: "rgba(18,19,26,0.22)",
  },
  weekPillText: {
    ...TYPE.satoshiBold,
    fontSize: 11,
    color: "rgba(255,255,255,0.82)",
  },
  weekPillTextBlend: {
    color: BLEND.ink,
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
    color: BLEND.ink,
  },
  weekRingLabel: {
    ...TYPE.satoshiBold,
    marginTop: 1,
    fontSize: 7,
    letterSpacing: 0.6,
    textTransform: "uppercase",
    color: BLEND.softInk,
  },
  week: { flexDirection: "row", alignItems: "flex-end", gap: 7 },
  day: { alignItems: "center", width: 22 },
  dot: {
    width: 20,
    height: 20,
    borderRadius: 10,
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
  // Above the mascot (z3) so Habla / Empezar never sit under feet or props.
  actions: { marginTop: 14, gap: 10, zIndex: 8 },
  coach: {
    height: 46,
    borderRadius: 23,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.32)",
    backgroundColor: "rgba(255,255,255,0.08)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  coachBlend: {
    borderColor: BLEND.coachBorder,
    backgroundColor: "rgba(255,255,255,0.28)",
  },
  coachText: { ...TYPE.satoshiBold, fontSize: 14, color: ZYNC.ink },
  coachTextBlend: { color: BLEND.ink },
  start: {
    height: 54,
    borderRadius: 27,
    backgroundColor: ZYNC.orange,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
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
    borderColor: "rgba(255,255,255,0.1)",
    backgroundColor: "rgba(28,30,38,0.88)",
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  statValue: { ...TYPE.clash, fontSize: 22, letterSpacing: -0.4, color: ZYNC.ink },
  statValueExplore: { fontSize: 26, lineHeight: 28, letterSpacing: -0.6 },
  statLabel: { ...TYPE.satoshi, marginTop: 2, fontSize: 12, color: ZYNC.ghost },
});
