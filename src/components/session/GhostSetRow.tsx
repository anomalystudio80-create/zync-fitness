import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text, TextInput } from "@/components/ui/ScaledText";

import { SetCaptureBar } from "@/components/session/SetCaptureBar";
import { ZYNC } from "@/components/FlexCard";
import { clampExerciseValue, EXERCISE_LIMITS, formatWeight } from "@/lib/exerciseLog";
import { FONTS } from "@/lib/fonts";
import type { SetDraft } from "@/lib/ghostSets";
import { kgToLbs, lbsToKg, roundUnit, type WeightUnit } from "@/lib/units";
import { t } from "@/i18n";

const BORDER = "#2C2E3A";

type GhostSetRowProps = {
  index: number;
  set: SetDraft;
  ghostReps: number | null;
  ghostWeightKg: number | null;
  unit: WeightUnit;
  unilateral?: boolean;
  onChange: (patch: Partial<SetDraft>) => void;
  onConfirm: () => void;
};

/** Shared column labels — one per exercise, never per set. */
export function SetLogHeader({ unit }: { unit: WeightUnit }) {
  return (
    <View style={styles.header}>
      <Text style={[styles.headerLabel, styles.setCol]}>{t("session.set")}</Text>
      <Text style={[styles.headerLabel, styles.fieldCol]}>
        {unit === "lbs" ? "Lbs" : "Kg"}
      </Text>
      <Text style={[styles.headerLabel, styles.fieldCol]}>{t("session.reps")}</Text>
      <View style={styles.checkCol}>
        <MaterialCommunityIcons name="check" size={12} color={ZYNC.ghost} />
      </View>
    </View>
  );
}

/**
 * One working set. Empty fields show the last logged load as ghost
 * placeholders; the checkmark commits them in one tap.
 */
export function GhostSetRow({
  index,
  set,
  ghostReps,
  ghostWeightKg,
  unit,
  unilateral = false,
  onChange,
  onConfirm,
}: GhostSetRowProps) {
  const weightLabel = unit === "lbs" ? "lbs" : "kg";
  const ghostWeight = formatDisplayWeight(ghostWeightKg, unit);
  const canConfirm =
    set.reps != null ||
    set.weightKg != null ||
    ghostReps != null ||
    ghostWeightKg != null;

  return (
    <View>
      <View style={styles.row}>
        <View style={[styles.rowBody, set.confirmed && styles.rowDone]}>
          <Text style={styles.setIndex}>{index + 1}</Text>
          <GhostField
            label={weightLabel}
            value={displayWeightValue(set.weightKg, unit)}
            ghost={ghostWeight}
            confirmed={set.confirmed}
            precision={1}
            min={unit === "lbs" ? 0 : EXERCISE_LIMITS.weight.min}
            max={unit === "lbs" ? 1100 : EXERCISE_LIMITS.weight.max}
            onChange={(value) =>
              onChange({
                weightKg: value === null ? null : storeWeightKg(value, unit),
                confirmed: false,
              })
            }
          />
          <GhostField
            label={t("session.reps")}
            value={set.reps}
            ghost={ghostReps === null ? "" : String(ghostReps)}
            confirmed={set.confirmed}
            precision={0}
            min={EXERCISE_LIMITS.reps.min}
            max={EXERCISE_LIMITS.reps.max}
            onChange={(value) => onChange({ reps: value, confirmed: false })}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            set.confirmed
              ? t("session.setLogged", { n: index + 1 })
              : `${t("session.logSet", { n: index + 1 })}${ghostReps != null ? ` · ${t("session.nReps", { count: ghostReps })}` : ""}${
                  ghostWeight ? ` · ${ghostWeight} ${weightLabel}` : ""
                }`
          }
          accessibilityState={{ selected: set.confirmed, disabled: !canConfirm }}
          disabled={!canConfirm}
          onPress={onConfirm}
          style={[styles.check, set.confirmed ? styles.checkOn : styles.checkOff]}
        >
          <MaterialCommunityIcons
            name={set.confirmed ? "check-bold" : "check"}
            size={16}
            color={set.confirmed ? ZYNC.orange : ZYNC.ghost}
          />
        </Pressable>
      </View>
      {!set.confirmed ? (
        <SetCaptureBar set={set} unilateral={unilateral} onChange={onChange} compact />
      ) : null}
    </View>
  );
}

function GhostField({
  label,
  value,
  ghost,
  confirmed,
  precision,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number | null;
  ghost: string;
  confirmed: boolean;
  precision: number;
  min: number;
  max: number;
  onChange: (value: number | null) => void;
}) {
  const [draft, setDraft] = useState(value === null ? "" : String(value));
  const lastValue = useRef(value);

  useEffect(() => {
    if (value === lastValue.current) return;
    lastValue.current = value;
    setDraft(value === null ? "" : formatField(value, precision));
  }, [precision, value]);

  const commit = (next: string) => {
    setDraft(next);
    if (next.trim() === "") {
      lastValue.current = null;
      onChange(null);
      return;
    }
    const parsed = Number.parseFloat(next.replace(",", "."));
    if (Number.isNaN(parsed)) return;
    lastValue.current = parsed;
    onChange(parsed);
  };

  const blur = () => {
    if (value === null) return;
    const clamped = clampExerciseValue(value, { min, max }, precision);
    if (clamped !== value) {
      lastValue.current = clamped;
      setDraft(clamped === null ? "" : formatField(clamped, precision));
      onChange(clamped);
    }
  };

  return (
    <TextInput
      value={draft}
      onChangeText={commit}
      onBlur={blur}
      keyboardType={precision > 0 ? "decimal-pad" : "number-pad"}
      inputMode={precision > 0 ? "decimal" : "numeric"}
      placeholder={ghost || "—"}
      placeholderTextColor={ZYNC.ghost}
      selectionColor={ZYNC.orange}
      accessibilityLabel={label}
      style={[
        styles.field,
        confirmed ? styles.fieldOn : styles.fieldOff,
        {
          color: confirmed ? ZYNC.ink : ZYNC.ghost,
          outlineStyle: "none",
        } as never,
      ]}
    />
  );
}

function displayWeightValue(kg: number | null, unit: WeightUnit): number | null {
  if (kg === null) return null;
  return unit === "lbs" ? roundUnit(kgToLbs(kg), 1) : kg;
}

function storeWeightKg(display: number, unit: WeightUnit): number {
  const kg = unit === "lbs" ? lbsToKg(display) : display;
  return clampExerciseValue(kg, EXERCISE_LIMITS.weight, 1) ?? 0;
}

function formatDisplayWeight(kg: number | null, unit: WeightUnit): string {
  if (kg === null) return "";
  const display = unit === "lbs" ? roundUnit(kgToLbs(kg), 1) : kg;
  return formatWeight(display);
}

function formatField(value: number, precision: number): string {
  if (precision === 0) return String(Math.round(value));
  return formatWeight(value);
}

const SET_COL = 28;
const CHECK_COL = 32;

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 8,
    marginBottom: 2,
    paddingHorizontal: 2,
  },
  headerLabel: {
    fontFamily: FONTS.satoshiMedium,
    fontSize: 9,
    fontWeight: "500",
    letterSpacing: 1.3,
    textTransform: "uppercase",
    color: ZYNC.ghost,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 2,
  },
  rowBody: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  rowDone: {
    opacity: 0.5,
  },
  setCol: {
    width: SET_COL,
    flexShrink: 0,
  },
  fieldCol: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    textAlign: "center",
  },
  checkCol: {
    width: CHECK_COL,
    flexShrink: 0,
    alignItems: "center",
  },
  setIndex: {
    width: SET_COL,
    flexShrink: 0,
    fontFamily: FONTS.satoshiMedium,
    fontSize: 12,
    fontWeight: "500",
    color: ZYNC.ghost,
    textAlign: "center",
  },
  field: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    minHeight: 36,
    paddingHorizontal: 6,
    borderRadius: 12,
    borderWidth: 1,
    textAlign: "center",
    fontFamily: FONTS.satoshiMedium,
    fontSize: 14,
    fontWeight: "500",
  },
  fieldOff: {
    borderColor: BORDER,
    backgroundColor: "rgba(255,255,255,0.04)",
  },
  fieldOn: {
    borderColor: BORDER,
    backgroundColor: "rgba(255,255,255,0.04)",
  },
  check: {
    width: CHECK_COL,
    minHeight: 36,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    borderWidth: 1,
  },
  checkOff: {
    borderColor: BORDER,
    backgroundColor: "rgba(255,255,255,0.04)",
  },
  checkOn: {
    borderColor: ZYNC.orange,
    backgroundColor: "rgba(255,92,0,0.16)",
  },
});
