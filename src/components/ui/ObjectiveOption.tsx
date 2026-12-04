import { MaterialCommunityIcons } from "@expo/vector-icons";
import { View } from "react-native";
import { Text } from "@/components/ui/ScaledText";

import { SurfaceCard } from "@/components/ui/SurfaceCard";
import { TYPE } from "@/lib/fonts";
import { OBJECTIVE_META } from "@/lib/objectives";
import { ZYNC } from "@/lib/theme";
import type { Objective } from "@/types/database";

export function ObjectiveOption({
  objective,
  selected,
  onSelect,
}: {
  objective: Objective;
  selected: boolean;
  onSelect: (objective: Objective) => void;
}) {
  const meta = OBJECTIVE_META[objective];

  return (
    <SurfaceCard selected={selected} onPress={() => onSelect(objective)}>
      <View
        className="flex-row items-center gap-4 px-5 py-4"
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        accessibilityLabel={`${meta.label}. ${meta.tagline}`}
      >
        <View
          className={`h-12 w-12 items-center justify-center rounded-2xl ${
            selected ? "bg-orange/20" : "bg-white/5"
          }`}
        >
          <MaterialCommunityIcons
            name={meta.icon}
            size={24}
            color={selected ? ZYNC.orange : ZYNC.ghost}
          />
        </View>

        <View className="flex-1">
          <Text style={[TYPE.clash, { fontSize: 16, color: ZYNC.ink }]}>{meta.label}</Text>
          <Text style={[TYPE.satoshi, { marginTop: 2, fontSize: 12, lineHeight: 16, color: ZYNC.ghost }]}>
            {meta.tagline}
          </Text>
        </View>

        <MaterialCommunityIcons
          name={selected ? "check-circle" : "circle-outline"}
          size={22}
          color={selected ? ZYNC.orange : "rgba(255,255,255,0.18)"}
        />
      </View>
    </SurfaceCard>
  );
}
