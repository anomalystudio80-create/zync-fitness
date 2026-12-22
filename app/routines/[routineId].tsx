import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router, useLocalSearchParams, useNavigation } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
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
import { CLASH_TRACKING, TYPE } from "@/lib/fonts";
import { haptics } from "@/lib/haptics";
import {
  addDay,
  addExercise,
  removeDay,
  removeExercise,
  reorderDays,
  reorderExercises,
  replaceRoutine,
  routineDraftFingerprint,
  updateExercise,
  type CustomRoutine,
  type RoutinesState,
} from "@/lib/routines";
import { MERGED } from "@/lib/mergedChrome";
import { UI, ZYNC } from "@/lib/theme";
import { t } from "@/i18n";

export default function RoutineEditorScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { routineId } = useLocalSearchParams<{ routineId: string }>();
  const { profile } = useAuth();
  const { state, access, replaceState, activate } = useRoutines();
  const stored = useMemo(
    () => state.routines.find((row) => row.id === routineId) ?? null,
    [routineId, state.routines],
  );
  const [draft, setDraft] = useState<CustomRoutine | null>(() =>
    stored ? structuredClone(stored) : null,
  );
  const [dayId, setDayId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editExerciseId, setEditExerciseId] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<"clean" | "dirty" | "saving" | "saved">("clean");

  useEffect(() => {
    if (!stored) {
      setDraft(null);
      return;
    }
    if (saveStatus === "dirty" || saveStatus === "saving") return;
    setDraft(structuredClone(stored));
  }, [saveStatus, stored]);

  const dirty = Boolean(
    stored && draft && routineDraftFingerprint(stored) !== routineDraftFingerprint(draft),
  );

  useEffect(() => {
    if (dirty && saveStatus !== "dirty" && saveStatus !== "saving") setSaveStatus("dirty");
    if (!dirty && saveStatus === "dirty") setSaveStatus("clean");
  }, [dirty, saveStatus]);

  useEffect(() => {
    const sub = navigation.addListener("beforeRemove", (event) => {
      if (!dirty || saveStatus === "saving") return;
      event.preventDefault();
      Alert.alert(t("routines.unsavedTitle"), t("routines.unsavedBody"), [
        { text: t("routines.unsavedStay"), style: "cancel" },
        {
          text: t("routines.unsavedLeave"),
          style: "destructive",
          onPress: () => navigation.dispatch(event.data.action),
        },
      ]);
    });
    return sub;
  }, [dirty, navigation, saveStatus]);

  const applyDraft = useCallback((map: (state: RoutinesState) => RoutinesState) => {
    setDraft((current) => {
      if (!current) return current;
      const next = map({
        version: 1,
        routines: [current],
        activeRoutineId: current.id,
      });
      return next.routines[0] ?? current;
    });
    setSaveStatus("dirty");
  }, []);

  const persistDraft = useCallback(async () => {
    if (!draft || !access.canEdit) return false;
    setSaveStatus("saving");
    const payload: CustomRoutine = {
      ...draft,
      name: draft.name.trim() || stored?.name || t("routines.blankName"),
      days: draft.days.map((day, index) => ({
        ...day,
        name: day.name.trim() || t("routines.dayName", { n: index + 1 }),
      })),
    };
    try {
      await replaceState((current) => replaceRoutine(current, payload));
      setDraft(payload);
      setSaveStatus("saved");
      haptics.success();
      return true;
    } catch {
      setSaveStatus("dirty");
      Alert.alert(t("routines.saveFailedRoutine"));
      return false;
    }
  }, [access.canEdit, draft, replaceState, stored?.name]);

  if (!stored || !draft) {
    return (
      <Screen>
        <View style={styles.pad}>
          <Body>{t("routines.empty")}</Body>
          <GradientButton label="OK" style={{ marginTop: 16 }} onPress={() => router.back()} />
        </View>
      </Screen>
    );
  }

  const activeDay = draft.days.find((day) => day.id === (dayId ?? draft.days[0]?.id)) ?? draft.days[0]!;
  const editing = editExerciseId
    ? activeDay.exercises.find((exercise) => exercise.id === editExerciseId)
    : null;
  const saveLabel =
    saveStatus === "saving"
      ? t("routines.savingChanges")
      : saveStatus === "saved" && !dirty
        ? t("routines.savedChanges")
        : t("routines.saveChanges");

  return (
    <Screen edges={{ bottom: false }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + (access.canEdit ? 148 : 28) }}
        testID="routine-editor"
      >
        <View style={styles.pad}>
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}>
            <MaterialCommunityIcons name="chevron-left" size={28} color={ZYNC.ink} />
          </Pressable>
          <PageHeader title={t("routines.editorTitle")} />
          {!access.canEdit ? <Body style={styles.readOnly}>{t("routines.readOnly")}</Body> : null}
          <Body style={styles.coach}>{t("routines.coachRespect")}</Body>

          <Label style={{ marginTop: 16 }}>{t("routines.rename")}</Label>
          <TextInput
            value={draft.name}
            editable={access.canEdit}
            onChangeText={(text) => {
              setDraft((current) => (current ? { ...current, name: text } : current));
              setSaveStatus("dirty");
            }}
            style={styles.nameInput}
          />

          <View style={styles.dayTabs}>
            {draft.days.map((day, index) => (
              <View key={day.id} style={styles.dayTabWrap}>
                <Pressable
                  onPress={() => setDayId(day.id)}
                  style={[styles.dayTab, activeDay.id === day.id && styles.dayTabOn]}
                >
                  <Text style={[styles.dayTabText, activeDay.id === day.id && styles.dayTabTextOn]}>{day.name}</Text>
                </Pressable>
                {access.canEdit && activeDay.id === day.id && draft.days.length > 1 ? (
                  <View style={styles.dayReorder}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("routines.moveDayUp")}
                      disabled={index === 0}
                      onPress={() =>
                        applyDraft((current) => reorderDays(current, draft.id, index, Math.max(0, index - 1)))
                      }
                    >
                      <MaterialCommunityIcons
                        name="chevron-up"
                        size={20}
                        color={index === 0 ? ZYNC.line : ZYNC.ghost}
                      />
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("routines.moveDayDown")}
                      disabled={index === draft.days.length - 1}
                      onPress={() =>
                        applyDraft((current) =>
                          reorderDays(current, draft.id, index, Math.min(draft.days.length - 1, index + 1)),
                        )
                      }
                    >
                      <MaterialCommunityIcons
                        name="chevron-down"
                        size={20}
                        color={index === draft.days.length - 1 ? ZYNC.line : ZYNC.ghost}
                      />
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ))}
          </View>

          <GlowCard style={{ marginTop: 14 }} contentStyle={{ padding: 14 }}>
            <View testID="routine-day-card">
            {access.canEdit ? (
              <>
                <Label>{t("routines.renameDay")}</Label>
                <TextInput
                  value={activeDay.name}
                  accessibilityLabel={t("routines.renameDay")}
                  onChangeText={(text) => {
                    setDraft((current) => {
                      if (!current) return current;
                      return {
                        ...current,
                        days: current.days.map((day) =>
                          day.id === activeDay.id ? { ...day, name: text } : day,
                        ),
                      };
                    });
                    setSaveStatus("dirty");
                  }}
                  style={styles.dayNameInput}
                />
              </>
            ) : (
              <Text style={styles.dayTitle}>{activeDay.name}</Text>
            )}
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
                        applyDraft((current) =>
                          reorderExercises(current, draft.id, activeDay.id, index, Math.max(0, index - 1)),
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
                        applyDraft((current) => removeExercise(current, draft.id, activeDay.id, exercise.id))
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
                onPress={() => applyDraft((current) => addDay(current, draft.id))}
              />
              {draft.days.length > 1 ? (
                <Pressable
                  style={styles.removeDay}
                  onPress={() => applyDraft((current) => removeDay(current, draft.id, activeDay.id))}
                >
                  <Text style={styles.removeDayText}>{t("routines.delete")} — {activeDay.name}</Text>
                </Pressable>
              ) : null}
              <GradientButton
                label={
                  state.activeRoutineId === draft.id ? t("routines.clearActive") : t("routines.setActive")
                }
                variant="glass"
                style={{ marginTop: 18 }}
                onPress={() =>
                  void (async () => {
                    if (dirty) {
                      const ok = await persistDraft();
                      if (!ok) return;
                    }
                    await activate(state.activeRoutineId === draft.id ? null : draft.id);
                    Alert.alert(t("routines.active"));
                  })()
                }
              />
            </>
          ) : null}
        </View>
      </ScrollView>

      {access.canEdit ? (
        <View style={[styles.saveBar, { paddingBottom: insets.bottom + 12 }]} testID="routine-save-bar">
          {saveStatus === "saved" && !dirty ? (
            <View style={styles.savedBanner} testID="routine-saved-banner">
              <MaterialCommunityIcons name="check-circle-outline" size={18} color={ZYNC.steel} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.savedTitle}>{t("routines.savedChanges")}</Text>
                <Text style={styles.savedHint}>{t("routines.savedHint")}</Text>
              </View>
            </View>
          ) : dirty ? (
            <Text style={styles.dirtyHint} testID="routine-dirty-hint">
              {t("routines.saveChanges")}
            </Text>
          ) : null}
          <GradientButton
            label={saveLabel}
            accessibilityLabel={t("routines.saveRoutine")}
            loading={saveStatus === "saving"}
            disabled={saveStatus === "saving"}
            variant={saveStatus === "saved" && !dirty ? "glass" : "primary"}
            onPress={() => void persistDraft()}
          />
        </View>
      ) : null}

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
                primaryMuscle: editing.primaryMuscle,
              }
            : null
        }
        onClose={() => setSheetOpen(false)}
        onSave={(values) => {
          applyDraft((current) => {
            if (editExerciseId) {
              return updateExercise(current, draft.id, activeDay.id, editExerciseId, values);
            }
            return addExercise(current, draft.id, activeDay.id, values);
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
    letterSpacing: CLASH_TRACKING.headline,
  },
  dayTabs: { marginTop: 16, flexDirection: "row", flexWrap: "wrap", gap: 8 },
  dayTabWrap: { flexDirection: "row", alignItems: "center", gap: 4 },
  dayReorder: { flexDirection: "row", alignItems: "center" },
  dayNameInput: {
    ...TYPE.clash,
    marginTop: 8,
    marginBottom: 4,
    borderRadius: MERGED.radius.chip,
    borderWidth: 1,
    borderColor: MERGED.border,
    backgroundColor: MERGED.panel,
    color: ZYNC.ink,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 20,
    letterSpacing: CLASH_TRACKING.headline,
  },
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
  dayTitle: { ...TYPE.clash, fontSize: 22, color: ZYNC.ink, letterSpacing: CLASH_TRACKING.headline },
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
  saveBar: {
    paddingHorizontal: 20,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: MERGED.border,
    backgroundColor: ZYNC.obsidian,
    gap: 10,
  },
  savedBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: MERGED.radius.chip,
    borderWidth: 1,
    borderColor: "rgba(10,132,255,0.35)",
    backgroundColor: "rgba(10,132,255,0.12)",
  },
  savedTitle: { ...TYPE.satoshiBold, fontSize: 14, color: ZYNC.ink },
  savedHint: { ...TYPE.satoshi, marginTop: 2, fontSize: 12, lineHeight: 16, color: ZYNC.ghost },
  dirtyHint: { ...TYPE.satoshiBold, fontSize: 13, color: ZYNC.orange },
});
