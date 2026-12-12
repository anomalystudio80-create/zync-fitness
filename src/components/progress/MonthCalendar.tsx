import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/ScaledText";

import { Body, Heading, Label } from "@/components/ui/Typography";
import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import {
  addMonths,
  dayNumber,
  formatMonthTitle,
  isSameMonth,
  monthGrid,
  PLAN_HORIZON_MONTHS,
  planHorizonEnd,
  startOfMonth,
  sundayWeekdayLetters,
  today,
} from "@/lib/dates";
import { TYPE } from "@/lib/fonts";
import { hexAlpha } from "@/lib/routines/splitVisual";
import { ZYNC } from "@/lib/theme";
import type { DateString, WorkoutWithExercises } from "@/types/database";
import { t } from "@/i18n";

const WEEKDAYS = sundayWeekdayLetters();

export function statusMark(workout: WorkoutWithExercises | null, pendingAccent: string = ZYNC.orange): string {
  if (workout?.status === "Completed") {
    return workout.type === "Active Recovery" ? ZYNC.steel : ZYNC.ember;
  }
  if (workout?.status === "Pending") return hexAlpha(pendingAccent, 0.45);
  if (workout?.status === "Skipped") return ZYNC.ghost;
  return ZYNC.line;
}

export function MonthCalendar({
  cursor,
  selected,
  byDate,
  onCursor,
  onSelect,
  onCollapse,
}: {
  cursor: DateString;
  selected: DateString | null;
  byDate: Map<string, WorkoutWithExercises>;
  onCursor: (next: DateString) => void;
  onSelect: (date: DateString) => void;
  onCollapse: () => void;
}) {
  const theme = useSplitTheme();
  const thisMonth = startOfMonth(today());
  const horizon = addMonths(thisMonth, PLAN_HORIZON_MONTHS);
  const lastPlanable = planHorizonEnd();
  const canNext = startOfMonth(cursor) < horizon;
  const cells = monthGrid(cursor);

  return (
    <View>
      <View className="flex-row items-center justify-between">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("calendar.prev")}
          onPress={() => onCursor(addMonths(cursor, -1))}
          hitSlop={8}
          style={styles.nav}
        >
          <MaterialCommunityIcons name="chevron-left" size={22} color={ZYNC.ink} />
        </Pressable>
        <Heading style={styles.monthTitle}>{formatMonthTitle(cursor)}</Heading>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("calendar.next")}
          accessibilityState={{ disabled: !canNext }}
          disabled={!canNext}
          onPress={() => onCursor(addMonths(cursor, 1))}
          hitSlop={8}
          style={[styles.nav, !canNext && styles.navOff]}
        >
          <MaterialCommunityIcons name="chevron-right" size={22} color={ZYNC.ink} />
        </Pressable>
      </View>

      <View className="mt-3 flex-row">
        {WEEKDAYS.map((letter, index) => (
          <View key={`${letter}-${index}`} style={styles.cell}>
            <Label style={styles.dow}>{letter}</Label>
          </View>
        ))}
      </View>

      <View className="flex-row flex-wrap">
        {cells.map((date) => {
          const inMonth = isSameMonth(date, cursor);
          const isToday = date === today();
          const isSelected = date === selected;
          return (
            <Pressable
              key={date}
              accessibilityRole="button"
              accessibilityLabel={date}
              accessibilityState={{ selected: isSelected }}
              onPress={() => {
                if (date > lastPlanable) return;
                onSelect(date);
              }}
              style={styles.cell}
            >
              <View
                style={[
                  styles.dayHit,
                  isToday && {
                    borderWidth: 1,
                    borderColor: theme.a,
                    backgroundColor: hexAlpha(theme.a, 0.12),
                  },
                  isSelected && {
                    backgroundColor: theme.a,
                    borderWidth: 0,
                    shadowColor: theme.a,
                    shadowOpacity: 0.5,
                    shadowRadius: 8,
                    shadowOffset: { width: 0, height: 0 },
                  },
                ]}
              >
                <Text
                  style={[
                    styles.dayNumber,
                    !inMonth && styles.dayMuted,
                    isSelected && styles.dayNumberOn,
                  ]}
                >
                  {dayNumber(date)}
                </Text>
              </View>
              <View
                className="mt-1 h-1.5 w-1.5 rounded-full"
                style={{
                  backgroundColor: inMonth
                    ? statusMark(byDate.get(date) ?? null, theme.a)
                    : "transparent",
                }}
              />
            </Pressable>
          );
        })}
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("calendar.showLast7")}
        onPress={onCollapse}
        className="mt-3 flex-row items-center justify-center gap-1 py-1"
      >
        <MaterialCommunityIcons name="view-week-outline" size={14} color={ZYNC.ghost} />
        <Body style={{ fontSize: 12, color: ZYNC.ghost }}>{t("calendar.last7")}</Body>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  nav: {
    height: 36,
    width: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  navOff: {
    opacity: 0.28,
  },
  monthTitle: {
    fontSize: 16,
    letterSpacing: 0.3,
    textTransform: "capitalize",
  },
  cell: {
    width: "14.2857%",
    alignItems: "center",
    paddingVertical: 4,
  },
  dow: {
    fontSize: 9,
    letterSpacing: 1,
  },
  dayHit: {
    height: 32,
    width: 32,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
  },
  dayNumber: {
    ...TYPE.satoshiBold,
    fontSize: 11,
    color: ZYNC.ink,
  },
  dayNumberOn: {
    color: ZYNC.ink,
  },
  dayMuted: {
    color: ZYNC.ghost,
    opacity: 0.45,
  },
});
