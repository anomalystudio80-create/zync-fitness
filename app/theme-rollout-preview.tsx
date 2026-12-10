/**
 * Unauthenticated preview for v5 split-theme rollout screenshots.
 * ?screen=preworkout|workout|complete  &kind=phul|full_body
 */
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";

import { PreWorkoutSheet } from "@/components/session/PreWorkoutSheet";
import { WorkoutCompleteModal, type WorkoutCompleteInfo } from "@/components/session/WorkoutCompleteModal";
import { WorkoutPlayer } from "@/components/session/WorkoutPlayer";
import { ForceSplitTheme } from "@/hooks/SplitThemeProvider";
import { setLanguage } from "@/i18n";
import type { FlexCardData } from "@/lib/flexCard";
import { isSplitKind, type SplitKind } from "@/lib/routines";
import type { SplitThemeId } from "@/lib/splitTheme";
import { ZYNC } from "@/lib/theme";
import type { WorkoutExercise, WorkoutWithExercises } from "@/types/database";

function param(value: string | string[] | undefined, fallback: string): string {
  if (Array.isArray(value)) return value[0] ?? fallback;
  return value ?? fallback;
}

function lift(partial: Partial<WorkoutExercise> & Pick<WorkoutExercise, "id" | "exercise_name">): WorkoutExercise {
  return {
    workout_id: "preview-wo",
    sets: 3,
    reps: 10,
    weight_used: 40,
    time_minutes: null,
    target_muscles: ["chest"],
    position: 0,
    ...partial,
  };
}

const PREVIEW_WORKOUT: WorkoutWithExercises = {
  id: "preview-wo",
  user_id: "preview",
  type: "Workout",
  status: "Pending",
  date: "2026-12-10",
  user_feedback: null,
  created_at: "2026-12-10T12:00:00Z",
  exercises: [
    lift({ id: "e1", exercise_name: "Press banca", position: 0, sets: 4, reps: 8, weight_used: 60 }),
    lift({ id: "e2", exercise_name: "Remo con barra", position: 1, sets: 3, reps: 10, weight_used: 50 }),
    lift({ id: "e3", exercise_name: "Press militar", position: 2, sets: 3, reps: 10, weight_used: 30 }),
  ],
};

const FLEX: FlexCardData = {
  title: "Power Upper",
  volumeKg: 4200,
  durationMin: 48,
  streak: 6,
  readinessBefore: 72,
  readinessAfter: 58,
  frontMuscles: ["chest", "shoulders"],
  backMuscles: ["lats"],
  insight: "Subiste carga en press banca.",
  isRecovery: false,
  recapLines: ["Serie estrella: press banca 4×8", "Descanso promedio 90s"],
};

const COMPLETE_INFO: WorkoutCompleteInfo = {
  name: "Power Upper",
  kcal: 312,
  exerciseCount: 3,
};

export default function ThemeRolloutPreviewScreen() {
  const params = useLocalSearchParams<{ screen?: string; kind?: string }>();
  const [ready, setReady] = useState(false);
  const screen = param(params.screen, "preworkout");
  const kindParam = param(params.kind, "phul");
  const themeId: SplitThemeId = isSplitKind(kindParam) ? (kindParam as SplitKind) : "phul";
  const title = themeId === "full_body" ? "Full Body A" : "Power Upper";

  useEffect(() => {
    void setLanguage("es").then(() => setReady(true));
  }, []);

  const body = useMemo(() => {
    if (!ready) return null;
    if (screen === "workout") {
      return (
        <WorkoutPlayer
          workout={PREVIEW_WORKOUT}
          title={title}
          visible
          logging={false}
          onMinimize={() => undefined}
          onFinish={() => undefined}
        />
      );
    }
    if (screen === "complete") {
      return <WorkoutCompleteModal data={FLEX} info={COMPLETE_INFO} onClose={() => undefined} />;
    }
    return (
      <PreWorkoutSheet
        visible
        workout={PREVIEW_WORKOUT}
        title={title}
        minutes={45}
        seed="2026-12-10"
        onClose={() => undefined}
        onReady={() => undefined}
        onCoach={() => undefined}
      />
    );
  }, [ready, screen, title]);

  if (!ready) return <View style={styles.root} testID="theme-rollout-preview" />;

  return (
    <View style={styles.root} testID="theme-rollout-preview">
      <ForceSplitTheme id={themeId}>{body}</ForceSplitTheme>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ZYNC.obsidian },
});
