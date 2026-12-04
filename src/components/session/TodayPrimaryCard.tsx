import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/ScaledText";

import { GlowCard } from "@/components/ui/GlowCard";
import { InlineError, Skeleton } from "@/components/ui/StateViews";
import { GradientButton } from "@/components/ui/GradientButton";
import { IconTile } from "@/components/ui/IconRow";
import { Pill } from "@/components/ui/Pill";

import { Body, Heading, Label } from "@/components/ui/Typography";
import { formatExerciseVolume } from "@/lib/exerciseLog";
import { TYPE } from "@/lib/fonts";
import { lastLoggedLoad } from "@/lib/ghostSets";
import { estimateWorkoutDuration } from "@/lib/sessionDuration";
import { ZYNC } from "@/lib/theme";
import { t } from "@/i18n";
import type { SessionRecap } from "@/lib/sessionRecap";
import type { WorkoutWithExercises } from "@/types/database";

type TodayPrimaryCardProps = {
  pending: WorkoutWithExercises | null;
  todaySession: WorkoutWithExercises | null;
  history: WorkoutWithExercises[];
  started: boolean;
  loggedToday: boolean;
  recap?: SessionRecap | null;
  loading: boolean;
  error: string | null;
  onStart: () => void;
  onRetry?: () => void;
};

export function TodayPrimaryCard({
  pending,
  todaySession,
  history,
  started,
  loggedToday,
  recap,
  loading,
  error,
  onStart,
  onRetry,
}: TodayPrimaryCardProps) {
  const session = pending ?? (loggedToday ? todaySession : pending);
  const rest = session?.type === "Active Recovery";
  const duration = session ? estimateWorkoutDuration(session.exercises) : null;

  let cta = t("hud.start");
  if (loggedToday) cta = t("hud.loggedToday");
  else if (started) cta = t("today.resume");
  else if (rest) cta = t("session.checkInRestCaps");
  else if (!session) cta = t("today.waitingPlan");

  return (
    <GlowCard accent="orange" contentStyle={styles.card}>
      <View style={styles.topRow}>
        <Pill label={t("today.sessionKicker")} tone="orange" icon="dumbbell" uppercase />
        {duration && duration.minutes > 0 ? (
          <Pill
            label={
              duration.kind === "timed"
                ? t("today.durationTimed", { minutes: duration.minutes })
                : t("today.durationEstimate", { minutes: duration.minutes })
            }
            icon="clock-outline"
          />
        ) : null}
      </View>
      <Heading style={styles.title}>
        {rest
          ? t("proposal.recovery")
          : session
            ? sessionTitle(session)
            : t("today.noPlan")}
      </Heading>


      {error ? (
        <View style={styles.errorBox}>
          <InlineError message={error} />
          {onRetry ? (
            <Pressable
              accessibilityRole="button"
              onPress={onRetry}
              style={({ pressed }) => [styles.retry, pressed && { opacity: 0.7 }]}
            >
              <MaterialCommunityIcons name="refresh" size={14} color={ZYNC.ink} />
              <Text style={styles.retryLabel}>{t("common.tryAgain")}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {loading && !session ? (
        <View style={{ marginTop: 10, gap: 8 }} accessibilityLiveRegion="polite">
          <Body style={styles.hint}>{t("today.building")}</Body>
          <Skeleton height={12} width="80%" />
          <Skeleton height={12} width="55%" />
        </View>
      ) : null}

      {loggedToday && recap ? (
        <View style={styles.recap}>
          <Label style={styles.recapKicker}>{t("recap.afterSession")}</Label>
          {recap.isRecovery ? (
            <Body style={styles.recapLine}>{t("recap.restLogged")}</Body>
          ) : (
            <Body style={styles.recapLine}>
              {t("recap.sessionCounts", {
                lifts: recap.liftCount,
                sets: recap.loggedSetCount,
              })}
            </Body>
          )}
          {recap.volumeKg != null ? (
            <Body style={styles.recapLine}>
              {t("recap.volumeMeasured", { kg: recap.volumeKg })}
            </Body>
          ) : null}
          {recap.strength.map((change) => (
            <Body key={change.name} style={styles.recapLine}>
              {t("recap.strengthLine", {
                name: change.name,
                previous: change.previous,
                current: change.current,
              })}
            </Body>
          ))}
          {recap.notes.map((note) => (
            <Body key={note} style={styles.recapNote}>
              {t(note)}
            </Body>
          ))}
          <Body style={styles.nextStep}>{t(recap.nextStepKey, recap.nextStepParams)}</Body>
        </View>
      ) : null}

      {session ? (
        <View style={styles.lifts}>
          {session.exercises.length === 0 ? (
            <Body style={styles.hint}>{t("today.noLifts")}</Body>
          ) : (
            session.exercises.map((exercise, index) => {
              const previous = lastLoggedLoad(history, exercise.exercise_name, session.id);
              const planned = formatExerciseVolume(exercise);
              return (
                <View key={exercise.id} style={[styles.liftRow, index > 0 && styles.liftDivider]}>
                  <IconTile icon={exercise.time_minutes ? "timer-outline" : "weight-lifter"} size={32} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.liftName}>{exercise.exercise_name}</Text>
                    <Body style={styles.liftMeta}>
                      {planned !== "—" ? planned : t("today.noPrescription")}
                    </Body>
                  </View>
                  <Body style={styles.prev}>
                    {previous
                      ? t("today.previous", {
                          detail: formatExerciseVolume({
                            sets: exercise.sets,
                            reps: previous.reps,
                            weight_used: previous.weightKg,
                            time_minutes: exercise.time_minutes,
                          }),
                        })
                      : t("today.noPrevious")}
                  </Body>
                </View>
              );
            })
          )}
        </View>
      ) : null}

      <GradientButton
        label={cta}
        leadingIcon={loggedToday ? "check-circle-outline" : started ? "play-circle-outline" : rest ? "spa-outline" : "play"}
        variant={!session || loggedToday ? "glass" : "primary"}
        disabled={!session || loggedToday}
        onPress={onStart}
        style={{ marginTop: 18 }}
      />
    </GlowCard>
  );
}

function sessionTitle(workout: WorkoutWithExercises): string {
  if (workout.exercises[0]?.exercise_name) {
    return workout.exercises[0].exercise_name;
  }
  return t("progress.plannedWorkout");
}

const styles = StyleSheet.create({
  card: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 18,
  },
  topRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
  },
  title: {
    marginTop: 12,
    fontSize: 28,
    lineHeight: 33,
  },
  hint: {
    marginTop: 10,
    fontSize: 13,
    color: ZYNC.ghost,
  },
  recap: {
    marginTop: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ZYNC.line,
    backgroundColor: "rgba(18,19,26,0.7)",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  recapKicker: {
    fontSize: 10,
    letterSpacing: 1.4,
    color: ZYNC.orange,
  },
  recapLine: {
    marginTop: 2,
    fontSize: 13,
    color: ZYNC.ink,
  },
  recapNote: {
    marginTop: 2,
    fontSize: 12,
    color: ZYNC.ghost,
  },
  nextStep: {
    marginTop: 8,
    fontSize: 14,
    color: ZYNC.orange,
  },
  lifts: {
    marginTop: 14,
  },
  liftRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
  },
  liftDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: ZYNC.line,
  },
  liftName: {
    ...TYPE.satoshiBold,
    fontSize: 15,
    color: ZYNC.ink,
  },
  liftMeta: {
    marginTop: 2,
    fontSize: 13,
    color: ZYNC.ghost,
  },
  prev: {
    maxWidth: "38%",
    fontSize: 12,
    color: ZYNC.ghost,
    textAlign: "right",
  },
  errorBox: {
    marginTop: 10,
    gap: 8,
  },
  error: {
    fontSize: 13,
    color: ZYNC.ember,
  },
  retry: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    backgroundColor: "rgba(255,255,255,0.07)",
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  retryLabel: {
    ...TYPE.satoshiBold,
    fontSize: 12,
    color: ZYNC.ink,
  },
});
