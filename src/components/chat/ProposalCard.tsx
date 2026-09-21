import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { formatExerciseVolume } from "@/lib/exerciseLog";
import { TYPE } from "@/lib/fonts";
import { muscleLabel } from "@/lib/muscles";
import { ZYNC } from "@/lib/theme";
import type { WorkoutDraft } from "@/services/backendTypes";
import type { ProposalState } from "@/types/chat";

/**
 * Structured half of a trainer message: start, replace, or decline a plan
 * without reading the workout out of a paragraph.
 */
export function ProposalCard({
  proposal,
  onAccept,
  onDecline,
  replace = false,
  state = "open",
}: {
  proposal: WorkoutDraft;
  onAccept?: () => void;
  onDecline?: () => void;
  replace?: boolean;
  state?: ProposalState;
}) {
  const minutes = proposal.exercises.reduce(
    (total, exercise) => total + (exercise.time_minutes ?? estimateMinutes(exercise)),
    0,
  );

  const isRecovery = proposal.type === "Active Recovery";

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <MaterialCommunityIcons
          name={isRecovery ? "spa-outline" : "dumbbell"}
          size={15}
          color={isRecovery ? ZYNC.steel : ZYNC.ember}
        />
        <Text style={styles.title}>
          {isRecovery ? "Active recovery" : "Training session"}
        </Text>
        <Text style={styles.minutes}>~{minutes} min</Text>
      </View>

      <View style={styles.list}>
        {proposal.exercises.map((exercise, index) => (
          <View key={`${exercise.exercise_name}-${index}`}>
            <View className="flex-row items-baseline justify-between">
              <Text style={styles.exercise}>{exercise.exercise_name}</Text>
              <Text style={styles.volume}>{formatExerciseVolume(exercise)}</Text>
            </View>
            {exercise.target_muscles.length > 0 ? (
              <Text style={styles.muscles}>
                {exercise.target_muscles.map(muscleLabel).join(" · ")}
              </Text>
            ) : null}
          </View>
        ))}
      </View>

      {state === "logged" ? (
        <StatusFooter label="Counted toward streak" tone="hot" />
      ) : state === "started" ? (
        <StatusFooter label="Session queued — log it on Today" tone="muted" />
      ) : state === "replaced" ? (
        <StatusFooter label="Replaced — see the latest plan" tone="muted" />
      ) : onAccept ? (
        <View style={styles.actions}>
          {onDecline ? (
            <Pressable
              accessibilityRole="button"
              onPress={onDecline}
              className="flex-1 py-2.5 active:opacity-70"
            >
              <Text style={styles.decline}>Not this</Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={onAccept}
            style={[
              styles.accept,
              { backgroundColor: isRecovery ? "rgba(10,132,255,0.12)" : "rgba(255,69,58,0.12)" },
            ]}
          >
            <Text style={[styles.acceptLabel, { color: isRecovery ? ZYNC.steel : ZYNC.ember }]}>
              {isRecovery
                ? "Check in rest day"
                : replace
                  ? "Replace today's session"
                  : "Start this session"}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function StatusFooter({
  label,
  tone,
}: {
  label: string;
  tone: "hot" | "muted";
}) {
  return (
    <View style={styles.footer}>
      <Text style={[styles.footerLabel, { color: tone === "hot" ? ZYNC.orange : ZYNC.ghost }]}>
        {label}
      </Text>
    </View>
  );
}

/** Rough duration for lifting work, used only for the header estimate. */
function estimateMinutes(exercise: WorkoutDraft["exercises"][number]): number {
  const sets = exercise.sets ?? 0;
  return sets * 2.5;
}

const styles = StyleSheet.create({
  card: {
    marginTop: 8,
    overflow: "hidden",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: ZYNC.line,
    backgroundColor: ZYNC.obsidian,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: ZYNC.line,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  title: {
    ...TYPE.satoshiBold,
    flex: 1,
    fontSize: 12,
    color: ZYNC.ink,
  },
  minutes: {
    ...TYPE.satoshi,
    fontSize: 10,
    letterSpacing: 0.8,
    textTransform: "uppercase",
    color: ZYNC.ghost,
  },
  list: {
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  exercise: {
    ...TYPE.satoshi,
    flex: 1,
    paddingRight: 8,
    fontSize: 12,
    color: ZYNC.ink,
  },
  volume: {
    ...TYPE.satoshi,
    fontSize: 11,
    color: ZYNC.ghost,
  },
  muscles: {
    ...TYPE.satoshi,
    marginTop: 2,
    fontSize: 10,
    color: ZYNC.ghost,
  },
  actions: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: ZYNC.line,
  },
  decline: {
    ...TYPE.satoshiBold,
    textAlign: "center",
    fontSize: 12,
    letterSpacing: 0.8,
    textTransform: "uppercase",
    color: ZYNC.ghost,
  },
  accept: {
    flex: 1,
    paddingVertical: 10,
  },
  acceptLabel: {
    ...TYPE.satoshiBold,
    textAlign: "center",
    fontSize: 12,
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: ZYNC.line,
    paddingVertical: 10,
  },
  footerLabel: {
    ...TYPE.satoshiBold,
    textAlign: "center",
    fontSize: 10,
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
});
