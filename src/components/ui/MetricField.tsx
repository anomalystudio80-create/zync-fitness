import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { Text, TextInput } from "@/components/ui/ScaledText";

import { TYPE } from "@/lib/fonts";
import { GLASS, ZYNC } from "@/lib/theme";
import { t } from "@/i18n";

type MetricFieldProps = {
  label: string;
  unit: string;
  value: number | null;
  onChange: (value: number | null) => void;
  min: number;
  max: number;
  step?: number;
  /** Decimal places kept when stepping; 0 forces integers. */
  precision?: number;
  placeholder?: string;
  hint?: string;
  /** Value the steppers jump to when the field is still empty. */
  stepFrom?: number;
};

/**
 * Number entry with steppers, used for age/weight/height. Bounds mirror the
 * database check constraints so an out-of-range value is caught here rather
 * than surfacing as a Postgres error on save.
 */
export function MetricField({
  label,
  unit,
  value,
  onChange,
  min,
  max,
  step = 1,
  precision = 0,
  placeholder = "—",
  hint,
  stepFrom,
}: MetricFieldProps) {
  const [draft, setDraft] = useState(value === null ? "" : String(value));
  const [focused, setFocused] = useState(false);
  const lastValue = useRef(value);

  // Mirror external changes (e.g. the stepper) without clobbering in-progress
  // typing such as a trailing decimal point.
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

  const nudge = (delta: number) => {
    // Stepping from empty should land on a plausible value, not `min`.
    const base = value ?? stepFrom ?? Math.round((min + max) / 2);
    const next = round(clamp(base + delta, min, max), precision);
    lastValue.current = next;
    setDraft(String(next));
    onChange(next);
  };

  const outOfRange = value !== null && (value < min || value > max);
  const borderTone = outOfRange
    ? "border-ember/70"
    : focused
      ? "border-ember/40"
      : "border-white/10";

  return (
    <View>
      <View
        className={`flex-row items-center justify-between rounded-[22px] border ${borderTone} px-5 py-4`}
        style={{ backgroundColor: GLASS.surface }}
      >
        <View className="flex-1">
          <Text style={[TYPE.satoshiBold, { fontSize: 11, letterSpacing: 1.4, textTransform: "uppercase", color: ZYNC.ghost }]}>
            {label}
          </Text>
          <View className="mt-1 flex-row items-baseline">
            <TextInput
              value={draft}
              onChangeText={commit}
              onFocus={() => setFocused(true)}
              onBlur={() => {
                setFocused(false);
                if (value === null) return;
                const clamped = round(clamp(value, min, max), precision);
                if (clamped !== value) {
                  lastValue.current = clamped;
                  setDraft(String(clamped));
                  onChange(clamped);
                }
              }}
              keyboardType={precision > 0 ? "decimal-pad" : "number-pad"}
              inputMode={precision > 0 ? "decimal" : "numeric"}
              placeholder={placeholder}
              placeholderTextColor={ZYNC.ghost}
              selectionColor={ZYNC.orange}
              accessibilityLabel={t("metric.inUnit", { label, unit })}
              className="p-0 text-3xl text-ink"
              // Sized to its content so the unit sits right beside the number
              // instead of being pushed onto a second line.
              style={
                {
                  ...TYPE.satoshiBold,
                  width: measureWidth(draft || placeholder),
                  outlineStyle: "none",
                } as never
              }
            />
            <Text style={[TYPE.satoshi, { marginLeft: 6, fontSize: 14, color: ZYNC.ghost }]}>{unit}</Text>
          </View>
        </View>

        <View className="flex-row gap-2">
          <StepButton label="−" onPress={() => nudge(-step)} />
          <StepButton label="+" onPress={() => nudge(step)} />
        </View>
      </View>

      {outOfRange ? (
        <Text style={[TYPE.satoshi, { marginTop: 8, paddingHorizontal: 4, fontSize: 12, color: ZYNC.ember }]}>
          Enter a value between {min} and {max} {unit}.
        </Text>
      ) : hint ? (
        <Text style={[TYPE.satoshi, { marginTop: 8, paddingHorizontal: 4, fontSize: 12, color: ZYNC.ghost }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

function StepButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label === "+" ? t("metric.increase") : t("metric.decrease")}
      onPress={onPress}
      className="h-11 w-11 items-center justify-center rounded-full border border-white/15 active:opacity-70"
      style={{ backgroundColor: "rgba(255,255,255,0.06)" }}
    >
      <Text style={[TYPE.satoshiBold, { fontSize: 20, color: ZYNC.ink }]}>{label}</Text>
    </Pressable>
  );
}

/**
 * Approximate width of the value at `text-3xl`. Digits are narrower than the
 * font's em size and a decimal point narrower still; slightly generous so no
 * glyph is ever clipped.
 */
function measureWidth(text: string): number {
  const characters = [...text];
  const width = characters.reduce(
    (total, character) => total + (character === "." || character === "," ? 9 : 19),
    0,
  );
  return Math.max(38, width);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function round(value: number, precision: number) {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
}
