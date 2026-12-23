import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useId, useMemo } from "react";
import { Image, Modal, Pressable, ScrollView, StyleSheet, Switch, View, type ImageSourcePropType } from "react-native";
import Svg, { Defs, Ellipse, FeGaussianBlur, Filter, RadialGradient, Stop } from "react-native-svg";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BeatLastSessionPill } from "@/components/session/BeatLastSessionPill";
import { GradientButton } from "@/components/ui/GradientButton";
import { Text } from "@/components/ui/ScaledText";
import { ScreenBackground } from "@/components/ui/ScreenBackground";
import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import { useWorkoutPrefs } from "@/hooks/useWorkoutPrefs";
import { CLASH_TRACKING, TYPE } from "@/lib/fonts";
import { pepTalkIndex, previewRows, type PreviewRow } from "@/lib/preWorkout";
import { UI, ZYNC } from "@/lib/theme";
import { t } from "@/i18n";
import type { BeatLastSessionCue } from "@/lib/muscleIntelligence/insights";
import type { WorkoutWithExercises } from "@/types/database";

type PreWorkoutSheetProps = {
  visible: boolean;
  workout: WorkoutWithExercises | null;
  title: string;
  /** Estimated session length (same number Today shows). 0 hides it. */
  minutes: number;
  /** Seed for the rotating pep line (e.g. today's date). */
  seed: string;
  onClose: () => void;
  /** Starts the session exactly as the old Start button did. */
  onReady: () => void;
  onCoach: () => void;
  /** Per-lift "beat last session" pills. Hidden when a lift has no history. */
  beatCues?: Record<string, BeatLastSessionCue>;
};

/**
 * Pre-workout screen shown between Today's "Empezar entreno" and the player:
 * pep line, routine preview, "Estoy listo" (starts), "Habla con el coach".
 * Pure presentation — it never creates a session itself.
 */
export function PreWorkoutSheet({ visible, workout, title, minutes, seed, beatCues, onClose, onReady, onCoach }: PreWorkoutSheetProps) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const theme = useSplitTheme();
  const { restTimerEnabled, setRestTimerEnabled } = useWorkoutPrefs();
  const rows = useMemo(() => previewRows(workout?.exercises ?? []), [workout]);
  const pep = t(`preWorkout.pep.${pepTalkIndex(`${seed}:${workout?.id ?? ""}`)}`);

  const meta = [
    minutes > 0 ? t("preWorkout.duration", { count: minutes }) : null,
    rows.length > 0 ? t("preWorkout.exercises", { count: rows.length }) : null,
  ]
    .filter(Boolean)
    .join("  ·  ");

  return (
    <Modal
      visible={visible && Boolean(workout)}
      animationType={reduceMotion ? "fade" : "slide"}
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={[styles.root, { paddingTop: insets.top + 6, paddingBottom: insets.bottom + 12 }]}>
        <ScreenBackground color={theme.a} secondary={theme.b} variant="stage" style={StyleSheet.absoluteFill} />
        <View style={styles.nav}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("preWorkout.close")}
            onPress={onClose}
            style={styles.iconBtn}
            hitSlop={8}
          >
            <MaterialCommunityIcons name="close" size={18} color={ZYNC.ink} />
          </Pressable>
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <View style={styles.hero}>
            <View style={styles.heroCopy}>
              <Text style={[styles.kicker, { color: theme.hi }]}>{t("preWorkout.kicker")}</Text>
              <Text style={styles.pep} accessibilityRole="header">
                {pep}
              </Text>
              <Text style={styles.sub}>{t("preWorkout.sub")}</Text>
            </View>
            <PreWorkoutMascot source={theme.mascot} accent={theme.a} secondary={theme.b} />
          </View>

          <View style={[styles.card, { borderColor: `${theme.a}40` }]}>
            <Text style={styles.cardTitle} numberOfLines={2}>
              {title}
            </Text>
            {meta ? <Text style={styles.cardMeta}>{meta}</Text> : null}
            <View style={styles.list}>
              {rows.length === 0 ? (
                <Text style={styles.empty}>{t("preWorkout.empty")}</Text>
              ) : (
                rows.map((row, index) => (
                  <View key={row.id} style={[styles.row, index > 0 && styles.rowLine]}>
                    <Text style={[styles.rowIndex, { color: theme.hi }]}>{index + 1}</Text>
                    <View style={styles.rowCopy}>
                      <Text style={styles.rowName} numberOfLines={2}>
                        {row.name}
                      </Text>
                      <BeatLastSessionPill cue={beatCues?.[row.id]} />
                    </View>
                    <Text style={styles.rowPlan}>{planLabel(row)}</Text>
                  </View>
                ))
              )}
            </View>
          </View>

          <View style={styles.prefRow} testID="rest-timer-pref">
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.prefTitle}>{t("preWorkout.restTimer")}</Text>
              <Text style={styles.prefHint}>{t("preWorkout.restTimerHint")}</Text>
            </View>
            <Switch
              accessibilityLabel={t("preWorkout.restTimer")}
              value={restTimerEnabled}
              onValueChange={(next) => void setRestTimerEnabled(next)}
              trackColor={{ false: ZYNC.line, true: `${theme.a}8C` }}
              thumbColor={restTimerEnabled ? theme.a : ZYNC.ghost}
            />
          </View>
        </ScrollView>

        <View style={styles.actions}>
          <GradientButton label={t("preWorkout.ready")} leadingIcon="play" onPress={onReady} />
          <Pressable accessibilityRole="button" onPress={onCoach} hitSlop={8} style={styles.coach}>
            <MaterialCommunityIcons name="message-text-outline" size={16} color={ZYNC.ghost} />
            <Text style={styles.coachText}>{t("preWorkout.coach")}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

/** Asset is 560×747. Match that aspect so contain never letterboxes a dark box. */
const MASCOT_H = 148;
const MASCOT_W = Math.round((MASCOT_H * 560) / 747);
const MASCOT_BLOOM = 22;

function PreWorkoutMascot({
  source,
  accent,
  secondary,
}: {
  source: ImageSourcePropType;
  accent: string;
  secondary: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const svgW = MASCOT_W + MASCOT_BLOOM * 2;
  const svgH = MASCOT_H + MASCOT_BLOOM * 2;
  return (
    <View style={styles.mascotWrap} pointerEvents="none" testID="pre-workout-mascot">
      <Svg
        width={svgW}
        height={svgH}
        style={{ position: "absolute", top: -MASCOT_BLOOM, left: -MASCOT_BLOOM }}
        pointerEvents="none"
      >
        <Defs>
          <Filter id={`preSoft${uid}`} x="-50%" y="-50%" width="200%" height="200%">
            <FeGaussianBlur stdDeviation="12" />
          </Filter>
          <RadialGradient id={`preGlow${uid}`} cx="50%" cy="42%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={secondary} stopOpacity={0.28} />
            <Stop offset="0.55" stopColor={accent} stopOpacity={0.1} />
            <Stop offset="1" stopColor={ZYNC.obsidian} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse
          cx={MASCOT_BLOOM + MASCOT_W * 0.5}
          cy={MASCOT_BLOOM + MASCOT_H * 0.42}
          rx={MASCOT_W * 0.42}
          ry={MASCOT_H * 0.38}
          fill={`url(#preGlow${uid})`}
          filter={`url(#preSoft${uid})`}
        />
      </Svg>
      <Image source={source} style={styles.mascot} resizeMode="contain" />
    </View>
  );
}

function planLabel(row: PreviewRow): string {
  if (row.kind === "timed") return t("common.minutes", { count: row.minutes });
  return row.reps != null
    ? t("preWorkout.setsReps", { sets: row.sets, reps: row.reps })
    : t("preWorkout.setsOnly", { count: row.sets });
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ZYNC.obsidian },
  nav: { height: 44, flexDirection: "row", alignItems: "center", paddingHorizontal: 20 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: ZYNC.surface,
    borderWidth: 1,
    borderColor: UI.cardBorder,
  },
  scroll: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 16 },
  hero: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    minHeight: 132,
  },
  heroCopy: { flex: 1, minWidth: 0, paddingBottom: 8 },
  mascotWrap: {
    width: MASCOT_W,
    height: MASCOT_H,
    marginRight: -6,
    marginBottom: -8,
    overflow: "visible",
    backgroundColor: "transparent",
  },
  mascot: {
    width: MASCOT_W,
    height: MASCOT_H,
    backgroundColor: "transparent",
  },
  kicker: { ...TYPE.satoshiBold, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase" },
  pep: {
    ...TYPE.clash,
    marginTop: 6,
    fontSize: 32,
    lineHeight: 36,
    letterSpacing: CLASH_TRACKING.display,
    color: ZYNC.ink,
  },
  sub: { ...TYPE.satoshi, marginTop: 8, fontSize: 14, lineHeight: 20, color: UI.softInk },
  card: {
    marginTop: 18,
    borderRadius: UI.radius.card,
    borderWidth: 1,
    backgroundColor: "rgba(28,30,38,0.88)",
    paddingTop: 18,
    paddingHorizontal: 18,
    paddingBottom: 8,
  },
  cardTitle: { ...TYPE.clash, fontSize: 22, lineHeight: 26, letterSpacing: CLASH_TRACKING.headline, color: ZYNC.ink },
  cardMeta: { ...TYPE.satoshiBold, marginTop: 6, fontSize: 13, color: ZYNC.ghost },
  list: { marginTop: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13 },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: ZYNC.line },
  rowIndex: { ...TYPE.satoshiBold, width: 20, fontSize: 13, fontVariant: ["tabular-nums"] },
  rowCopy: { flex: 1, minWidth: 0 },
  rowName: { ...TYPE.satoshiBold, fontSize: 15, color: ZYNC.ink },
  rowPlan: { ...TYPE.satoshi, fontSize: 14, color: ZYNC.ghost, fontVariant: ["tabular-nums"] },
  empty: { ...TYPE.satoshi, paddingVertical: 12, fontSize: 14, color: ZYNC.ghost },
  prefRow: {
    marginTop: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: UI.radius.row,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    backgroundColor: "rgba(28,30,38,0.88)",
  },
  prefTitle: { ...TYPE.satoshiBold, fontSize: 15, color: ZYNC.ink },
  prefHint: { ...TYPE.satoshi, marginTop: 4, fontSize: 12, lineHeight: 16, color: ZYNC.ghost },
  actions: { paddingHorizontal: 20, paddingTop: 8, alignItems: "stretch" },
  coach: { marginTop: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 6 },
  coachText: { ...TYPE.satoshiBold, fontSize: 15, color: ZYNC.ghost },
});
