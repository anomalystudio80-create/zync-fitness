import { useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text, TextInput } from "@/components/ui/ScaledText";
import { GradientButton } from "@/components/ui/GradientButton";
import { SheetChrome } from "@/components/ui/SheetChrome";
import { Body, Label } from "@/components/ui/Typography";
import { TYPE } from "@/lib/fonts";
import { libraryForEquipment, libraryLiftName, type LibraryLift } from "@/lib/routines";
import { MERGED } from "@/lib/mergedChrome";
import { UI, ZYNC } from "@/lib/theme";
import type { Equipment } from "@/types/database";
import { t } from "@/i18n";

export type ExerciseDraftValues = {
  name: string;
  sets: number;
  reps: string;
  restSeconds: number;
  rpe: number | null;
  weightKg: number | null;
  target_muscles: LibraryLift["target_muscles"];
};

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
  onSave: (values: ExerciseDraftValues) => void;
}) {
  const insets = useSafeAreaInsets();
  const library = useMemo(() => libraryForEquipment(equipment), [equipment]);
  const [name, setName] = useState(initial?.name ?? "");
  const [sets, setSets] = useState(String(initial?.sets ?? 3));
  const [reps, setReps] = useState(initial?.reps ?? "8-12");
  const [rest, setRest] = useState(String(initial?.restSeconds ?? 90));
  const [rpe, setRpe] = useState(initial?.rpe != null ? String(initial.rpe) : "");
  const [weight, setWeight] = useState(initial?.weightKg != null ? String(initial.weightKg) : "");
  const [muscles, setMuscles] = useState(initial?.target_muscles ?? ([] as LibraryLift["target_muscles"]));

  const pick = (lift: LibraryLift) => {
    setName(libraryLiftName(lift));
    setSets(String(lift.defaultSets));
    setReps(lift.defaultReps);
    setMuscles([...lift.target_muscles]);
  };

  const save = () => {
    if (!name.trim() || muscles.length === 0) return;
    onSave({
      name: name.trim(),
      sets: Math.max(1, Number.parseInt(sets, 10) || 3),
      reps: reps.trim() || "8-12",
      restSeconds: Math.max(0, Number.parseInt(rest, 10) || 90),
      rpe: rpe ? Number.parseFloat(rpe) : null,
      weightKg: weight ? Number.parseFloat(weight) : null,
      target_muscles: muscles,
    });
  };

  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={onClose}>
      <SheetChrome dismissLabel={t("readiness.dismiss")} onDismiss={onClose} bottomInset={insets.bottom}>
        <Text style={styles.title}>{t("routines.library")}</Text>
        <ScrollView style={{ maxHeight: 180 }} testID="exercise-library">
          {library.slice(0, 24).map((lift) => (
            <Pressable key={lift.id} onPress={() => pick(lift)} style={styles.liftRow}>
              <Text style={styles.liftName}>{libraryLiftName(lift)}</Text>
              <Body style={styles.liftMeta}>
                {lift.target_muscles.map((muscle) => t(`labels.muscle.${muscle}`)).join(" · ")}
              </Body>
            </Pressable>
          ))}
        </ScrollView>

        <Label style={{ marginTop: 14 }}>{t("routines.addExercise")}</Label>
        <Field label={t("routines.exerciseName")} value={name} onChangeText={setName} />
        <View style={styles.row}>
          <Field label={t("routines.sets")} value={sets} onChangeText={setSets} keyboardType="number-pad" style={{ flex: 1 }} />
          <Field label={t("routines.reps")} value={reps} onChangeText={setReps} style={{ flex: 1 }} />
        </View>
        <View style={styles.row}>
          <Field label={t("routines.rest")} value={rest} onChangeText={setRest} keyboardType="number-pad" style={{ flex: 1 }} />
          <Field label={t("routines.rpe")} value={rpe} onChangeText={setRpe} keyboardType="decimal-pad" style={{ flex: 1 }} />
          <Field label={t("routines.weight")} value={weight} onChangeText={setWeight} keyboardType="decimal-pad" style={{ flex: 1 }} />
        </View>
        <GradientButton label={t("routines.saveExercise")} style={{ marginTop: 16 }} onPress={save} />
      </SheetChrome>
    </Modal>
  );
}

function Field({
  label,
  value,
  onChangeText,
  keyboardType,
  style,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  keyboardType?: "number-pad" | "decimal-pad";
  style?: object;
}) {
  return (
    <View style={[{ marginTop: 10 }, style]}>
      <Label style={{ marginBottom: 6 }}>{label}</Label>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        keyboardType={keyboardType}
        placeholderTextColor={UI.muted}
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  title: { ...TYPE.clash, fontSize: 22, color: ZYNC.ink, marginBottom: 10 },
  liftRow: {
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: MERGED.border,
  },
  liftName: { ...TYPE.satoshiBold, fontSize: 14, color: ZYNC.ink },
  liftMeta: { marginTop: 2, fontSize: 12, color: ZYNC.ghost },
  row: { flexDirection: "row", gap: 10 },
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
});
