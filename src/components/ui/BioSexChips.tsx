import { View } from "react-native";

import { Pill } from "@/components/ui/Pill";
import { sexLabel } from "@/lib/bioProfile";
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
      {BIOLOGICAL_SEXES.map((sex) => (
        <Pill
          key={sex}
          label={sexLabel(sex)}
          selected={value === sex}
          uppercase
          accessibilityLabel={sexLabel(sex)}
          onPress={() => onChange(sex)}
        />
      ))}
    </View>
  );
}
