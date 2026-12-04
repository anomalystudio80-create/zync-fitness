import { MaterialCommunityIcons } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/ScaledText";

import { ONBOARD, SelectCard } from "@/components/onboarding/SelectCard";
import { sexLabel } from "@/lib/bioProfile";
import { FONTS } from "@/lib/fonts";
import { BIOLOGICAL_SEXES, type BiologicalSex } from "@/types/database";

export function SexSelectCards({
  value,
  onChange,
  locked = false,
}: {
  value: BiologicalSex | null;
  onChange: (sex: BiologicalSex) => void;
  /** Set once the account already has a sex. The card stays visible and does not write. */
  locked?: boolean;
}) {
  const options = locked && value ? [value] : [...BIOLOGICAL_SEXES];
  return (
    <View style={styles.stack} accessibilityRole="radiogroup">
      {options.map((option) => {
        const selected = value === option;
        const iconColor = option === "female" ? ONBOARD.steel : ONBOARD.orange;
        return (
          <SelectCard
            key={option}
            selected={selected}
            accent="orange"
            accessibilityRole="radio"
            accessibilityLabel={sexLabel(option)}
            onPress={() => {
              if (locked) return;
              onChange(option);
            }}
          >
            <View style={styles.row}>
              <View
                style={[
                  styles.mark,
                  {
                    backgroundColor:
                      option === "female"
                        ? "rgba(10,132,255,0.16)"
                        : "rgba(255,92,0,0.16)",
                  },
                ]}
              >
                <MaterialCommunityIcons
                  name={option === "male" ? "gender-male" : "gender-female"}
                  size={22}
                  color={iconColor}
                />
              </View>
              <Text style={styles.label}>{sexLabel(option)}</Text>
            </View>
          </SelectCard>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: 12,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  mark: {
    height: 44,
    width: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    fontFamily: FONTS.satoshiBold,
    fontSize: 16,
    color: ONBOARD.ink,
  },
});
