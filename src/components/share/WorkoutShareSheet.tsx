import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ViewShotRef } from "react-native-view-shot";

import { WorkoutShareCard } from "@/components/share/WorkoutShareCard";
import { GradientButton } from "@/components/ui/GradientButton";
import { Text } from "@/components/ui/ScaledText";
import { WEB_FIXED_FILL } from "@/components/ui/webFixedFill";
import { useAuth } from "@/hooks/useAuth";
import { TYPE } from "@/lib/fonts";
import { buildWorkoutShareCard, type ShareSetLike } from "@/lib/shareCard";
import { UI, ZYNC } from "@/lib/theme";
import type { WeightUnit } from "@/lib/units";
import { fetchWorkoutSets } from "@/services/database";
import { readLocalPrefs } from "@/services/localPrefs";
import { shareStoryImage } from "@/services/shareCard";
import type { BiologicalSex, WorkoutSet, WorkoutWithExercises } from "@/types/database";
import { t } from "@/i18n";

export type WorkoutShareSheetProps = {
  visible: boolean;
  workout: WorkoutWithExercises | null;
  title?: string | null;
  history?: readonly WorkoutWithExercises[];
  sets?: readonly ShareSetLike[];
  onClose: () => void;
};

export function WorkoutShareSheet({
  visible,
  workout,
  title,
  history = [],
  sets,
  onClose,
}: WorkoutShareSheetProps) {
  const insets = useSafeAreaInsets();
  const { session, profile } = useAuth();
  const shot = useRef<ViewShotRef>(null);
  const [showWeights, setShowWeights] = useState(true);
  const [unit, setUnit] = useState<WeightUnit>("kg");
  const [loadedSets, setLoadedSets] = useState<ShareSetLike[] | null>(null);
  const [sharing, setSharing] = useState(false);
  const [laidOut, setLaidOut] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setShowWeights(true);
    setLaidOut(false);
    setLoadedSets(sets ? [...sets] : null);
    let live = true;
    const userId = session?.userId;
    if (userId) {
      void readLocalPrefs(userId).then((prefs) => {
        if (live) setUnit(prefs.weightUnit);
      });
    }
    if (!sets && workout) {
      void fetchWorkoutSets(workout.id).then(
        (rows) => {
          if (live) setLoadedSets(rows.map(toShareSet));
        },
        () => {
          if (live) setLoadedSets([]);
        },
      );
    }
    return () => {
      live = false;
    };
  }, [session?.userId, sets, visible, workout]);

  const data = useMemo(() => {
    if (!workout) return null;
    return buildWorkoutShareCard({
      workout,
      title,
      sets: loadedSets ?? sets ?? [],
      priorWorkouts: history.filter((row) => row.id !== workout.id),
      unit,
      showWeights,
    });
  }, [history, loadedSets, sets, showWeights, title, unit, workout]);

  const sex: BiologicalSex | null = profile?.biological_sex ?? null;

  const share = async () => {
    if (sharing || !laidOut) return;
    setSharing(true);
    try {
      const result = await shareStoryImage(shot.current);
      if (result === "unavailable") {
        Alert.alert(
          t("shareStory.shareFailed"),
          Platform.OS === "web" ? t("shareStory.shareWeb") : t("shareStory.shareUnavailable"),
        );
      } else if (result === "failed") {
        Alert.alert(t("shareStory.shareFailed"), t("shareStory.shareUnavailable"));
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <Modal
      visible={visible && workout !== null}
      transparent
      animationType="fade"
      presentationStyle="overFullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={[styles.overlay, { paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 16) }]}>
        <View style={styles.header}>
          <Text style={styles.kicker}>{t("shareStory.sheetTitle")}</Text>
          <Pressable accessibilityRole="button" onPress={onClose} hitSlop={8}>
            <Text style={styles.close}>{t("shareStory.close")}</Text>
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          {data ? (
            <View onLayout={() => setLaidOut(true)} style={styles.preview}>
              <WorkoutShareCard ref={shot} data={data} sex={sex} />
            </View>
          ) : null}

          <View style={styles.toggle}>
            <View style={{ flex: 1 }}>
              <Text style={styles.toggleTitle}>{t("shareStory.showWeights")}</Text>
            </View>
            <Switch
              accessibilityLabel={t("shareStory.showWeights")}
              value={showWeights}
              onValueChange={setShowWeights}
              trackColor={{ false: ZYNC.line, true: "rgba(255,92,0,0.55)" }}
              thumbColor={showWeights ? ZYNC.orange : ZYNC.ghost}
            />
          </View>

          <GradientButton
            label={t("shareStory.shareStories")}
            leadingIcon="share-variant"
            disabled={!laidOut || !data}
            loading={sharing}
            onPress={() => void share()}
            style={{ marginTop: 16, alignSelf: "stretch" }}
          />
        </ScrollView>
      </View>
    </Modal>
  );
}

function toShareSet(row: WorkoutSet): ShareSetLike {
  return {
    workout_exercise_id: row.workout_exercise_id,
    reps: row.reps,
    weight_kg: row.weight_kg,
    set_type: row.set_type,
  };
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(6,7,12,0.92)",
    paddingHorizontal: 20,
    ...WEB_FIXED_FILL,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  kicker: {
    ...TYPE.clash,
    fontSize: 22,
    letterSpacing: 0.2,
    color: ZYNC.ink,
  },
  close: {
    ...TYPE.satoshiBold,
    fontSize: 14,
    color: ZYNC.ghost,
  },
  scroll: {
    paddingBottom: 12,
  },
  preview: {
    width: "100%",
    maxWidth: 360,
    alignSelf: "center",
  },
  toggle: {
    marginTop: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    backgroundColor: ZYNC.surface,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  toggleTitle: {
    ...TYPE.satoshiBold,
    fontSize: 15,
    color: ZYNC.ink,
  },
});
