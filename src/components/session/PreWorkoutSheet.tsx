import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useMemo } from "react";
import { Image, Modal, Pressable, ScrollView, StyleSheet, Switch, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GradientButton } from "@/components/ui/GradientButton";
import { Text } from "@/components/ui/ScaledText";
import { ScreenBackground } from "@/components/ui/ScreenBackground";
import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import { useWorkoutPrefs } from "@/hooks/useWorkoutPrefs";
import { TYPE } from "@/lib/fonts";
import { pepTalkIndex, previewRows, type PreviewRow } from "@/lib/preWorkout";
import { UI, ZYNC } from "@/lib/theme";
import { t } from "@/i18n";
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
};

/**
 * Pre-workout screen shown between Today's "Empezar entreno" and the player:
 * pep line, routine preview, "Estoy listo" (starts), "Habla con el coach".
 * Pure presentation — it never creates a session itself.
 */
export function PreWorkoutSheet({ visible, workout, title, minutes, seed, onClose, onReady, onCoach }: PreWorkoutSheetProps) {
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
            <Image source={theme.mascot} style={styles.mascot} resizeMode="contain" />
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
                    <Text style={styles.rowName} numberOfLines={2}>
                      {row.name}
                    </Text>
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
  mascot: {
    width: 118,
    height: 148,
    marginRight: -6,
    marginBottom: -8,
  },
  kicker: { ...TYPE.satoshiBold, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase" },
  pep: { ...TYPE.clash, marginTop: 6, fontSize: 32, lineHeight: 36, letterSpacing: -1, color: ZYNC.ink },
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
  cardTitle: { ...TYPE.clash, fontSize: 22, lineHeight: 26, letterSpacing: -0.5, color: ZYNC.ink },
  cardMeta: { ...TYPE.satoshiBold, marginTop: 6, fontSize: 13, color: ZYNC.ghost },
  list: { marginTop: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13 },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: ZYNC.line },
  rowIndex: { ...TYPE.satoshiBold, width: 20, fontSize: 13, fontVariant: ["tabular-nums"] },
  rowName: { ...TYPE.satoshiBold, flex: 1, fontSize: 15, color: ZYNC.ink },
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
