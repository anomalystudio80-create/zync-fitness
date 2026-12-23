import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/ScaledText";

import { Body } from "@/components/ui/Typography";
import { TYPE } from "@/lib/fonts";
import { MERGED } from "@/lib/mergedChrome";
import { describeStreak } from "@/lib/streaks";
import { ZYNC } from "@/lib/theme";
import type { UserProfile } from "@/types/database";
import { t } from "@/i18n";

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
      <View style={[styles.flame, { backgroundColor: `${tint}24` }]}>
        <MaterialCommunityIcons name="fire" size={16} color={tint} />
      </View>
      <View className="min-w-0 flex-1">
        <Text style={styles.count}>{t("streak.dayStreak", { count: view.count })}</Text>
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
        accessibilityLabel={t("streak.a11yOpen", { count: view.count, hint: view.hint })}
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
      accessibilityLabel={t("streak.a11y", { count: view.count, hint: view.hint })}
      style={styles.shell}
    >
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    minHeight: 52,
    paddingVertical: 6,
    minWidth: 0,
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: MERGED.radius.pill,
    borderWidth: 1,
    borderColor: MERGED.border,
    backgroundColor: MERGED.panel,
    paddingLeft: 10,
    paddingRight: 10,
  },
  flame: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  count: {
    ...TYPE.satoshiBold,
    fontSize: 14,
    lineHeight: 18,
    color: ZYNC.ink,
  },
  hint: {
    fontSize: 11,
    lineHeight: 14,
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
