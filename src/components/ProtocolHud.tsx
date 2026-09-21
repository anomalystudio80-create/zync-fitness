import { Pressable, StyleSheet, Text, View } from "react-native";

import { sexLabel } from "@/lib/bioProfile";
import { formatHudDate, today } from "@/lib/dates";
import { FONTS, useZyncFonts } from "@/lib/fonts";
import { activeProtocolDay, protocolDayMuscles } from "@/lib/protocolSession";
import { ZYNC } from "@/lib/theme";
import type { BioProfile, TrainingProtocol } from "@/services/aiCoach";
import type { WorkoutWithExercises } from "@/types/database";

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
  const active = activeProtocolDay(protocol, recentWorkouts);
  const shownDay = selectedDay || active.day;
  const headline = [
    bio?.primaryGoal ?? "Training",
    bio ? `${sexLabel(bio.biologicalSex)} Protocol` : "Protocol",
  ].join(" · ");
  const recovery =
    protocol.recovery.strategy.trim() ||
    protocol.recovery.notes.trim() ||
    protocol.recovery.restDays;

  return (
    <View style={styles.shell}>
      <View style={styles.card}>
        <Text style={styles.kicker}>Active protocol</Text>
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
                style={[styles.dayRow, isActive && styles.dayRowActive]}
              >
                <View style={[styles.tag, isActive && styles.tagActive]}>
                  <Text style={[styles.tagLabel, isActive && styles.tagLabelActive]}>
                    Day {day.day}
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
          <View style={[styles.start, styles.startLogged]}>
            <Text style={styles.startLabel}>Logged today</Text>
          </View>
        ) : started ? (
          <View style={styles.start}>
            <Text style={styles.startLabel}>Logging Day {shownDay}</Text>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !canStart }}
            disabled={!canStart}
            onPress={onStart}
            style={[styles.start, !canStart && styles.startDisabled]}
          >
            <Text style={styles.startLabel}>Start workout</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    width: "100%",
  },
  card: {
    backgroundColor: ZYNC.surface,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 16,
    borderWidth: 1,
    borderColor: "rgba(255,92,0,0.18)",
  },
  kicker: {
    fontFamily: FONTS.satoshiBold,
    fontSize: 10,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    color: ZYNC.orange,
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
    backgroundColor: ZYNC.obsidian,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  dayRowActive: {
    borderWidth: 1,
    borderColor: "rgba(255,92,0,0.55)",
  },
  tag: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: "rgba(143,155,179,0.12)",
  },
  tagActive: {
    backgroundColor: ZYNC.orange,
  },
  tagLabel: {
    fontFamily: FONTS.satoshiBold,
    fontSize: 9,
    letterSpacing: 0.6,
    textTransform: "uppercase",
    color: ZYNC.ghost,
    fontWeight: "700",
  },
  tagLabelActive: {
    color: ZYNC.ink,
  },
  dayCopy: {
    flex: 1,
  },
  dayTitle: {
    fontFamily: FONTS.satoshiMedium,
    fontSize: 13,
    color: ZYNC.ink,
    fontWeight: "500",
  },
  dayMuscles: {
    marginTop: 2,
    fontFamily: FONTS.satoshiMedium,
    fontSize: 11,
    color: ZYNC.ghost,
    fontWeight: "500",
  },
  recovery: {
    marginTop: 12,
    fontFamily: FONTS.satoshiMedium,
    fontSize: 12,
    lineHeight: 17,
    color: ZYNC.ghost,
    fontWeight: "500",
  },
  start: {
    marginTop: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: ZYNC.orange,
    borderRadius: 14,
    paddingVertical: 12,
  },
  startDisabled: {
    opacity: 0.4,
  },
  startLogged: {
    backgroundColor: ZYNC.surface,
    borderWidth: 1,
    borderColor: ZYNC.line,
  },
  startLabel: {
    fontFamily: FONTS.satoshiBold,
    fontSize: 14,
    color: ZYNC.ink,
    fontWeight: "700",
  },
});
