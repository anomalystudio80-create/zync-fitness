import { Pressable, StyleSheet, View } from "react-native";

import { Text } from "@/components/ui/ScaledText";
import { ThemePanel } from "@/components/ui/ThemePanel";
import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import { sexLabel } from "@/lib/bioProfile";
import { formatHudDate, today } from "@/lib/dates";
import { FONTS, useZyncFonts } from "@/lib/fonts";
import { MERGED } from "@/lib/mergedChrome";
import { activeProtocolDay, protocolDayMuscles } from "@/lib/protocolSession";
import { hexAlpha } from "@/lib/routines/splitVisual";
import { chromeOn } from "@/lib/splitTheme";
import { ZYNC } from "@/lib/theme";
import type { BioProfile, TrainingProtocol } from "@/services/aiCoach";
import type { WorkoutWithExercises } from "@/types/database";
import { t } from "@/i18n";

type ProtocolHudProps = {
  protocol: TrainingProtocol;
  bio: BioProfile | null;
  recentWorkouts: WorkoutWithExercises[];
  canStart: boolean;
  started: boolean;
  loggedToday: boolean;
  selectedDay: number;
  onStart: () => void;
  onSelectDay: (day: TrainingProtocol["split"][number]) => void;
};

export function ProtocolHud({
  protocol,
  bio,
  recentWorkouts,
  canStart,
  started,
  loggedToday,
  selectedDay,
  onStart,
  onSelectDay,
}: ProtocolHudProps) {
  useZyncFonts();
  const theme = useSplitTheme();
  const active = activeProtocolDay(protocol, recentWorkouts);
  const shownDay = selectedDay || active.day;
  const headline = [
    bio?.primaryGoal ?? t("hud.training"),
    bio ? t("hud.sexProtocol", { sex: sexLabel(bio.biologicalSex) }) : t("hud.protocol"),
  ].join(" · ");
  const recovery =
    protocol.recovery.strategy.trim() ||
    protocol.recovery.notes.trim() ||
    protocol.recovery.restDays;
  const on = chromeOn(theme);

  return (
    <ThemePanel bare contentStyle={styles.card}>
      <Text style={[styles.kicker, { color: theme.hi }]}>{t("hud.active")}</Text>
      <Text style={styles.dateLine}>{formatHudDate(today())}</Text>
      <Text style={styles.headline}>{headline}</Text>

      <View style={styles.days}>
        {protocol.split.map((day) => {
          const isActive = day.day === shownDay;
          return (
            <Pressable
              key={day.day}
              accessibilityRole="button"
              onPress={() => onSelectDay(day)}
              style={[
                styles.dayRow,
                isActive && {
                  borderColor: hexAlpha(theme.a, 0.55),
                  backgroundColor: hexAlpha(theme.a, 0.12),
                },
              ]}
            >
              <View
                style={[
                  styles.tag,
                  isActive && { backgroundColor: theme.a },
                ]}
              >
                <Text style={[styles.tagLabel, isActive && { color: on }]}>
                  {t("common.day", { n: day.day })}
                </Text>
              </View>
              <View style={styles.dayCopy}>
                <Text style={styles.dayTitle} numberOfLines={1}>
                  {day.title}
                </Text>
                <Text style={styles.dayMuscles} numberOfLines={1}>
                  {protocolDayMuscles(day)}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      {recovery ? (
        <Text style={styles.recovery} numberOfLines={2}>
          {recovery}
        </Text>
      ) : null}

      {loggedToday ? (
        <Text style={styles.status}>{t("hud.loggedToday")}</Text>
      ) : started ? (
        <Text style={styles.status}>{t("today.loggingDay", { n: shownDay })}</Text>
      ) : canStart ? (
        <Pressable accessibilityRole="button" onPress={onStart} style={styles.linkStart}>
          <Text style={[styles.linkStartLabel, { color: theme.hi }]}>{t("today.useThisDay")}</Text>
        </Pressable>
      ) : null}
    </ThemePanel>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 16,
  },
  kicker: {
    fontFamily: FONTS.satoshiBold,
    fontSize: 10,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    fontWeight: "700",
  },
  headline: {
    marginTop: 4,
    fontFamily: FONTS.clashBold,
    fontSize: 18,
    letterSpacing: 0.4,
    color: ZYNC.ink,
    fontWeight: "700",
  },
  dateLine: {
    marginTop: 4,
    fontFamily: FONTS.satoshiMedium,
    fontSize: 12,
    color: ZYNC.ghost,
    fontWeight: "500",
  },
  days: {
    marginTop: 14,
    gap: 8,
  },
  dayRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "rgba(6,7,12,0.45)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: MERGED.border,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  tag: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: "rgba(143,155,179,0.12)",
  },
  tagLabel: {
    fontFamily: FONTS.satoshiBold,
    fontSize: 9,
    letterSpacing: 0.6,
    textTransform: "uppercase",
    color: ZYNC.ghost,
    fontWeight: "700",
  },
  dayCopy: {
    flex: 1,
  },
  dayTitle: {
    fontFamily: FONTS.satoshiMedium,
    fontSize: 14,
    color: ZYNC.ink,
    fontWeight: "500",
  },
  dayMuscles: {
    marginTop: 2,
    fontFamily: FONTS.satoshi,
    fontSize: 12,
    color: MERGED.meta,
  },
  recovery: {
    marginTop: 12,
    fontFamily: FONTS.satoshi,
    fontSize: 12,
    lineHeight: 17,
    color: ZYNC.ghost,
  },
  status: {
    marginTop: 12,
    fontFamily: FONTS.satoshiBold,
    fontSize: 13,
    color: ZYNC.ink,
  },
  linkStart: {
    marginTop: 12,
    alignSelf: "flex-start",
  },
  linkStartLabel: {
    fontFamily: FONTS.satoshiBold,
    fontSize: 14,
  },
});
