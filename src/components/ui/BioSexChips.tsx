import { Pressable, StyleSheet, Text, View } from "react-native";

import { sexLabel } from "@/lib/bioProfile";
import { FONTS } from "@/lib/fonts";
import { ZYNC } from "@/lib/theme";
import { BIOLOGICAL_SEXES, type BiologicalSex } from "@/types/database";

export function BioSexChips({
  value,
  onChange,
}: {
  value: BiologicalSex | null;
  onChange: (sex: BiologicalSex) => void;
}) {
  return (
    <View className="flex-row flex-wrap gap-2">
      {BIOLOGICAL_SEXES.map((sex) => {
        const selected = value === sex;
        return (
          <Pressable
            key={sex}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(sex)}
            className={`rounded-full border px-3.5 py-2 ${
              selected
                ? "border-orange/60 bg-orange/15"
                : "border-line bg-surface"
            }`}
          >
            <Text style={[styles.label, selected && styles.labelOn]}>
              {sexLabel(sex)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    fontFamily: FONTS.satoshiBold,
    fontSize: 12,
    letterSpacing: 0.8,
    textTransform: "uppercase",
    color: ZYNC.ghost,
    fontWeight: "700",
  },
  labelOn: {
    color: ZYNC.ember,
  },
});
