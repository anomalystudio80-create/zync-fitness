import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Text, TextInput } from "@/components/ui/ScaledText";

import { GradientButton } from "@/components/ui/GradientButton";
import { ZYNC } from "@/components/FlexCard";
import { GhostSetRow, SetLogHeader } from "@/components/session/GhostSetRow";
import { LogStat } from "@/components/session/LogStat";
import { useWorkoutPrefs } from "@/hooks/useWorkoutPrefs";
import { shouldEnterRestAfterSet } from "@/lib/workoutPrefs";
import { restSecondsForExercise } from "@/lib/workoutRunner";
import {
  clampExerciseValue,
  EXERCISE_LIMITS,
  isTimedExercise,
  type ExerciseLog,
} from "@/lib/exerciseLog";
import { FONTS } from "@/lib/fonts";
import {
  collectConfirmedSets,
  confirmSet,
  emptySets,
  foldConfirmedSets,
  ghostForExercise,
  plannedSetCount,
  type GhostLoad,
  type SetDraft,
} from "@/lib/ghostSets";
import { sessionFinishErrorMessage } from "@/lib/persistWorkoutLogs";
import { isUnilateralExercise } from "@/lib/muscleIntelligence/identity";
import { muscleLabel } from "@/lib/muscles";
import {
  composeFeedback,
  FEEL_CHIPS,
  FEEL_LABEL_KEY,
  type FeelChip,
} from "@/lib/negotiate";
import type { WeightUnit } from "@/lib/units";
import { fetchRecentWorkouts } from "@/services/database";
import { readLocalPrefs } from "@/services/localPrefs";
import type { WorkoutExercise, WorkoutSetDraft, WorkoutWithExercises } from "@/types/database";
import { t } from "@/i18n";
import { MERGED } from "@/lib/mergedChrome";

/**
 * In-progress session on Today. One-tap checkmarks log ghost sets from the
 * last time this lift was completed; rest starts itself.
 */
export function ActiveSessionCard({
  workout,
  onFinish,
  onSetLogged,
  logging = false,
}: {
  workout: WorkoutWithExercises;
  onFinish: (
    logs: ExerciseLog[],
    feedback: string | null,
    setRows?: WorkoutSetDraft[],
  ) => void | Promise<void>;
  onSetLogged?: (restSeconds?: number) => void;
  logging?: boolean;
}) {
  const isRecovery = workout.type === "Active Recovery";
  const { restTimerEnabled } = useWorkoutPrefs();
  const [drafts, setDrafts] = useState(() => toDrafts(workout));
  const [setsByExercise, setSetsByExercise] = useState(() => toSetMap(workout));
  const [ghosts, setGhosts] = useState<Record<string, GhostLoad>>({});
  const [unit, setUnit] = useState<WeightUnit>("kg");
  const [feel, setFeel] = useState<FeelChip | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDrafts(toDrafts(workout));
    setSetsByExercise(toSetMap(workout));
    setFeel(null);
    setNote("");
    setError(null);
  }, [workout.id]);

  useEffect(() => {
    let live = true;
    void (async () => {
      const [history, prefs] = await Promise.all([
        fetchRecentWorkouts(workout.user_id, 20),
        readLocalPrefs(workout.user_id),
      ]);
      if (!live) return;
      setUnit(prefs.weightUnit);
      const next: Record<string, GhostLoad> = {};
      for (const exercise of workout.exercises) {
        next[exercise.id] = ghostForExercise(exercise, history, workout.id);
      }
      setGhosts(next);
    })();
    return () => {
      live = false;
    };
  }, [workout.id, workout.user_id]);

  const logs = useMemo(
    () =>
      workout.exercises.map((exercise) => {
        if (isTimedExercise(exercise) || isRecovery) {
          return drafts[exercise.id] ?? toLog(exercise);
        }
        return foldConfirmedSets(
          exercise,
          setsByExercise[exercise.id] ?? emptySets(plannedSetCount(exercise)),
          ghosts[exercise.id] ?? { reps: exercise.reps, weightKg: exercise.weight_used },
        );
      }),
    [drafts, ghosts, isRecovery, setsByExercise, workout.exercises],
  );

  const patchTimed = (
    exerciseId: string,
    field: keyof Omit<ExerciseLog, "id">,
    value: number | null,
  ) => {
    setDrafts((current) => {
      const previous = current[exerciseId];
      if (!previous) return current;
      return { ...current, [exerciseId]: { ...previous, [field]: value } };
    });
  };

  const patchSet = (exerciseId: string, index: number, patch: Partial<SetDraft>) => {
    setSetsByExercise((current) => {
      const rows = current[exerciseId];
      if (!rows) return current;
      return {
        ...current,
        [exerciseId]: rows.map((row, rowIndex) =>
          rowIndex === index ? { ...row, ...patch } : row,
        ),
      };
    });
  };

  const logSet = (exercise: WorkoutExercise, index: number) => {
    const ghost =
      ghosts[exercise.id] ??
      ({ reps: exercise.reps, weightKg: exercise.weight_used } satisfies GhostLoad);
    setSetsByExercise((current) => {
      const rows = current[exercise.id];
      if (!rows?.[index]) return current;
      return {
        ...current,
        [exercise.id]: rows.map((row, rowIndex) =>
          rowIndex === index ? confirmSet(row, ghost) : row,
        ),
      };
    });
    if (shouldEnterRestAfterSet(restTimerEnabled)) onSetLogged?.(restSecondsForExercise(exercise));
  };

  const finish = async () => {
    setError(null);
    try {
      await onFinish(
        logs.map(sanitizeLog),
        composeFeedback(feel, note),
        collectConfirmedSets(workout.exercises, setsByExercise),
      );
    } catch (finishError) {
      setError(sessionFinishErrorMessage(finishError));
    }
  };

  return (
    <View style={styles.canvas}>
      <View style={styles.chrome}>
        <MaterialCommunityIcons
          name={isRecovery ? "spa-outline" : "dumbbell"}
          size={16}
          color={isRecovery ? ZYNC.steel : ZYNC.orange}
        />
        <View style={styles.chromeCopy}>
          <Text style={styles.chromeTitle}>
            {isRecovery ? t("proposal.recovery") : t("session.logThis")}
          </Text>
          <Text style={styles.chromeHint}>
            {isRecovery
              ? t("session.recoveryHint")
              : t("session.logHint")}
          </Text>
        </View>
      </View>

      <View style={styles.list}>
        {workout.exercises.map((exercise) => {
          const log = drafts[exercise.id] ?? toLog(exercise);
          const timed = isTimedExercise(exercise);
          const ghost =
            ghosts[exercise.id] ??
            ({ reps: exercise.reps, weightKg: exercise.weight_used } satisfies GhostLoad);
          const rows = setsByExercise[exercise.id] ?? emptySets(plannedSetCount(exercise));

          return (
            <View key={exercise.id} style={styles.exercise}>
              <Text style={styles.exerciseName}>{exercise.exercise_name}</Text>
              {exercise.target_muscles.length > 0 ? (
                <Text style={styles.exerciseMuscles}>
                  {exercise.target_muscles.map(muscleLabel).join(" · ")}
                </Text>
              ) : null}

              {isRecovery ? (
                <Text style={styles.recoveryNote}>
                  {exercise.time_minutes ? t("common.minutes", { count: exercise.time_minutes }) : t("session.easyWork")}
                </Text>
              ) : timed ? (
                <View style={styles.timed}>
                  <LogStat
                    label={t("session.min")}
                    value={log.time_minutes}
                    onChange={(value) => patchTimed(exercise.id, "time_minutes", value)}
                    min={EXERCISE_LIMITS.time.min}
                    max={EXERCISE_LIMITS.time.max}
                    placeholder="10"
                  />
                </View>
              ) : (
                <View>
                  <SetLogHeader unit={unit} />
                  {rows.map((row, index) => (
                    <GhostSetRow
                      key={`${exercise.id}-${index}`}
                      index={index}
                      set={row}
                      ghostReps={ghost.reps}
                      ghostWeightKg={ghost.weightKg}
                      unit={unit}
                      unilateral={isUnilateralExercise(exercise.exercise_name)}
                      onChange={(patch) => patchSet(exercise.id, index, patch)}
                      onConfirm={() => logSet(exercise, index)}
                    />
                  ))}
                </View>
              )}
            </View>
          );
        })}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={styles.feel}>
        <Text style={styles.feelLabel}>{t("session.feel")}</Text>
        <View style={styles.feelRow}>
          {FEEL_CHIPS.map((chip) => {
            const selected = feel === chip;
            return (
              <Pressable
                key={chip}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setFeel(chip)}
                style={[styles.feelChip, selected && styles.feelChipOn]}
              >
                <Text style={[styles.feelChipText, selected && styles.feelChipTextOn]}>
                  {t(FEEL_LABEL_KEY[chip])}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder={t("session.optionalNote")}
          placeholderTextColor={ZYNC.ghost}
          selectionColor={ZYNC.orange}
          accessibilityLabel={t("session.feltA11y")}
          style={styles.note}
        />
      </View>

      <GradientButton
        label={isRecovery ? t("session.checkInRestCaps") : t("session.finishCaps")}
        leadingIcon={isRecovery ? "spa-outline" : "flag-checkered"}
        loading={logging}
        onPress={() => void finish()}
        style={{ marginTop: 18 }}
      />
    </View>
  );
}

function toDrafts(workout: WorkoutWithExercises): Record<string, ExerciseLog> {
  return Object.fromEntries(
    workout.exercises.map((exercise) => [exercise.id, toLog(exercise)]),
  );
}

function toSetMap(workout: WorkoutWithExercises): Record<string, SetDraft[]> {
  return Object.fromEntries(
    workout.exercises.map((exercise) => [
      exercise.id,
      emptySets(plannedSetCount(exercise)),
    ]),
  );
}

function toLog(exercise: WorkoutExercise): ExerciseLog {
  return {
    id: exercise.id,
    sets: exercise.sets,
    reps: exercise.reps,
    weight_used: exercise.weight_used,
    time_minutes: exercise.time_minutes,
  };
}

function sanitizeLog(log: ExerciseLog): ExerciseLog {
  return {
    id: log.id,
    sets: clampExerciseValue(log.sets, EXERCISE_LIMITS.sets),
    reps: clampExerciseValue(log.reps, EXERCISE_LIMITS.reps),
    weight_used: clampExerciseValue(log.weight_used, EXERCISE_LIMITS.weight, 1),
    time_minutes: clampExerciseValue(log.time_minutes, EXERCISE_LIMITS.time),
  };
}

const styles = StyleSheet.create({
  canvas: {
    backgroundColor: MERGED.panel,
    borderRadius: MERGED.radius.panel,
    borderWidth: 1,
    borderColor: MERGED.border,
    padding: 14,
    gap: 12,
  },
  chrome: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingBottom: 4,
  },
  chromeCopy: {
    flex: 1,
  },
  chromeTitle: {
    fontFamily: FONTS.clashBold,
    fontSize: 13,
    letterSpacing: 0.6,
    textTransform: "uppercase",
    color: ZYNC.ink,
    fontWeight: "700",
  },
  chromeHint: {
    marginTop: 3,
    fontFamily: FONTS.satoshiMedium,
    fontSize: 11,
    color: ZYNC.ghost,
    fontWeight: "500",
  },
  list: {
    gap: 12,
  },
  exercise: {
    backgroundColor: MERGED.panelRaised,
    borderColor: MERGED.border,
    borderWidth: 1,
    borderRadius: MERGED.radius.chip,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  exerciseName: {
    fontFamily: FONTS.clashBold,
    fontSize: 16,
    letterSpacing: 0.3,
    color: ZYNC.ink,
    fontWeight: "700",
  },
  exerciseMuscles: {
    marginTop: 4,
    fontFamily: FONTS.satoshiMedium,
    fontSize: 11,
    letterSpacing: 0.4,
    color: ZYNC.ghost,
    fontWeight: "500",
    textTransform: "uppercase",
  },
  recoveryNote: {
    marginTop: 8,
    fontFamily: FONTS.satoshiMedium,
    fontSize: 12,
    color: ZYNC.ghost,
    fontWeight: "500",
  },
  timed: {
    marginTop: 10,
    minWidth: 96,
  },
  error: {
    fontFamily: FONTS.satoshiMedium,
    fontSize: 12,
    color: ZYNC.ember,
    fontWeight: "500",
  },
  feel: {
    gap: 8,
  },
  feelLabel: {
    fontFamily: FONTS.clashBold,
    fontSize: 10,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    color: ZYNC.ghost,
    fontWeight: "700",
  },
  feelRow: {
    flexDirection: "row",
    gap: 8,
  },
  feelChip: {
    flex: 1,
    alignItems: "center",
    borderRadius: MERGED.radius.pill,
    borderWidth: 1,
    borderColor: MERGED.border,
    backgroundColor: MERGED.pill,
    paddingVertical: 9,
  },
  feelChipOn: {
    borderColor: ZYNC.orange,
    backgroundColor: "rgba(255,92,0,0.12)",
  },
  feelChipText: {
    fontFamily: FONTS.satoshiMedium,
    fontSize: 11,
    fontWeight: "500",
    color: ZYNC.ghost,
  },
  feelChipTextOn: {
    color: ZYNC.orange,
    fontFamily: FONTS.satoshiBold,
    fontWeight: "700",
  },
  note: {
    borderRadius: MERGED.radius.chip,
    borderWidth: 1,
    borderColor: MERGED.border,
    backgroundColor: MERGED.panelRaised,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: FONTS.satoshiMedium,
    fontSize: 14,
    color: ZYNC.ink,
    fontWeight: "500",
    outlineStyle: "none",
  } as never,
});
