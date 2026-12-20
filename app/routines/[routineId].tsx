import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ExerciseEditorSheet } from "@/components/routines/ExerciseEditorSheet";
import { Text, TextInput } from "@/components/ui/ScaledText";
import { GlowCard } from "@/components/ui/GlowCard";
import { GradientButton } from "@/components/ui/GradientButton";
import { PageHeader } from "@/components/ui/SectionHeading";
import { Screen } from "@/components/ui/Screen";
import { Body, Label } from "@/components/ui/Typography";
import { useAuth } from "@/hooks/useAuth";
import { useRoutines } from "@/hooks/RoutinesProvider";
import { TYPE } from "@/lib/fonts";
import {
  addDay,
  addExercise,
  removeDay,
  removeExercise,
  renameRoutine,
  reorderExercises,
  updateExercise,
} from "@/lib/routines";
import { MERGED } from "@/lib/mergedChrome";
import { UI, ZYNC } from "@/lib/theme";
import { t } from "@/i18n";

export default function RoutineEditorScreen() {
  const insets = useSafeAreaInsets();
  const { routineId } = useLocalSearchParams<{ routineId: string }>();
  const { profile } = useAuth();
  const { state, access, replaceState, activate } = useRoutines();
  const routine = useMemo(
    () => state.routines.find((row) => row.id === routineId) ?? null,
    [routineId, state.routines],
  );
  const [dayId, setDayId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editExerciseId, setEditExerciseId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState<string | null>(null);

  if (!routine) {
    return (
      <Screen>
        <View style={styles.pad}>
          <Body>{t("routines.empty")}</Body>
          <GradientButton label="OK" style={{ marginTop: 16 }} onPress={() => router.back()} />
        </View>
      </Screen>
    );
  }

  const activeDay = routine.days.find((day) => day.id === (dayId ?? routine.days[0]?.id)) ?? routine.days[0]!;
  const editing = editExerciseId
    ? activeDay.exercises.find((exercise) => exercise.id === editExerciseId)
    : null;

  return (
    <Screen edges={{ bottom: false }}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 28 }} testID="routine-editor">
        <View style={styles.pad}>
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}>
            <MaterialCommunityIcons name="chevron-left" size={28} color={ZYNC.ink} />
          </Pressable>
          <PageHeader title={t("routines.editorTitle")} />
          {!access.canEdit ? <Body style={styles.readOnly}>{t("routines.readOnly")}</Body> : null}
          <Body style={styles.coach}>{t("routines.coachRespect")}</Body>

          <Label style={{ marginTop: 16 }}>{t("routines.rename")}</Label>
          <TextInput
            value={nameDraft ?? routine.name}
            editable={access.canEdit}
            onChangeText={setNameDraft}
            onEndEditing={() => {
              if (!access.canEdit || nameDraft == null) return;
              void replaceState((current) => renameRoutine(current, routine.id, nameDraft));
              setNameDraft(null);
            }}
            style={styles.nameInput}
          />

          <View style={styles.dayTabs}>
            {routine.days.map((day) => (
              <Pressable
                key={day.id}
                onPress={() => setDayId(day.id)}
                style={[styles.dayTab, activeDay.id === day.id && styles.dayTabOn]}
              >
                <Text style={[styles.dayTabText, activeDay.id === day.id && styles.dayTabTextOn]}>{day.name}</Text>
              </Pressable>
            ))}
          </View>

          <GlowCard style={{ marginTop: 14 }} contentStyle={{ padding: 14 }}>
            <View testID="routine-day-card">
            <Text style={styles.dayTitle}>{activeDay.name}</Text>
            <Body style={styles.dayFocus}>{activeDay.focus || " "}</Body>
            {activeDay.exercises.map((exercise, index) => (
              <View key={exercise.id} style={styles.exRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.exName}>{exercise.name}</Text>
                  <Body style={styles.exMeta}>
                    {exercise.sets} × {exercise.reps}
                    {exercise.restSeconds ? ` · ${exercise.restSeconds}s` : ""}
                  </Body>
                </View>
                {access.canEdit ? (
                  <View style={styles.exActions}>
                    <Pressable
                      accessibilityLabel="up"
                      onPress={() =>
                        void replaceState((current) =>
                          reorderExercises(current, routine.id, activeDay.id, index, Math.max(0, index - 1)),
                        )
                      }
                    >
                      <MaterialCommunityIcons name="chevron-up" size={22} color={ZYNC.ghost} />
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        setEditExerciseId(exercise.id);
                        setSheetOpen(true);
                      }}
                    >
                      <MaterialCommunityIcons name="pencil-outline" size={20} color={ZYNC.steel} />
                    </Pressable>
                    <Pressable
                      onPress={() =>
                        void replaceState((current) => removeExercise(current, routine.id, activeDay.id, exercise.id))
                      }
                    >
                      <MaterialCommunityIcons name="close" size={20} color={ZYNC.ember} />
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ))}
            </View>
          </GlowCard>

          {access.canEdit ? (
            <>
              <GradientButton
                label={t("routines.addExercise")}
                style={{ marginTop: 14 }}
                onPress={() => {
                  setEditExerciseId(null);
                  setSheetOpen(true);
                }}
              />
              <GradientButton
                label={t("routines.addDay")}
                variant="glass"
                style={{ marginTop: 10 }}
                onPress={() => void replaceState((current) => addDay(current, routine.id))}
              />
              {routine.days.length > 1 ? (
                <Pressable
                  style={styles.removeDay}
                  onPress={() => void replaceState((current) => removeDay(current, routine.id, activeDay.id))}
                >
                  <Text style={styles.removeDayText}>{t("routines.delete")} — {activeDay.name}</Text>
                </Pressable>
              ) : null}
              <GradientButton
                label={
                  state.activeRoutineId === routine.id ? t("routines.clearActive") : t("routines.setActive")
                }
                variant="glass"
                style={{ marginTop: 18 }}
                onPress={() =>
                  void activate(state.activeRoutineId === routine.id ? null : routine.id).then(() =>
                    Alert.alert(t("routines.active")),
                  )
                }
              />
            </>
          ) : null}
        </View>
      </ScrollView>

      <ExerciseEditorSheet
        open={sheetOpen}
        equipment={profile?.equipment}
        initial={
          editing
            ? {
                name: editing.name,
                sets: editing.sets,
                reps: editing.reps,
                restSeconds: editing.restSeconds,
                rpe: editing.rpe,
                weightKg: editing.weightKg,
                target_muscles: editing.target_muscles,
              }
            : null
        }
        onClose={() => setSheetOpen(false)}
        onSave={async (values) => {
          await replaceState((current) => {
            if (editExerciseId) {
              return updateExercise(current, routine.id, activeDay.id, editExerciseId, values);
            }
            return addExercise(current, routine.id, activeDay.id, values);
          });
          setSheetOpen(false);
          setEditExerciseId(null);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 20, paddingTop: 8 },
  back: { alignSelf: "flex-start", marginBottom: 4, marginLeft: -8 },
  readOnly: { marginTop: 8, color: ZYNC.ghost, fontSize: 13 },
  coach: { marginTop: 8, color: ZYNC.ghost, fontSize: 13, lineHeight: 18 },
  nameInput: {
    ...TYPE.clash,
    marginTop: 8,
    borderRadius: MERGED.radius.chip,
    borderWidth: 1,
    borderColor: MERGED.border,
    backgroundColor: MERGED.panel,
    color: ZYNC.ink,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 22,
  },
  dayTabs: { marginTop: 16, flexDirection: "row", flexWrap: "wrap", gap: 8 },
  dayTab: {
    borderRadius: MERGED.radius.pill,
    borderWidth: 1,
    borderColor: MERGED.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: MERGED.pill,
  },
  dayTabOn: { borderColor: ZYNC.orange, backgroundColor: UI.orangeTint },
  dayTabText: { ...TYPE.satoshiBold, fontSize: 13, color: ZYNC.ghost },
  dayTabTextOn: { color: ZYNC.ink },
  dayTitle: { ...TYPE.clash, fontSize: 22, color: ZYNC.ink },
  dayFocus: { marginTop: 4, color: ZYNC.ghost, marginBottom: 10 },
  exRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: MERGED.border,
  },
  exName: { ...TYPE.satoshiBold, fontSize: 15, color: ZYNC.ink },
  exMeta: { marginTop: 2, fontSize: 12, color: ZYNC.ghost },
  exActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  removeDay: { marginTop: 14, alignItems: "center" },
  removeDayText: { ...TYPE.satoshiBold, color: ZYNC.ember, fontSize: 13 },
});
