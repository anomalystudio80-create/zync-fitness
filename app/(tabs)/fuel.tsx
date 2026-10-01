import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { LogMealSheet } from "@/components/fuel/LogMealSheet";
import { Screen } from "@/components/ui/Screen";
import { SurfaceCard } from "@/components/ui/SurfaceCard";
import { Body, Heading, Label } from "@/components/ui/Typography";
import { useAuth } from "@/hooks/useAuth";
import { useTodayBoard } from "@/hooks/TodayBoardProvider";
import { useUserProfile } from "@/hooks/UserProfileProvider";
import { formatHudDate, today } from "@/lib/dates";
import { TYPE } from "@/lib/fonts";
import type { ParsedFood } from "@/lib/fuel/parseMealText";
import { afterSessionFoods, beforeSessionFoods } from "@/lib/fuel/suggestions";
import { computeFuelTarget, type ComputedFuelTarget } from "@/lib/fuel/targets";
import { describeReadiness } from "@/lib/readiness";
import { ZYNC } from "@/lib/theme";
import {
  addFuelEntry,
  deleteFuelEntry,
  fetchFuelEntries,
  fetchFuelTarget,
} from "@/services/database";
import type { FuelEntry, FuelSlot, FuelSource, FuelTarget } from "@/types/database";

const MEAL_SLOTS: FuelSlot[] = ["breakfast", "lunch", "dinner", "snack"];

const SLOT_LABEL: Record<FuelSlot, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  snack: "Snack",
  pre_workout: "Before training",
  post_workout: "After training",
};

export default function FuelScreen() {
  const { session, profile } = useAuth();
  const { protocol } = useUserProfile();
  const {
    snapshot,
    todaySession,
    loggedToday,
    recentWorkouts,
    selectedProtocolDay,
    sleep,
  } = useTodayBoard();
  const [savedTarget, setSavedTarget] = useState<FuelTarget | null>(null);
  const [entries, setEntries] = useState<FuelEntry[]>([]);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [logSlot, setLogSlot] = useState<FuelSlot | null>(null);
  const [preset, setPreset] = useState<ParsedFood[] | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!session) {
      setEntries([]);
      setSavedTarget(null);
      return;
    }
    try {
      const [target, rows] = await Promise.all([
        fetchFuelTarget(session.userId),
        fetchFuelEntries(session.userId, today()),
      ]);
      setSavedTarget(target);
      setEntries(rows);
      setSchemaMissing(false);
    } catch (error) {
      if (isMissingFuelTable(error)) setSchemaMissing(true);
    }
  }, [session]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const computed = useMemo(() => computeFuelTarget(profile), [profile]);
  const target: ComputedFuelTarget | FuelTarget | null = savedTarget ?? computed;
  const approximate = savedTarget ? false : Boolean(computed?.approximate);
  const eaten = useMemo(() => sumEntries(entries), [entries]);
  const readiness = useMemo(
    () =>
      describeReadiness({
        snapshot,
        protocol,
        selectedDay: selectedProtocolDay,
        recent: recentWorkouts,
        sleep,
      }),
    [protocol, recentWorkouts, selectedProtocolDay, sleep, snapshot],
  );

  const minutes = profile?.session_minutes ?? 45;
  const recovery = todaySession?.type === "Active Recovery";
  const trainingDay =
    todaySession?.type === "Workout" &&
    (todaySession.status === "Pending" || todaySession.status === "Completed");
  const hasPre = entries.some((entry) => entry.slot === "pre_workout");
  const hasPost = entries.some((entry) => entry.slot === "post_workout");
  const beforeFoods = beforeSessionFoods({
    verdict: readiness.kind,
    sessionMinutes: minutes,
    recovery,
  });
  const afterFoods = afterSessionFoods({
    sessionMinutes: minutes,
    recovery,
  });
  const showBefore =
    todaySession?.status === "Pending" &&
    todaySession.type === "Workout" &&
    !hasPre;
  const showAfter = loggedToday && !hasPost;
  const overBy = target ? eaten.calories - target.calories : 0;
  const proteinShort =
    Boolean(target) &&
    trainingDay &&
    entries.length > 0 &&
    eaten.calories >= target!.calories * 0.5 &&
    eaten.protein < target!.protein_g;

  const openLog = (slot: FuelSlot, foods: ParsedFood[] | null = null) => {
    setPreset(foods);
    setLogSlot(slot);
  };

  const saveFoods = async (foods: ParsedFood[], source: FuelSource) => {
    if (!session || !logSlot || busy) return;
    setBusy(true);
    try {
      for (const food of foods) {
        await addFuelEntry(session.userId, {
          date: today(),
          slot: logSlot,
          name: food.name,
          calories: food.calories,
          protein_g: food.protein_g,
          carbs_g: food.carbs_g,
          fat_g: food.fat_g,
          grams: food.grams,
          source,
        });
      }
      setLogSlot(null);
      setPreset(null);
      await load();
    } catch (error) {
      if (isMissingFuelTable(error)) setSchemaMissing(true);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (entryId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await deleteFuelEntry(entryId);
      await load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={{ bottom: false }}>
      <ScrollView
        className="flex-1 bg-obsidian"
        contentContainerStyle={{ paddingBottom: 28 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="px-5 pt-1">
          <Label style={styles.kicker}>Fuel</Label>
          <Heading style={styles.title}>{formatHudDate(today())}</Heading>
        </View>

        {schemaMissing ? (
          <View className="mt-4 px-5">
            <SurfaceCard className="px-4 py-4">
              <Heading style={{ fontSize: 16 }}>Apply migration 0005</Heading>
              <Body style={styles.note}>
                Fuel needs the fuel_targets and fuel_entries tables. Push 0005, then reopen this tab.
              </Body>
            </SurfaceCard>
          </View>
        ) : (
          <>
            <View className="mt-4 px-5">
              <SurfaceCard className="px-4 py-4">
                {!target ? (
                  <>
                    <Heading style={{ fontSize: 18 }}>Target needs a body</Heading>
                    <Body style={styles.note}>
                      Add age, weight, and height on Profile so a calorie estimate can be calculated.
                    </Body>
                  </>
                ) : (
                  <>
                    <Text style={styles.hero}>
                      {overBy > 0 ? `Over by ${overBy}` : `${Math.max(0, target.calories - eaten.calories)} left`}
                    </Text>
                    <Body style={styles.note}>
                      {overBy > 0
                        ? "Tomorrow we just eat the target. The number is an estimate, not a prescription."
                        : approximate
                          ? "Approximate until sex is saved on the profile. It is an estimate, not a prescription."
                          : `${eaten.calories} of ${target.calories} kcal logged. The target is an estimate, not a prescription.`}
                    </Body>
                    <View className="mt-4 gap-2.5">
                      <MacroBar
                        label="Protein"
                        eaten={eaten.protein}
                        goal={target.protein_g}
                        tint={ZYNC.steel}
                      />
                      <MacroBar
                        label="Carbs"
                        eaten={eaten.carbs}
                        goal={target.carbs_g}
                        tint={ZYNC.orange}
                      />
                      <MacroBar
                        label="Fat"
                        eaten={eaten.fat}
                        goal={target.fat_g}
                        tint={ZYNC.ghost}
                      />
                    </View>
                    {proteinShort ? (
                      <Body style={styles.note}>
                        Protein is short for Day {selectedProtocolDay}. Log a serving or take the post-workout card.
                      </Body>
                    ) : null}
                  </>
                )}
              </SurfaceCard>
            </View>

            {readiness.kind === "hold" ? (
              <View className="mt-3 px-5">
                <SurfaceCard className="px-4 py-3">
                  <Body style={{ fontSize: 13, color: ZYNC.ghost }}>
                    Rest day. Eat the protein target; skip the pre-workout carb bump.
                  </Body>
                </SurfaceCard>
              </View>
            ) : null}

            {showBefore ? (
              <View className="mt-3 px-5">
                <SuggestCard
                  title="Before you train"
                  foods={beforeFoods}
                  onLog={() => openLog("pre_workout", beforeFoods)}
                />
              </View>
            ) : null}

            {showAfter ? (
              <View className="mt-3 px-5">
                <SuggestCard
                  title="After you trained"
                  foods={afterFoods}
                  onLog={() => openLog("post_workout", afterFoods)}
                />
              </View>
            ) : null}

            <View className="mt-3 gap-2 px-5">
              {MEAL_SLOTS.map((slot) => (
                <MealSection
                  key={slot}
                  slot={slot}
                  entries={entries.filter((entry) => entry.slot === slot)}
                  onAdd={() => openLog(slot)}
                  onRemove={(id) => void remove(id)}
                />
              ))}
              {entries.some(
                (entry) => entry.slot === "pre_workout" || entry.slot === "post_workout",
              ) ? (
                <MealSection
                  slot="pre_workout"
                  title="Around training"
                  entries={entries.filter(
                    (entry) =>
                      entry.slot === "pre_workout" || entry.slot === "post_workout",
                  )}
                  onRemove={(id) => void remove(id)}
                />
              ) : null}
            </View>

            <Body style={styles.footer}>Photo log comes later.</Body>
          </>
        )}
      </ScrollView>

      <LogMealSheet
        open={logSlot !== null}
        slot={logSlot ?? "snack"}
        preset={preset}
        onClose={() => {
          setLogSlot(null);
          setPreset(null);
        }}
        onSave={(foods) => void saveFoods(foods, preset ? "template" : "text")}
      />
    </Screen>
  );
}

function SuggestCard({
  title,
  foods,
  onLog,
}: {
  title: string;
  foods: ParsedFood[];
  onLog: () => void;
}) {
  return (
    <SurfaceCard className="px-4 py-4">
      <Label style={styles.kicker}>{title}</Label>
      <View className="mt-2 gap-1">
        {foods.map((food) => (
          <Body key={food.name} style={{ fontSize: 13 }}>
            {food.name}
            <Text style={{ color: ZYNC.ghost }}>{`  ${food.calories} kcal`}</Text>
          </Body>
        ))}
      </View>
      <Pressable accessibilityRole="button" onPress={onLog} style={styles.logBtn}>
        <Text style={styles.logLabel}>Log this</Text>
      </Pressable>
    </SurfaceCard>
  );
}

function MealSection({
  slot,
  title,
  entries,
  onAdd,
  onRemove,
}: {
  slot: FuelSlot;
  title?: string;
  entries: FuelEntry[];
  onAdd?: () => void;
  onRemove: (id: string) => void;
}) {
  return (
    <SurfaceCard className="px-4 py-3">
      <View className="flex-row items-center justify-between">
        <Label style={styles.kicker}>{title ?? SLOT_LABEL[slot]}</Label>
        {onAdd ? (
          <Pressable accessibilityRole="button" onPress={onAdd} hitSlop={8}>
            <Text style={styles.add}>Add</Text>
          </Pressable>
        ) : null}
      </View>
      {entries.length === 0 ? (
        <Body style={styles.note}>Nothing logged.</Body>
      ) : (
        entries.map((entry) => (
          <View key={entry.id} className="mt-2 flex-row items-center justify-between gap-3">
            <Body numberOfLines={1} style={{ flex: 1, fontSize: 13 }}>
              {entry.name}
            </Body>
            <Body style={{ fontSize: 12, color: ZYNC.ghost }}>{entry.calories} kcal</Body>
            <Pressable accessibilityRole="button" onPress={() => onRemove(entry.id)} hitSlop={6}>
              <Text style={styles.remove}>Remove</Text>
            </Pressable>
          </View>
        ))
      )}
    </SurfaceCard>
  );
}

function MacroBar({
  label,
  eaten,
  goal,
  tint,
}: {
  label: string;
  eaten: number;
  goal: number;
  tint: string;
}) {
  const pct = goal > 0 ? Math.min(100, (eaten / goal) * 100) : 0;
  return (
    <View>
      <View className="flex-row items-baseline justify-between">
        <Body style={{ fontSize: 12 }}>{label}</Body>
        <Body style={{ fontSize: 11, color: ZYNC.ghost }}>
          {eaten} / {goal}g
        </Body>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${pct}%`, backgroundColor: tint }]} />
      </View>
    </View>
  );
}

function sumEntries(entries: FuelEntry[]): {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
} {
  return entries.reduce(
    (sum, entry) => ({
      calories: sum.calories + entry.calories,
      protein: sum.protein + entry.protein_g,
      carbs: sum.carbs + entry.carbs_g,
      fat: sum.fat + entry.fat_g,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  );
}

function isMissingFuelTable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /fuel_entries|fuel_targets|schema cache|does not exist|could not find/i.test(message);
}

const styles = StyleSheet.create({
  kicker: {
    fontSize: 11,
    letterSpacing: 1.4,
  },
  title: {
    fontSize: 22,
    letterSpacing: 0.3,
  },
  hero: {
    ...TYPE.clash,
    fontSize: 32,
    lineHeight: 36,
    color: ZYNC.ink,
  },
  note: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 18,
    color: ZYNC.ghost,
  },
  track: {
    marginTop: 4,
    height: 6,
    overflow: "hidden",
    borderRadius: 999,
    backgroundColor: ZYNC.line,
  },
  fill: {
    height: "100%",
    borderRadius: 999,
  },
  logBtn: {
    marginTop: 12,
    alignSelf: "flex-start",
    borderRadius: 999,
    backgroundColor: ZYNC.orange,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  logLabel: {
    ...TYPE.satoshiBold,
    fontSize: 12,
    color: ZYNC.ink,
  },
  add: {
    ...TYPE.satoshiBold,
    fontSize: 12,
    color: ZYNC.orange,
  },
  remove: {
    ...TYPE.satoshiBold,
    fontSize: 11,
    color: ZYNC.ghost,
  },
  footer: {
    marginTop: 14,
    textAlign: "center",
    fontSize: 11,
    color: ZYNC.ghost,
  },
});
