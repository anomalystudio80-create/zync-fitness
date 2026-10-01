import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Body } from "@/components/ui/Typography";
import { TYPE } from "@/lib/fonts";
import { describeStreak } from "@/lib/streaks";
import { ZYNC } from "@/lib/theme";
import type { UserProfile } from "@/types/database";

/**
 * Today header counter: the number plus whether today is already logged.
 * Rest days that have been checked in look the same as a finished workout.
 */
export function StreakCounter({
  profile,
  onPress,
}: {
  profile: UserProfile | null;
  onPress?: () => void;
}) {
  const view = describeStreak(profile);
  const tint =
    view.status === "checked-in"
      ? ZYNC.orange
      : view.status === "due"
        ? ZYNC.ember
        : ZYNC.ghost;

  const body = (
    <>
      <MaterialCommunityIcons name="fire" size={16} color={tint} />
      <View className="min-w-0 flex-1">
        <Text style={styles.count}>{view.count} day streak</Text>
        <Body numberOfLines={1} style={styles.hint}>
          {view.hint}
        </Body>
      </View>
      <View style={[styles.badge, { backgroundColor: `${tint}26` }]}>
        <Text style={[styles.badgeLabel, { color: tint }]}>{view.badge}</Text>
      </View>
    </>
  );

  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${view.count} day streak. ${view.hint}. Open streak calendar.`}
        onPress={onPress}
        style={styles.shell}
      >
        {body}
      </Pressable>
    );
  }

  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={`${view.count} day streak. ${view.hint}`}
      style={styles.shell}
    >
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    height: 48,
    minWidth: 0,
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: ZYNC.line,
    backgroundColor: ZYNC.surface,
    paddingHorizontal: 12,
  },
  count: {
    ...TYPE.satoshiBold,
    fontSize: 13,
    lineHeight: 16,
    color: ZYNC.ink,
  },
  hint: {
    fontSize: 10,
    lineHeight: 13,
    color: ZYNC.ghost,
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeLabel: {
    ...TYPE.satoshiBold,
    fontSize: 10,
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
});
