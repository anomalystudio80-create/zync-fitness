import { useEffect, useMemo, useState } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text, TextInput } from "@/components/ui/ScaledText";
import { GradientButton } from "@/components/ui/GradientButton";
import { SheetChrome } from "@/components/ui/SheetChrome";
import { InlineError } from "@/components/ui/StateViews";
import { Body, Label } from "@/components/ui/Typography";
import { TYPE } from "@/lib/fonts";
import {
  CUSTOM_PRIMARY_MUSCLES,
  isCustomPrimaryMuscle,
  isKnownCatalogName,
} from "@/lib/muscleIntelligence";
import {
  LIBRARY_MUSCLE_FILTERS,
  libraryForEquipment,
  libraryLiftName,
  liftMatchesMuscleFilter,
  liftMatchesQuery,
  parseExerciseDraft,
  type ExerciseDraftError,
  type ExerciseDraftErrorField,
  type ExerciseDraftValues,
  type LibraryLift,
  type LibraryMuscleFilterId,
} from "@/lib/routines";
import { MERGED } from "@/lib/mergedChrome";
import { UI, ZYNC } from "@/lib/theme";
import type { MuscleGroup } from "@/lib/muscles";
import type { Equipment } from "@/types/database";
import { t } from "@/i18n";

export type { ExerciseDraftValues };

function fieldError(errors: ExerciseDraftError[], field: ExerciseDraftErrorField): string | undefined {
  const hit = errors.find((error) => error.field === field);
  return hit ? t(hit.messageKey) : undefined;
}

function showCustomPrimaryPicker(name: string): boolean {
  return name.trim().length > 0 && !isKnownCatalogName(name);
}

function initialPrimary(initial?: Partial<ExerciseDraftValues> | null): MuscleGroup | null {
  const pinned = initial?.primaryMuscle;
  if (pinned && isCustomPrimaryMuscle(pinned)) return pinned;
  const first = initial?.target_muscles?.[0];
  if (first && isCustomPrimaryMuscle(first) && initial?.name && showCustomPrimaryPicker(initial.name)) {
    return first;
  }
  return null;
}

export function ExerciseEditorSheet({
  open,
  equipment,
  initial,
  onClose,
  onSave,
}: {
  open: boolean;
  equipment?: Equipment[];
  initial?: Partial<ExerciseDraftValues> | null;
  onClose: () => void;
  onSave: (values: ExerciseDraftValues) => void | Promise<void>;
}) {
  const insets = useSafeAreaInsets();
  const library = useMemo(() => libraryForEquipment(equipment), [equipment]);
  const [query, setQuery] = useState("");
  const [muscleFilter, setMuscleFilter] = useState<LibraryMuscleFilterId>("all");
  const [name, setName] = useState("");
  const [sets, setSets] = useState("3");
  const [reps, setReps] = useState("8-12");
  const [rest, setRest] = useState("90");
  const [rpe, setRpe] = useState("");
  const [weight, setWeight] = useState("");
  const [muscles, setMuscles] = useState<LibraryLift["target_muscles"]>([]);
  const [primaryMuscle, setPrimaryMuscle] = useState<MuscleGroup | null>(null);
  const [errors, setErrors] = useState<ExerciseDraftError[]>([]);
  const [saving, setSaving] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(initial?.name ?? "");
    setSets(String(initial?.sets ?? 3));
    setReps(initial?.reps ?? "8-12");
    setRest(String(initial?.restSeconds ?? 90));
    setRpe(initial?.rpe != null ? String(initial.rpe) : "");
    setWeight(initial?.weightKg != null ? String(initial.weightKg) : "");
    setMuscles(initial?.target_muscles ? [...initial.target_muscles] : []);
    setPrimaryMuscle(initialPrimary(initial));
    setQuery("");
    setMuscleFilter("all");
    setErrors([]);
    setSaving(false);
    // Snapshot fields when the sheet opens; later parent rerenders must not wipe typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const show = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hide = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const clearField = (field: ExerciseDraftErrorField) => {
    setErrors((current) => current.filter((error) => error.field !== field && error.field !== "form"));
  };

  const pick = (lift: LibraryLift) => {
    setName(libraryLiftName(lift));
    setSets(String(lift.defaultSets));
    setReps(lift.defaultReps);
    setMuscles([...lift.target_muscles]);
    setPrimaryMuscle(null);
    setErrors([]);
    Keyboard.dismiss();
  };

  const save = async () => {
    const catalog = isKnownCatalogName(name);
    const parsed = parseExerciseDraft({
      name,
      sets,
      reps,
      restSeconds: rest,
      rpe,
      weightKg: weight,
      target_muscles: catalog ? muscles : primaryMuscle ? [primaryMuscle] : [],
      primaryMuscle: catalog ? null : primaryMuscle,
    });
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    setSaving(true);
    setErrors([]);
    try {
      await onSave(parsed.values);
    } catch {
      setErrors([{ field: "form", messageKey: "routines.err.saveFailed" }]);
    } finally {
      setSaving(false);
    }
  };

  const visibleLibrary = useMemo(() => {
    return library.filter(
      (lift) =>
        liftMatchesMuscleFilter(lift, muscleFilter) &&
        liftMatchesQuery(lift, query, (muscle) => t(`labels.muscle.${muscle}`)),
    );
  }, [library, muscleFilter, query]);

  const formError = fieldError(errors, "form");

  return (
    <Modal
      visible={open}
      animationType="slide"
      transparent
      presentationStyle="overFullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <SheetChrome
          dismissLabel={t("readiness.dismiss")}
          onDismiss={onClose}
          bottomInset={insets.bottom}
          style={styles.sheet}
        >
          {/* Inputs scroll inside the sheet so the iOS keyboard never covers them or Guardar. */}
          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            showsVerticalScrollIndicator={false}
            testID="exercise-editor-scroll"
          >
            <View
              style={keyboardVisible ? styles.libraryCollapsed : null}
              pointerEvents={keyboardVisible ? "none" : "auto"}
            >
              <Text style={styles.title}>{t("routines.library")}</Text>
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder={t("routines.librarySearch")}
                placeholderTextColor={UI.muted}
                autoCorrect={false}
                autoCapitalize="none"
                testID="exercise-library-search"
                style={styles.search}
              />
              <ScrollView
                horizontal
                nestedScrollEnabled
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterRow}
                keyboardShouldPersistTaps="handled"
                testID="exercise-library-filters"
              >
                {LIBRARY_MUSCLE_FILTERS.map((filter) => {
                  const selected = muscleFilter === filter.id;
                  return (
                    <Pressable
                      key={filter.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => setMuscleFilter(filter.id)}
                      style={[styles.filterChip, selected ? styles.filterChipOn : null]}
                      testID={`exercise-library-filter-${filter.id}`}
                    >
                      <Text style={[styles.filterChipText, selected ? styles.filterChipTextOn : null]}>
                        {t(`routines.libraryFilter.${filter.id}`)}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
              <ScrollView
                style={styles.library}
                nestedScrollEnabled
                keyboardShouldPersistTaps="handled"
                testID="exercise-library"
              >
                {visibleLibrary.map((lift) => (
                  <Pressable key={lift.id} onPress={() => pick(lift)} style={styles.liftRow}>
                    <Text style={styles.liftName}>{libraryLiftName(lift)}</Text>
                    <Body style={styles.liftMeta}>
                      {lift.target_muscles.map((muscle) => t(`labels.muscle.${muscle}`)).join(" · ")}
                    </Body>
                  </Pressable>
                ))}
                {visibleLibrary.length === 0 ? (
                  <Body style={styles.libraryEmpty}>{t("routines.libraryEmpty")}</Body>
                ) : null}
              </ScrollView>
            </View>

            <Label style={{ marginTop: keyboardVisible ? 0 : 14 }}>{t("routines.addExercise")}</Label>
            <Field
              label={t("routines.exerciseName")}
              value={name}
              onChangeText={(value) => {
                setName(value);
                clearField("name");
              }}
              error={fieldError(errors, "name")}
              testID="exercise-name"
            />
            {showCustomPrimaryPicker(name) ? (
              <View style={styles.primaryBlock} testID="exercise-primary-muscle-picker">
                <Label style={{ marginBottom: 6 }}>{t("routines.primaryMuscle")}</Label>
                <Body style={styles.primaryHint}>{t("routines.primaryMuscleHint")}</Body>
                <View style={styles.primaryWrap}>
                  {CUSTOM_PRIMARY_MUSCLES.map((muscle) => {
                    const selected = primaryMuscle === muscle;
                    return (
                      <Pressable
                        key={muscle}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => setPrimaryMuscle(muscle)}
                        style={[styles.primaryChip, selected ? styles.primaryChipOn : null]}
                        testID={`exercise-primary-muscle-${muscle}`}
                      >
                        <Text style={[styles.primaryChipText, selected ? styles.primaryChipTextOn : null]}>
                          {t(`labels.muscle.${muscle}`)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}
            <View style={styles.row}>
              <Field
                label={t("routines.sets")}
                value={sets}
                onChangeText={(value) => {
                  setSets(value);
                  clearField("sets");
                }}
                keyboardType="number-pad"
                error={fieldError(errors, "sets")}
                style={{ flex: 1 }}
              />
              <Field
                label={t("routines.reps")}
                value={reps}
                onChangeText={setReps}
                style={{ flex: 1 }}
              />
            </View>
            <View style={styles.row}>
              <Field
                label={t("routines.rest")}
                value={rest}
                onChangeText={(value) => {
                  setRest(value);
                  clearField("restSeconds");
                }}
                keyboardType="number-pad"
                error={fieldError(errors, "restSeconds")}
                style={{ flex: 1 }}
              />
              <Field
                label={t("routines.rpe")}
                value={rpe}
                onChangeText={(value) => {
                  setRpe(value);
                  clearField("rpe");
                }}
                keyboardType="decimal-pad"
                placeholder={t("routines.rpePlaceholder")}
                error={fieldError(errors, "rpe")}
                style={{ flex: 1 }}
                testID="exercise-rpe"
              />
              <Field
                label={t("routines.weight")}
                value={weight}
                onChangeText={(value) => {
                  setWeight(value);
                  clearField("weightKg");
                }}
                keyboardType="decimal-pad"
                error={fieldError(errors, "weightKg")}
                style={{ flex: 1 }}
              />
            </View>
          </ScrollView>

          {formError ? <InlineError message={formError} style={{ marginTop: 12 }} /> : null}
          <GradientButton
            label={t("routines.saveExercise")}
            style={{ marginTop: 16 }}
            loading={saving}
            onPress={() => void save()}
            accessibilityLabel={t("routines.saveExercise")}
          />
        </SheetChrome>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Field({
  label,
  value,
  onChangeText,
  keyboardType,
  placeholder,
  error,
  style,
  testID,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  keyboardType?: "number-pad" | "decimal-pad";
  placeholder?: string;
  error?: string;
  style?: object;
  testID?: string;
}) {
  return (
    <View style={[{ marginTop: 10 }, style]}>
      <Label style={{ marginBottom: 6 }}>{label}</Label>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        keyboardType={keyboardType}
        placeholder={placeholder}
        placeholderTextColor={UI.muted}
        testID={testID}
        style={[styles.input, error ? styles.inputError : null]}
      />
      {error ? <InlineError message={error} style={{ marginTop: 8 }} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  sheet: {
    // Leaves the status bar and a sliver of backdrop visible with the keyboard up.
    maxHeight: "92%",
    overflow: "hidden",
  },
  body: {
    flexGrow: 0,
    flexShrink: 1,
  },
  bodyContent: { paddingBottom: 4 },
  library: { maxHeight: 220 },
  search: {
    ...TYPE.satoshi,
    borderRadius: MERGED.radius.chip,
    borderWidth: 1,
    borderColor: MERGED.border,
    backgroundColor: MERGED.panel,
    color: ZYNC.ink,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    marginBottom: 8,
  },
  filterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingBottom: 8,
  },
  filterChip: {
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: MERGED.border,
    backgroundColor: MERGED.panel,
    alignItems: "center",
    justifyContent: "center",
  },
  filterChipOn: {
    borderColor: ZYNC.orange,
    backgroundColor: UI.orangeTint,
  },
  filterChipText: {
    ...TYPE.satoshiBold,
    fontSize: 12,
    color: ZYNC.ghost,
  },
  filterChipTextOn: {
    color: UI.peach,
  },
  libraryEmpty: { marginTop: 8, fontSize: 13, color: ZYNC.ghost },
  libraryCollapsed: { height: 0, overflow: "hidden", marginBottom: 0, opacity: 0 },
  title: { ...TYPE.clash, fontSize: 22, color: ZYNC.ink, marginBottom: 10 },
  liftRow: {
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: MERGED.border,
  },
  liftName: { ...TYPE.satoshiBold, fontSize: 14, color: ZYNC.ink },
  liftMeta: { marginTop: 2, fontSize: 12, color: ZYNC.ghost },
  row: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  input: {
    ...TYPE.satoshi,
    borderRadius: MERGED.radius.chip,
    borderWidth: 1,
    borderColor: MERGED.border,
    backgroundColor: MERGED.panel,
    color: ZYNC.ink,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  inputError: {
    borderColor: ZYNC.ember,
  },
  primaryBlock: { marginTop: 10 },
  primaryHint: { marginBottom: 8, fontSize: 12, color: ZYNC.ghost },
  primaryWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  primaryChip: {
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: MERGED.border,
    backgroundColor: MERGED.panel,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryChipOn: {
    borderColor: ZYNC.orange,
    backgroundColor: UI.orangeTint,
  },
  primaryChipText: {
    ...TYPE.satoshiBold,
    fontSize: 12,
    color: ZYNC.ghost,
  },
  primaryChipTextOn: {
    color: UI.peach,
  },
});
