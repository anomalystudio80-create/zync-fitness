import { StyleSheet, View } from "react-native";

import { Text } from "@/components/ui/ScaledText";
import { TYPE } from "@/lib/fonts";
import type { BeatLastSessionCue } from "@/lib/muscleIntelligence/insights";
import { ZYNC } from "@/lib/theme";

type BeatLastSessionPillProps = {
  cue: BeatLastSessionCue | null | undefined;
};

/** Hidden when the lift has no real prior working-set history. */
export function BeatLastSessionPill({ cue }: BeatLastSessionPillProps) {
  if (!cue) return null;
  return (
    <View
      accessibilityRole="text"
      style={styles.pill}
      testID="beat-last-session"
    >
      <Text style={styles.label} numberOfLines={2}>
        {cue.headline}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: "flex-start",
    maxWidth: "100%",
    marginTop: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(10,132,255,0.45)",
    backgroundColor: "rgba(10,132,255,0.16)",
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  label: {
    ...TYPE.satoshiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.2,
    color: ZYNC.steel,
  },
});
