import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, View } from "react-native";

import { GradientButton } from "@/components/ui/GradientButton";
import { IconTile } from "@/components/ui/IconRow";
import { Text } from "@/components/ui/ScaledText";

import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import { formatExerciseVolume } from "@/lib/exerciseLog";
import { TYPE } from "@/lib/fonts";
import { MERGED } from "@/lib/mergedChrome";
import { muscleLabel } from "@/lib/muscles";
import { hexAlpha } from "@/lib/routines/splitVisual";
import { UI, ZYNC } from "@/lib/theme";
import type { WorkoutDraft } from "@/services/backendTypes";
import type { ProposalState } from "@/types/chat";
import { t } from "@/i18n";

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

  const theme = useSplitTheme();
  const isRecovery = proposal.type === "Active Recovery";
  const tint = isRecovery ? ZYNC.steel : theme.a;

  return (
    <View
      style={[
        styles.card,
        { borderColor: isRecovery ? "rgba(10,132,255,0.32)" : hexAlpha(theme.a, 0.4) },
      ]}
    >
      <LinearGradient
        pointerEvents="none"
        colors={[isRecovery ? "rgba(10,132,255,0.12)" : hexAlpha(theme.a, 0.14), "rgba(28,30,38,0)"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.6, y: 0.7 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.header}>
        <IconTile icon={isRecovery ? "spa-outline" : "dumbbell"} tint={tint} size={36} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title} numberOfLines={2}>
            {isRecovery ? t("proposal.recovery") : t("proposal.training")}
          </Text>
          <Text style={styles.minutes}>
            ~{Math.round(minutes)} min · {t("coachUi.exercises", { count: proposal.exercises.length })}
          </Text>
        </View>
      </View>

      <View style={styles.list}>
        {proposal.exercises.map((exercise, index) => (
          <View key={`${exercise.exercise_name}-${index}`} style={styles.row}>
            <View style={styles.index}>
              <Text style={styles.indexLabel}>{index + 1}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View className="flex-row items-baseline justify-between">
                <Text style={styles.exercise}>{exercise.exercise_name}</Text>
                <Text style={styles.volume}>{formatExerciseVolume(exercise)}</Text>
              </View>
              {exercise.target_muscles.length > 0 ? (
                <Text style={styles.muscles}>{exercise.target_muscles.map(muscleLabel).join(" · ")}</Text>
              ) : null}
            </View>
          </View>
        ))}
      </View>

      {state === "logged" ? (
        <StatusFooter label={t("proposal.counted")} tone="hot" />
      ) : state === "started" ? (
        <StatusFooter label={t("proposal.queued")} tone="muted" />
      ) : state === "replaced" ? (
        <StatusFooter label={t("proposal.replaced")} tone="muted" />
      ) : onAccept ? (
        <View style={styles.actions}>
          {onDecline ? (
            <GradientButton label={t("proposal.notThis")} onPress={onDecline} variant="glass" size="md" style={{ flex: 1 }} />
          ) : null}
          <GradientButton
            label={isRecovery ? t("proposal.checkInRest") : replace ? t("proposal.replace") : t("proposal.start")}
            onPress={onAccept}
            size="md"
            icon={isRecovery ? undefined : "arrow-right"}
            style={{ flex: 1.4 }}
          />
        </View>
      ) : null}
    </View>
  );
}

function StatusFooter({ label, tone }: { label: string; tone: "hot" | "muted" }) {
  const theme = useSplitTheme();
  const hot = tone === "hot";
  return (
    <View style={styles.footer}>
      <MaterialCommunityIcons
        name={hot ? "check-circle" : "clock-outline"}
        size={15}
        color={hot ? theme.a : ZYNC.ghost}
      />
      <Text style={[styles.footerLabel, { color: hot ? theme.hi : ZYNC.ghost }]}>{label}</Text>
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
    marginTop: 10,
    overflow: "hidden",
    borderRadius: MERGED.radius.panel,
    borderWidth: 1,
    borderColor: MERGED.border,
    backgroundColor: MERGED.panel,
  },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 },
  title: { ...TYPE.clash, fontSize: 17, lineHeight: 22, color: ZYNC.ink, letterSpacing: -0.2 },
  minutes: { ...TYPE.satoshi, marginTop: 2, fontSize: 12, color: MERGED.meta },
  list: { gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  row: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  index: {
    marginTop: 1,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: MERGED.pill,
    borderWidth: 1,
    borderColor: MERGED.border,
  },
  indexLabel: { ...TYPE.satoshiBold, fontSize: 11, color: ZYNC.ghost },
  exercise: { ...TYPE.satoshiBold, flex: 1, paddingRight: 8, fontSize: 14, color: ZYNC.ink },
  volume: { ...TYPE.satoshi, fontSize: 12, color: UI.softInk },
  muscles: { ...TYPE.satoshi, marginTop: 2, fontSize: 11, color: MERGED.muted },
  actions: { flexDirection: "row", gap: 10, paddingHorizontal: 12, paddingBottom: 12, paddingTop: 4 },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: MERGED.border,
    paddingVertical: 12,
  },
  footerLabel: { ...TYPE.satoshiBold, fontSize: 12, letterSpacing: 0.4 },
});
