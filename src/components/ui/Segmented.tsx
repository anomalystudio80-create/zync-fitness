import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { Text } from "@/components/ui/ScaledText";
import { TYPE } from "@/lib/fonts";
import { MERGED } from "@/lib/mergedChrome";
import { ZYNC } from "@/lib/theme";

/** Two-to-four option segmented control (units, language, toggles). Orange thumb on a sunken track. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  style,
}: {
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel} style={[styles.track, style]}>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, checked: on }}
            accessibilityLabel={option.label}
            onPress={() => onChange(option.value)}
            style={({ pressed }) => [styles.option, on && styles.on, pressed && !on && { opacity: 0.7 }]}
          >
            <Text numberOfLines={1} style={[styles.label, { color: on ? ZYNC.ink : ZYNC.ghost }]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    gap: 4,
    padding: 4,
    borderRadius: MERGED.radius.pill,
    borderWidth: 1,
    borderColor: MERGED.border,
    backgroundColor: MERGED.panel,
  },
  option: { flex: 1, minHeight: 38, alignItems: "center", justifyContent: "center", borderRadius: 999, paddingHorizontal: 12 },
  on: {
    backgroundColor: ZYNC.orange,
    shadowColor: ZYNC.orange,
    shadowOpacity: 0.4,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  label: { ...TYPE.satoshiBold, fontSize: 14 },
});
