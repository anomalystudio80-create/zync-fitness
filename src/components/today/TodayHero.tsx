import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { HeroMascot } from "@/components/routines/HeroMascot";
import { SplitGhostWord } from "@/components/routines/SplitGhostWord";
import { Text } from "@/components/ui/ScaledText";
import { ProgressRing } from "@/components/ui/ProgressRing";
import { ThemePanel } from "@/components/ui/ThemePanel";
import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import { TYPE } from "@/lib/fonts";
import { MERGED } from "@/lib/mergedChrome";
import { readinessAccent, type ReadinessKind } from "@/lib/readiness";
import { hexAlpha } from "@/lib/routines/splitVisual";
import {
  chromeFill,
  chromeLabel,
  chromeOn,
  chromeRing,
  fitMascotAboveActions,
  hoyMascotLayout,
} from "@/lib/splitTheme";
import { UI, ZYNC } from "@/lib/theme";
import { ringProgress, splitMinutes, type WeekSummary } from "@/lib/weekProgress";
import { t } from "@/i18n";

/* Timings from streak-celebration.mp4 (seconds → ms). */
const T = { ring: 220, dot: 550, flame: 700, pop: 850, banner: 950 } as const;

/** Greeting + title on the left, streak pill on the right. */
export function TodayHeader({
  greeting,
  title,
  streak,
  checkedIn,
  celebrate,
  celebrated,
  onStreakPress,
}: {
  greeting: string;
  title: string;
  streak: number;
  checkedIn: boolean;
  /** Play the +1 pop now. */
  celebrate: boolean;
  /** Today's session is done (glowing pill, calm). */
  celebrated: boolean;
  onStreakPress: () => void;
}) {
  return (
    <View style={styles.head}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.hello}>{greeting}</Text>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
      </View>
      <StreakPill
        count={streak}
        active={checkedIn}
        glow={celebrated}
        celebrate={celebrate}
        onPress={onStreakPress}
      />
    </View>
  );
}

function StreakPill({
  count,
  active,
  glow,
  celebrate,
  onPress,
}: {
  count: number;
  active: boolean;
  glow: boolean;
  celebrate: boolean;
  onPress: () => void;
}) {
  const theme = useSplitTheme();
  const reduceMotion = useReducedMotion();
  const flame = useSharedValue(celebrate && !reduceMotion ? 0.72 : 1);
  const pop = useSharedValue(celebrate && !reduceMotion ? 0 : 1);
  const shownCount = useSharedValue(celebrate && !reduceMotion ? 0 : 1);

  useEffect(() => {
    if (!celebrate || reduceMotion) {
      flame.value = 1;
      pop.value = 1;
      shownCount.value = 1;
      return;
    }
    flame.value = 0.72;
    pop.value = 0;
    shownCount.value = 0;
    flame.value = withSequence(
      withDelay(T.flame, withTiming(1, { duration: 500, easing: Easing.out(Easing.cubic) })),
      withRepeat(
        withSequence(withTiming(1.04, { duration: 600 }), withTiming(1, { duration: 600 })),
        3,
      ),
    );
    pop.value = withDelay(T.pop, withSpring(1, { damping: 7, stiffness: 160 }));
    shownCount.value = withDelay(T.pop + 120, withTiming(1, { duration: 1 }));
  }, [celebrate, flame, pop, reduceMotion, shownCount]);

  const flameStyle = useAnimatedStyle(() => ({ transform: [{ scale: flame.value }] }));
  const popStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, pop.value * 2),
    transform: [{ rotate: "8deg" }, { scale: 0.4 + 0.6 * pop.value }],
  }));
  const oldStyle = useAnimatedStyle(() => ({ opacity: 1 - shownCount.value }));
  const newStyle = useAnimatedStyle(() => ({ opacity: shownCount.value }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("streak.a11yOpen", { count, hint: active ? t("streak.badgeIn") : t("streak.badgeDue") })}
      onPress={onPress}
      style={[styles.streak, glow && [styles.streakGlow, { shadowColor: theme.a }]]}
    >
      <Animated.View style={[styles.flameWrap, flameStyle]}>
        {glow ? <View style={[styles.flameAura, { backgroundColor: `${theme.a}33` }]} /> : null}
        <MaterialCommunityIcons name="fire" size={glow ? 24 : 18} color={active || glow ? theme.hi : ZYNC.ghost} />
      </Animated.View>
      <View>
        {celebrate ? (
          <Animated.Text style={[styles.streakN, glow && styles.streakNBig, styles.overlay, oldStyle]} maxFontSizeMultiplier={1.2}>
            {Math.max(0, count - 1)}
          </Animated.Text>
        ) : null}
        <Animated.Text style={[styles.streakN, glow && styles.streakNBig, newStyle]} maxFontSizeMultiplier={1.2}>
          {count}
        </Animated.Text>
      </View>
      {glow ? (
        <Animated.View style={[styles.plusBadge, popStyle]}>
          <Text style={styles.plusText} maxFontSizeMultiplier={1.1}>
            +1
          </Text>
        </Animated.View>
      ) : null}
    </Pressable>
  );
}

/** "¡Racha de N días! 🔥 Vuelve mañana para N+1" */
export function StreakBanner({ count, celebrate }: { count: number; celebrate: boolean }) {
  const theme = useSplitTheme();
  const reduceMotion = useReducedMotion();
  const p = useSharedValue(celebrate && !reduceMotion ? 0 : 1);
  useEffect(() => {
    if (!celebrate || reduceMotion) {
      p.value = 1;
      return;
    }
    p.value = 0;
    p.value = withDelay(T.banner, withTiming(1, { duration: 500, easing: Easing.out(Easing.cubic) }));
  }, [celebrate, p, reduceMotion]);
  const style = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateY: (1 - p.value) * 10 }] }));

  return (
    <Animated.View style={[styles.banner, style]} accessibilityRole="text">
      <Text style={styles.bannerStrong}>{t("todayHero.streakDays", { count })}</Text>
      <MaterialCommunityIcons name="fire" size={16} color={theme.hi} />
      <Text style={styles.bannerSub}>{t("todayHero.comeBack", { next: count + 1 })}</Text>
    </Animated.View>
  );
}

/** Weekly goal ring + kcal + active time + Mon–Sun circles. */
export function WeekCard({
  summary,
  celebrate,
  style,
}: {
  summary: WeekSummary;
  celebrate: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useSplitTheme();
  const reduceMotion = useReducedMotion();
  const animate = celebrate && !reduceMotion;
  const doneToday = summary.completedToday;
  const { hours, minutes } = splitMinutes(summary.activeMinutes);
  const shownDone = summary.done;
  const ringPop = useSharedValue(animate ? 0 : 1);
  useEffect(() => {
    if (!animate) {
      ringPop.value = 1;
      return;
    }
    ringPop.value = 0;
    ringPop.value = withDelay(T.pop, withSpring(1, { damping: 7, stiffness: 160 }));
  }, [animate, ringPop]);
  const ringPopStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, ringPop.value * 2),
    transform: [{ scale: 0.4 + 0.6 * ringPop.value }],
  }));

  const ring = chromeRing(theme);
  const fill = chromeFill(theme);
  return (
    <ThemePanel
      testID="week-card"
      style={[{ marginTop: 18 }, style]}
      contentStyle={styles.weekInner}
    >
      <View style={styles.weekTop}>
        <View>
          <ProgressRing
            size={104}
            stroke={11}
            progress={ringProgress(summary.done, summary.target)}
            from={celebrate ? ringProgress(summary.doneBeforeToday, summary.target) : undefined}
            delayMs={celebrate ? T.ring : 0}
            durationMs={celebrate ? 1130 : 600}
            colors={ring}
            glowColor={fill}
          >
            <Text style={styles.frac} maxFontSizeMultiplier={1.15}>
              {shownDone}
              <Text style={styles.fracOf}>/{summary.target}</Text>
            </Text>
            <Text style={styles.ringCap} maxFontSizeMultiplier={1.1}>
              {t("todayHero.weeklyGoal")}
            </Text>
          </ProgressRing>
          {doneToday && summary.done > summary.doneBeforeToday ? (
            <Animated.View style={[styles.ringPlus, { backgroundColor: fill }, ringPopStyle]}>
              <Text style={[styles.plusText, { color: chromeOn(theme) }]} maxFontSizeMultiplier={1.1}>
                +1
              </Text>
            </Animated.View>
          ) : null}
        </View>
        <View style={styles.stats}>
          <View>
            <Text style={styles.statVal} maxFontSizeMultiplier={1.2}>
              {summary.kcal.toLocaleString()}
            </Text>
            <Text style={styles.statLbl}>{t("todayHero.kcalWeek")}</Text>
          </View>
          <View>
            <Text style={styles.statVal} maxFontSizeMultiplier={1.2}>
              {hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`}
            </Text>
            <Text style={styles.statLbl}>{t("todayHero.active")}</Text>
          </View>
        </View>
      </View>
      <View style={styles.days}>
        {summary.days.map((day, index) => (
          <DayDot
            key={day.date}
            label={t(`todayHero.dow.${index}`)}
            done={day.done}
            isToday={day.isToday}
            animate={animate && day.isToday && day.done}
          />
        ))}
      </View>
    </ThemePanel>
  );
}

function DayDot({ label, done, isToday, animate }: { label: string; done: boolean; isToday: boolean; animate: boolean }) {
  const theme = useSplitTheme();
  const muted = chromeFill(theme);
  const on = chromeOn(theme);
  const labelTint = chromeLabel(theme);
  const p = useSharedValue(animate ? 0 : 1);
  useEffect(() => {
    if (!animate) {
      p.value = 1;
      return;
    }
    p.value = 0;
    p.value = withDelay(T.dot, withSpring(1, { damping: 8, stiffness: 150 }));
  }, [animate, p]);
  const fill = useAnimatedStyle(() => ({ opacity: Math.min(1, p.value) }));
  const check = useAnimatedStyle(() => ({ opacity: Math.min(1, p.value), transform: [{ scale: 0.35 + 0.65 * p.value }] }));

  return (
    <View style={styles.day} accessible accessibilityLabel={`${label}${done ? `, ${t("todayHero.dayDone")}` : ""}`}>
      <View
        style={[
          styles.dot,
          isToday && !done && styles.dotTodayRing,
          isToday && !done && { borderColor: "#FFFFFF" },
          done && { borderColor: muted, backgroundColor: muted, shadowColor: muted },
          done && isToday && styles.dotTodayDone,
          !done && !isToday && { borderColor: hexAlpha(muted, 0.55), borderStyle: "dashed" as const },
        ]}
      >
        {done ? (
          <>
            {animate ? (
              <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: muted }, fill]} />
            ) : null}
            <Animated.View style={check}>
              <MaterialCommunityIcons name="check" size={12} color={on} />
            </Animated.View>
          </>
        ) : null}
      </View>
      <Text style={[styles.dow, isToday && { color: labelTint }]} maxFontSizeMultiplier={1.1}>
        {label}
      </Text>
    </View>
  );
}

type PickProps = {
  name: string;
  /** Fallback line when `chips` is empty. */
  meta?: string;
  /** Glass chips under the title (e.g. "55 min", "6 ejerc."). */
  chips?: string[];
  coachLabel: string;
  onCoach: () => void;
  primaryLabel: string;
  primaryIcon?: keyof typeof MaterialCommunityIcons.glyphMap;
  onPrimary: () => void;
  primaryDisabled?: boolean;
  loading?: boolean;
  children?: ReactNode;
};

/** Split-themed "Entreno de hoy" card: dark left scrim, white copy, mascot breakout. */
export function TodayPickCard({
  name,
  meta,
  chips,
  coachLabel,
  onCoach,
  primaryLabel,
  primaryIcon = "play",
  onPrimary,
  primaryDisabled,
  loading,
  children,
}: PickProps) {
  const theme = useSplitTheme();
  const baseFit = hoyMascotLayout(theme.id);
  const [cardW, setCardW] = useState(0);
  const [actionsTop, setActionsTop] = useState<number | null>(null);
  const mascotFit = fitMascotAboveActions(baseFit, actionsTop);
  return (
    <View style={[styles.pickWrap, { shadowColor: theme.a }]} testID="today-pick-card">
      <LinearGradient
        colors={[theme.a, theme.b, theme.deep]}
        locations={[0, 0.48, 1]}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={styles.pick}
        onLayout={(event) => setCardW(event.nativeEvent.layout.width)}
      >
        <LinearGradient
          colors={["rgba(255,255,255,0.18)", "rgba(255,255,255,0)"]}
          locations={[0, 0.4]}
          start={{ x: 0.85, y: 0 }}
          end={{ x: 0.2, y: 0.7 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        {/* Deep-panel fade: left + bottom scrim so white text stays readable on lime/orange. */}
        <LinearGradient
          colors={["rgba(6,7,12,0.96)", "rgba(6,7,12,0.78)", "rgba(6,7,12,0.28)", "rgba(6,7,12,0)"]}
          locations={[0, 0.35, 0.7, 1]}
          start={{ x: 0, y: 0.55 }}
          end={{ x: 1, y: 0.3 }}
          style={styles.pickScrim}
          pointerEvents="none"
        />
        <LinearGradient
          colors={["transparent", "rgba(6,7,12,0.28)", "rgba(6,7,12,0.62)", "rgba(6,7,12,0.9)"]}
          locations={[0, 0.35, 0.68, 1]}
          style={styles.pickDeep}
          pointerEvents="none"
        />
        {/* Ghost behind mascot, under title (z1 < titles z5). Clipped by pick overflow. */}
        <SplitGhostWord word={theme.ghost} width={cardW} opacity={0.18} style={styles.pickGhost} />
        {/* Mid-right in the title band; height capped above the first CTA via onLayout. */}
        <HeroMascot theme={theme} fit={mascotFit} />
        <View style={[styles.pickTitles, { paddingRight: mascotFit.textInset }]}>
          <Text style={styles.pickKicker}>{t("todayHero.todayWorkout")}</Text>
          <Text style={styles.pickName} numberOfLines={3}>
            {name}
          </Text>
          {chips && chips.length > 0 ? (
            <View style={styles.pickChips}>
              {chips.map((label) => (
                <View key={label} style={styles.pickChip}>
                  <Text style={styles.pickChipText}>{label}</Text>
                </View>
              ))}
            </View>
          ) : meta ? (
            <Text style={styles.pickMeta}>{meta}</Text>
          ) : null}
        </View>
        {children}
        <View style={{ height: 22 }} />
        <View
          style={styles.pickActions}
          onLayout={(event) => setActionsTop(event.nativeEvent.layout.y)}
          testID="today-pick-actions"
        >
          <Pressable accessibilityRole="button" onPress={onCoach} style={styles.pickCoach}>
            <MaterialCommunityIcons name="message-text-outline" size={16} color={ZYNC.ink} />
            <Text style={styles.pickCoachText}>{coachLabel}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: Boolean(primaryDisabled || loading) }}
            disabled={primaryDisabled || loading}
            onPress={onPrimary}
            style={({ pressed }) => [styles.pickCta, (pressed || primaryDisabled) && { opacity: 0.85 }]}
          >
            {loading ? (
              <ActivityIndicator color={ZYNC.ink} />
            ) : (
              <>
                <MaterialCommunityIcons name={primaryIcon} size={18} color={ZYNC.ink} />
                <Text style={styles.pickCtaText}>{primaryLabel}</Text>
              </>
            )}
          </Pressable>
        </View>
      </LinearGradient>
    </View>
  );
}

/** Readiness row under the Hoy hero — score + headline, opens the sheet. */
export function TodayReadinessRow({
  score,
  kind = "clear",
  headline,
  onPress,
}: {
  score: number | null;
  kind?: ReadinessKind;
  headline: string;
  onPress: () => void;
}) {
  const tint = readinessAccent(kind);
  const label = score === null ? "—" : `${score}`;
  return (
    <Pressable
      testID="today-readiness-row"
      accessibilityRole="button"
      accessibilityLabel={t("today.openReadiness", { label, hint: t("today.ready") })}
      onPress={onPress}
      style={styles.readinessRow}
    >
      <View style={[styles.readinessScore, { borderColor: hexAlpha(tint, 0.45), backgroundColor: hexAlpha(tint, 0.12) }]}>
        <Text style={styles.readinessScoreText} maxFontSizeMultiplier={1.1}>
          {label}
        </Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.readinessKicker}>{t("readiness.label")}</Text>
        <Text style={styles.readinessHeadline} numberOfLines={2}>
          {headline}
        </Text>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={20} color={ZYNC.ghost} />
    </Pressable>
  );
}

/** Dark "Completado hoy" card after today's session. */
export function TodayDoneCard({
  name,
  meta,
  streak,
  onCoach,
  note,
  readiness,
}: {
  name: string;
  meta: string;
  streak: number;
  onCoach: () => void;
  note?: string | null;
  readiness?: ReactNode;
}) {
  const theme = useSplitTheme();
  return (
    <View style={[styles.doneShadow, { shadowColor: theme.a }]} testID="today-done-card">
      <LinearGradient
        colors={[theme.deep, ZYNC.surface, UI.sunken]}
        locations={[0, 0.6, 1]}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={[styles.pick, styles.doneCard]}
      >
        <LinearGradient
          colors={[`${theme.a}59`, `${theme.a}00`]}
          start={{ x: 1, y: 0 }}
          end={{ x: 0.45, y: 0.55 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        <Image source={theme.mascot} style={styles.doneMascot} resizeMode="contain" />
        <View style={styles.pickHeader}>
          <View style={styles.doneTitles}>
            <Text style={[styles.pickKicker, { color: theme.hi }]}>{t("todayHero.doneKicker")}</Text>
            <Text style={[styles.pickName, { color: ZYNC.ink }]} numberOfLines={3}>
              {name}
            </Text>
          </View>
          {readiness ? <View style={styles.pickReadiness}>{readiness}</View> : null}
        </View>
        <Text style={[styles.pickMeta, { color: ZYNC.ghost }]}>{meta}</Text>
        {note ? <Text style={[styles.doneNote, { color: theme.hi }]}>{note}</Text> : null}
        <View style={{ height: 22 }} />
        <Pressable accessibilityRole="button" onPress={onCoach} style={styles.pickCoach}>
          <MaterialCommunityIcons name="message-text-outline" size={17} color={ZYNC.ink} />
          <Text style={[styles.pickCoachText, { color: ZYNC.ink }]}>{t("todayHero.coachAboutWorkout")}</Text>
        </Pressable>
        <View
          style={[styles.doneRow, { borderColor: hexAlpha(theme.a, 0.35), backgroundColor: hexAlpha(theme.a, 0.14) }]}
          accessibilityRole="text"
        >
          <View style={[styles.checkLg, { backgroundColor: theme.a, shadowColor: theme.a }]}>
            <MaterialCommunityIcons name="check" size={18} color={chromeOn(theme)} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.doneTxt}>{t("todayHero.logged")}</Text>
            <Text style={styles.doneSub}>{t("todayHero.streakExtended", { count: streak })}</Text>
          </View>
        </View>
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12, paddingTop: 10, minHeight: 72 },
  hello: { ...TYPE.satoshi, fontSize: 14, letterSpacing: 0.15, color: ZYNC.ghost },
  title: { ...TYPE.clash, marginTop: 4, fontSize: 32, lineHeight: 35, letterSpacing: -0.9, color: ZYNC.ink },
  streak: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: ZYNC.surface,
    paddingVertical: 8,
    paddingLeft: 10,
    paddingRight: 12,
  },
  streakGlow: {
    marginTop: 10,
    gap: 8,
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 14,
    borderColor: UI.orangeLine,
    backgroundColor: "#2A1E1C",
    shadowColor: ZYNC.orange,
    shadowOpacity: 0.55,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
  },
  flameWrap: { width: 24, height: 24, alignItems: "center", justifyContent: "center" },
  flameAura: {
    position: "absolute",
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,92,0,0.35)",
  },
  streakN: { ...TYPE.clash, fontSize: 18, letterSpacing: -0.4, color: ZYNC.ink },
  streakNBig: { fontSize: 24 },
  overlay: { position: "absolute", left: 0, top: 0 },
  plusBadge: {
    position: "absolute",
    top: -11,
    right: -11,
    borderRadius: 9,
    paddingHorizontal: 7,
    paddingVertical: 4,
    backgroundColor: ZYNC.orange,
    borderWidth: 2,
    borderColor: "rgba(18,19,26,0.85)",
    shadowColor: ZYNC.orange,
    shadowOpacity: 0.95,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  plusText: { ...TYPE.clash, fontSize: 11, color: ZYNC.ink },
  banner: {
    marginTop: 12,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: 8,
    rowGap: 6,
    borderRadius: UI.radius.row,
    borderWidth: 1.5,
    borderColor: UI.orangeLine,
    backgroundColor: UI.orangeTint,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bannerStrong: { ...TYPE.clash, fontSize: 15, letterSpacing: -0.3, color: ZYNC.ink },
  bannerSub: { ...TYPE.satoshi, fontSize: 12, color: ZYNC.ghost },
  weekInner: { paddingTop: 16, paddingHorizontal: 14, paddingBottom: 14 },
  weekTop: { flexDirection: "row", alignItems: "center", gap: 16, paddingHorizontal: 2 },
  frac: { ...TYPE.clash, fontSize: 26, letterSpacing: -0.8, color: ZYNC.ink },
  fracOf: { ...TYPE.clash, fontSize: 15, color: ZYNC.ghost },
  ringCap: { ...TYPE.satoshiBold, marginTop: 4, fontSize: 9, letterSpacing: 0.7, textTransform: "uppercase", color: ZYNC.ghost },
  ringPlus: {
    position: "absolute",
    top: -4,
    right: -6,
    borderRadius: 9,
    paddingHorizontal: 6,
    paddingVertical: 4,
    backgroundColor: ZYNC.orange,
  },
  stats: { flex: 1, gap: 12, paddingLeft: 2 },
  statVal: { ...TYPE.clash, fontSize: 22, letterSpacing: -0.6, color: ZYNC.ink },
  statLbl: { ...TYPE.satoshi, marginTop: 2, fontSize: 12, color: ZYNC.ghost },
  days: { marginTop: 14, flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 2 },
  day: { width: 22, alignItems: "center", gap: 4 },
  dot: {
    width: MERGED.dot,
    height: MERGED.dot,
    borderRadius: MERGED.dot / 2,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: 1.5,
    borderColor: "transparent",
    backgroundColor: "transparent",
  },
  dotTodayRing: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
  },
  dotToday: { borderWidth: 2, borderColor: ZYNC.orange, backgroundColor: UI.orangeTint },
  dotDone: {
    borderColor: ZYNC.orange,
    backgroundColor: ZYNC.orange,
    shadowColor: ZYNC.orange,
    shadowOpacity: 0.28,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 4 },
  },
  dotTodayDone: { shadowOpacity: 0.45, shadowRadius: 8 },
  dotFill: { backgroundColor: ZYNC.orange },
  dow: { ...TYPE.satoshiBold, fontSize: 10, letterSpacing: 0.2, color: MERGED.muted },
  dowOn: { color: ZYNC.orange },
  pickWrap: {
    marginTop: 8,
    overflow: "visible",
    shadowOpacity: 0.28,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 14 },
  },
  doneShadow: {
    marginTop: 16,
    borderRadius: UI.radius.hero,
    shadowColor: ZYNC.orange,
    shadowOpacity: 0.12,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 16 },
  },
  pick: {
    borderRadius: UI.radius.hero,
    overflow: "hidden",
    paddingTop: 22,
    paddingHorizontal: 20,
    paddingBottom: 18,
    minHeight: 236,
  },
  // Full-width fade — a fixed % width hard-cuts a vertical edge behind the mascot.
  pickScrim: {
    ...StyleSheet.absoluteFill,
  },
  pickDeep: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: "62%",
  },
  // Sit mostly behind the mascot / right half so left scrim title stays crisp.
  pickGhost: {
    top: "8%",
    left: "12%",
  },
  doneCard: { borderWidth: 1, borderColor: "rgba(255,255,255,0.08)" },
  doneMascot: {
    position: "absolute",
    right: -8,
    bottom: 96,
    width: 128,
    height: 160,
    opacity: 0.55,
  },
  pickHeader: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  // Title/chips sit above the mascot so any residual edge never covers copy.
  pickTitles: { flex: 1, minWidth: 0, zIndex: 5 },
  doneTitles: { flex: 1, minWidth: 0, paddingRight: 2 },
  pickReadiness: { marginTop: 0, flexShrink: 0 },
  pickKicker: {
    ...TYPE.satoshiBold,
    fontSize: 11,
    letterSpacing: 1.5,
    textTransform: "uppercase",
    color: "rgba(255,255,255,0.78)",
  },
  pickName: {
    ...TYPE.clash,
    marginTop: 8,
    fontSize: 30,
    lineHeight: 33,
    letterSpacing: -0.9,
    color: ZYNC.ink,
  },
  pickMeta: {
    ...TYPE.satoshiBold,
    marginTop: 10,
    fontSize: 14,
    color: "rgba(255,255,255,0.78)",
  },
  pickChips: { marginTop: 12, flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pickChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
    backgroundColor: "rgba(10,11,16,0.38)",
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  pickChipText: { ...TYPE.satoshiBold, fontSize: 12, color: "rgba(255,255,255,0.88)" },
  // Above the mascot (z3) so CTAs stay tappable and never paint under feet/props.
  pickActions: { gap: 10, zIndex: 8 },
  pickCoach: {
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
  pickCoachText: { ...TYPE.satoshiBold, fontSize: 14, color: ZYNC.ink },
  pickCta: {
    height: 54,
    borderRadius: 27,
    backgroundColor: ZYNC.orange,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  pickCtaText: { ...TYPE.satoshiBold, fontSize: 16, color: ZYNC.ink },
  readinessRow: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: MERGED.radius.panel,
    borderWidth: 1,
    borderColor: MERGED.border,
    backgroundColor: MERGED.panel,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  readinessScore: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  readinessScoreText: { ...TYPE.clash, fontSize: 18, letterSpacing: -0.4, color: ZYNC.ink },
  readinessKicker: {
    ...TYPE.satoshiBold,
    fontSize: 10,
    letterSpacing: 1.1,
    textTransform: "uppercase",
    color: ZYNC.ghost,
  },
  readinessHeadline: { ...TYPE.satoshi, marginTop: 3, fontSize: 13, lineHeight: 17, color: "rgba(255,255,255,0.82)" },
  doneNote: { ...TYPE.satoshi, marginTop: 10, fontSize: 13, lineHeight: 18, color: MERGED.meta },
  doneRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  checkLg: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    shadowOpacity: 0.45,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
  },
  doneTxt: { ...TYPE.satoshiBold, fontSize: 14, color: ZYNC.ink },
  doneSub: { ...TYPE.satoshi, marginTop: 2, fontSize: 12, color: ZYNC.ghost },
});
