import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { Text, TextInput } from "@/components/ui/ScaledText";

import { clampExerciseValue } from "@/lib/exerciseLog";
import { TYPE } from "@/lib/fonts";
import { ZYNC } from "@/lib/theme";

type LogStatProps = {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  min: number;
  max: number;
  precision?: number;
  placeholder?: string;
};

/**
 * Compact number field for sets / reps / weight / minutes on the session card.
 * MetricField is sized for onboarding; this has to sit three-across.
 */
export function LogStat({
  label,
  value,
  onChange,
  min,
  max,
  precision = 0,
  placeholder = "—",
}: LogStatProps) {
  const [draft, setDraft] = useState(value === null ? "" : String(value));
  const lastValue = useRef(value);

  useEffect(() => {
    if (value === lastValue.current) return;
    lastValue.current = value;
    setDraft(value === null ? "" : String(value));
  }, [value]);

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
      setDraft(clamped === null ? "" : String(clamped));
      onChange(clamped);
    }
  };

  return (
    <View className="flex-1">
      <Text style={[TYPE.satoshiBold, { marginBottom: 4, fontSize: 9, letterSpacing: 1.4, textTransform: "uppercase", color: ZYNC.ghost }]}>
        {label}
      </Text>
      <TextInput
        value={draft}
        onChangeText={commit}
        onBlur={blur}
        keyboardType={precision > 0 ? "decimal-pad" : "number-pad"}
        inputMode={precision > 0 ? "decimal" : "numeric"}
        placeholder={placeholder}
        placeholderTextColor={ZYNC.ghost}
        selectionColor={ZYNC.orange}
        accessibilityLabel={label}
        className="rounded-xl border border-line bg-obsidian px-2 py-2 text-center text-base text-ink"
        style={[TYPE.satoshiBold, { outlineStyle: "none" } as never]}
      />
    </View>
  );
}
