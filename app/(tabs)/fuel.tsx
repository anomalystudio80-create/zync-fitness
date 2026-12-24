import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/ScaledText";

import { LogMealSheet } from "@/components/fuel/LogMealSheet";
import { MacrosCompleteModal } from "@/components/fuel/MacrosCompleteModal";
import { NutritionDashboard } from "@/components/nutrition/NutritionDashboard";
import { markDailyFlag, readDailyFlag } from "@/lib/dailyFlags";
import { macroRings, macrosComplete, shouldShowMacroComplete, type MacroRing } from "@/lib/fuel/macroComplete";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { ProgressRing } from "@/components/ui/ProgressRing";
import { Screen } from "@/components/ui/Screen";
import { EmptyState, ErrorState, InlineError } from "@/components/ui/StateViews";
import { GradientButton } from "@/components/ui/GradientButton";
import { PageHeader } from "@/components/ui/SectionHeading";
import { SurfaceCard } from "@/components/ui/SurfaceCard";
import { Body, Label } from "@/components/ui/Typography";
import { useAuth } from "@/hooks/useAuth";
import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import { useTodayBoard } from "@/hooks/TodayBoardProvider";
import { useUserProfile } from "@/hooks/UserProfileProvider";
import { addDays, formatHudDate, today } from "@/lib/dates";
import { TYPE } from "@/lib/fonts";
import {
  mealReadyToSave,
  type ParsedFood,
} from "@/lib/fuel/parseMealText";
import { fuelDraftsFromFoods } from "@/lib/fuel/saveMeal";
import { sumFuelDay } from "@/lib/fuel/totals";
import { afterSessionFoods, beforeSessionFoods } from "@/lib/fuel/suggestions";
import { foodDisplayName } from "@/lib/fuel/displayName";
import { createId } from "@/lib/id";
import { computeFuelTarget, type ComputedFuelTarget } from "@/lib/fuel/targets";
import { describeReadiness } from "@/lib/readiness";
import { ZYNC } from "@/lib/theme";
import { hidesCalories, hidesMacros } from "@/lib/nutritionIntelligence/calorieVisibility";
import { buildNutritionDashboard } from "@/lib/nutritionIntelligence/dashboard";
import { n1EventsFromFuel } from "@/lib/nutritionIntelligence/fromFuel";
import { buildRepeatMealPayload, memoryStorageKey, type MealMemoryTemplateV1 } from "@/lib/nutritionIntelligence/mealMemory";
import { readCalorieVisibility } from "@/lib/nutritionIntelligence/prefs";
import {
  addFuelEntries,
  deleteFuelEntry,
  fetchFuelEntries,
  fetchFuelEntriesInRange,
  fetchFuelTarget,
} from "@/services/database";
import type { FuelEntry, FuelSlot, FuelSource, FuelTarget } from "@/types/database";
import { t, useI18n } from "@/i18n";

const MEAL_SLOTS: FuelSlot[] = ["breakfast", "lunch", "dinner", "snack"];

const SLOT_LABEL: Record<FuelSlot, string> = {
  get breakfast() { return t("fuel.slot.breakfast"); },
  get lunch() { return t("fuel.slot.lunch"); },
  get dinner() { return t("fuel.slot.dinner"); },
  get snack() { return t("fuel.slot.snack"); },
  get pre_workout() { return t("fuel.beforeTraining"); },
  get post_workout() { return t("fuel.afterTraining"); },
};

export default function FuelScreen() {
  useI18n();
  const theme = useSplitTheme();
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
  const [weekEntries, setWeekEntries] = useState<FuelEntry[]>([]);
  const [calorieMode, setCalorieMode] = useState<"standard" | "macros_only" | "qualitative">("standard");
  const [memories, setMemories] = useState<MealMemoryTemplateV1[]>([]);
  const [repeatingId, setRepeatingId] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [logSlot, setLogSlot] = useState<FuelSlot | null>(null);
  const [preset, setPreset] = useState<ParsedFood[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session) {
      setEntries([]);
      setSavedTarget(null);
      return;
    }
    try {
      const day = today();
      const [target, rows, week, modeRaw] = await Promise.all([
        fetchFuelTarget(session.userId),
        fetchFuelEntries(session.userId, day),
        fetchFuelEntriesInRange(session.userId, addDays(day, -6), day),
        readCalorieVisibility(session.userId),
      ]);
      setSavedTarget(target);
      setEntries(rows);
      setWeekEntries(week);
      setCalorieMode(modeRaw);
      try {
        const raw = await AsyncStorage.getItem(memoryStorageKey(session.userId));
        setMemories(raw ? (JSON.parse(raw) as MealMemoryTemplateV1[]) : []);
      } catch {
        setMemories([]);
      }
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
  const eaten = useMemo(() => sumFuelDay(entries), [entries]);
  const [macroShownOn, setMacroShownOn] = useState<string | null | undefined>(undefined);
  const [macroReward, setMacroReward] = useState<MacroRing[] | null>(null);

  useEffect(() => {
    setMacroShownOn(undefined);
    if (!session) return;
    let live = true;
    void readDailyFlag(session.userId, "macros-complete").then((value) => {
      if (live) setMacroShownOn(value);
    });
    return () => {
      live = false;
    };
  }, [session]);

  // "¡Macros completados!" once per day, when calories + protein land on target.
  useEffect(() => {
    if (!session || !target || macroShownOn === undefined || logSlot || macroReward) return;
    const day = today();
    if (hidesCalories(calorieMode)) return;
    if (!shouldShowMacroComplete({ complete: macrosComplete(eaten, target), today: day, shownOn: macroShownOn })) return;
    setMacroShownOn(day);
    setMacroReward(macroRings(eaten, target));
    void markDailyFlag(session.userId, "macros-complete", day);
  }, [calorieMode, eaten, logSlot, macroReward, macroShownOn, session, target]);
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
    // Protein is a known-foods lower bound while an item lacks macros; don't nag on it.
    eaten.macrosComplete &&
    eaten.calories >= target!.calories * 0.5 &&
    eaten.protein < target!.protein_g;

  const openLog = (slot: FuelSlot, foods: ParsedFood[] | null = null) => {
    setPreset(foods);
    setLogSlot(slot);
  };

  const saveFoods = async (foods: ParsedFood[], source: FuelSource) => {
    if (!session || !logSlot || busy || !mealReadyToSave(foods)) return;
    setBusy(true);
    setSaveError(null);
    try {
      const drafts = fuelDraftsFromFoods({
        foods,
        source,
        slot: logSlot,
        date: today(),
      });
      await addFuelEntries(session.userId, drafts);
      setLogSlot(null);
      setPreset(null);
      await load();
    } catch (error) {
      if (isMissingFuelTable(error)) setSchemaMissing(true);
      else setSaveError(t("fuel.saveError"));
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

  const hideKcal = hidesCalories(calorieMode);
  const hideMacro = hidesMacros(calorieMode);
  const dashboard = useMemo(() => {
    if (!session) return null;
    return buildNutritionDashboard({
      userId: session.userId,
      events: n1EventsFromFuel({
        userId: session.userId,
        entries: weekEntries,
        target: savedTarget,
      }),
      localDate: today(),
      mode: calorieMode,
      objective: profile?.objective,
    });
  }, [calorieMode, profile?.objective, savedTarget, session, weekEntries]);

  const repeatMemory = async (memory: MealMemoryTemplateV1) => {
    if (!session || repeatingId) return;
    setRepeatingId(memory.meal_memory_id);
    try {
      const mealId = createId();
      const payload = buildRepeatMealPayload(memory, {
        meal_memory_id: memory.meal_memory_id,
        meal_id: mealId,
        local_date: today(),
        recorded_timezone: "America/Bogota",
        eaten_at: new Date().toISOString(),
        slot: memory.default_slot ?? "lunch",
        scale: 1,
        idempotency_key: `meal_logged:${mealId}`,
      });
      await addFuelEntries(
        session.userId,
        payload.items.map((row) => ({
          date: payload.local_date,
          slot: payload.slot,
          name: row.name,
          calories: row.calories,
          protein_g: row.protein_g ?? 0,
          carbs_g: row.carbs_g ?? 0,
          fat_g: row.fat_g ?? 0,
          grams: row.grams,
          source: "template" as const,
        })),
      );
      await load();
    } finally {
      setRepeatingId(null);
    }
  };

  return (
    <Screen edges={{ bottom: false }} glow="data">
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 28 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="px-5 pt-1">
          <PageHeader kicker={t("tabs.fuel")} title={formatHudDate(today())} />
        </View>

        {schemaMissing ? (
          <View className="mt-4 px-5">
            <ErrorState icon="database-alert-outline" title={t("fuel.migrationTitle")} body={t("fuel.migrationBody")} />
          </View>
        ) : (
          <>
            {saveError ? (
              <View className="mt-4 px-5">
                <InlineError message={saveError} />
              </View>
            ) : null}
            {dashboard ? (
              <View className="mt-4 px-5">
                <NutritionDashboard
                  model={dashboard}
                  memories={memories}
                  onRepeatMemory={(memory) => void repeatMemory(memory)}
                  repeatingId={repeatingId}
                />
              </View>
            ) : null}
            <View className="mt-4 px-5">
              <SurfaceCard className="px-4 py-4">
                {!target ? (
                  <EmptyState
                    variant="plain"
                    compact
                    icon="target"
                    title={t("fuel.noTargetTitle")}
                    body={t("fuel.noTargetBody")}
                  />
                ) : (
                  <>
                    <View style={styles.heroRow}>
                      <ProgressRing
                        size={84}
                        stroke={9}
                        progress={hideKcal ? 0 : target.calories > 0 ? Math.min(1, eaten.calories / target.calories) : 0}
                        glow={!hideKcal && overBy <= 0 && eaten.calories >= target.calories * 0.95}
                        colors={[theme.a, theme.b]}
                        glowColor={theme.a}
                      >
                        <MaterialCommunityIcons name="fire" size={24} color={overBy > 0 && !hideKcal ? ZYNC.ember : theme.hi} />
                      </ProgressRing>
                      <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      style={styles.hero}
                      accessibilityLabel={hideKcal ? t("nutrition.a11yHidden") : undefined}
                    >
                      {hideKcal
                        ? t("nutrition.energyHidden")
                        : overBy > 0
                          ? t("fuel.overBy", { n: overBy })
                          : t("fuel.left", { n: Math.max(0, target.calories - eaten.calories) })}
                    </Text>
                    <Body style={styles.note}>
                      {hideKcal
                        ? t("nutrition.visibilityHint")
                        : overBy > 0
                          ? t("fuel.overNote")
                          : approximate
                            ? t("fuel.approxNote")
                            : t("fuel.loggedNote", { eaten: eaten.calories, target: target.calories })}
                    </Body>
                    {eaten.incompleteCount > 0 ? (
                      // One kcal-only food no longer blanks the day: bars sum the known foods,
                      // and this small note says how many items still lack macros.
                      <Body style={styles.partialNote}>
                        {t("fuel.macrosPartial", { count: eaten.incompleteCount })}
                      </Body>
                    ) : null}
                      </View>
                    </View>
                    {hideMacro ? null : (
                    <View className="mt-4 gap-2.5">
                      <MacroBar
                        label={t("fuel.protein")}
                        eaten={eaten.protein}
                        goal={target.protein_g}
                        tint={ZYNC.steel}
                      />
                      <MacroBar
                        label={t("fuel.carbs")}
                        eaten={eaten.carbs}
                        goal={target.carbs_g}
                        tint={theme.hi}
                      />
                      <MacroBar
                        label={t("fuel.fat")}
                        eaten={eaten.fat}
                        goal={target.fat_g}
                        tint={ZYNC.ghost}
                      />
                    </View>
                    )}
                    {proteinShort && !hideMacro ? (
                      <Body style={styles.note}>
                        {t("fuel.proteinShort", { day: selectedProtocolDay })}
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
                    {t("fuel.restDay")}
                  </Body>
                </SurfaceCard>
              </View>
            ) : null}

            {showBefore ? (
              <View className="mt-3 px-5">
                <SuggestCard
                  title={t("fuel.slot.pre_workout")}
                  foods={beforeFoods}
                  hideKcal={hideKcal}
                  onLog={() => openLog("pre_workout", beforeFoods)}
                />
              </View>
            ) : null}

            {showAfter ? (
              <View className="mt-3 px-5">
                <SuggestCard
                  title={t("fuel.slot.post_workout")}
                  foods={afterFoods}
                  hideKcal={hideKcal}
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
                  hideKcal={hideKcal}
                  onAdd={() => openLog(slot)}
                  onRemove={(id) => void remove(id)}
                />
              ))}
              {entries.some(
                (entry) => entry.slot === "pre_workout" || entry.slot === "post_workout",
              ) ? (
                <MealSection
                  slot="pre_workout"
                  title={t("fuel.aroundTraining")}
                  entries={entries.filter(
                    (entry) =>
                      entry.slot === "pre_workout" || entry.slot === "post_workout",
                  )}
                  hideKcal={hideKcal}
                  onRemove={(id) => void remove(id)}
                />
              ) : null}
            </View>

            <Body style={styles.footer}>{t("fuel.photoFooter")}</Body>
          </>
        )}
      </ScrollView>

      <LogMealSheet
        open={logSlot !== null}
        slot={logSlot ?? "snack"}
        hideKcal={hideKcal}
        preset={preset}
        onClose={() => {
          setLogSlot(null);
          setPreset(null);
        }}
        onSave={(foods) => void saveFoods(foods, preset ? "template" : "text")}
      />
    <MacrosCompleteModal
        rings={macroReward}
        name={profile?.display_name?.trim().split(/\s+/)[0] ?? null}
        onClose={() => setMacroReward(null)}
      />
    </Screen>
  );
}

function SuggestCard({
  title,
  foods,
  onLog,
  hideKcal = false,
}: {
  title: string;
  foods: ParsedFood[];
  onLog: () => void;
  hideKcal?: boolean;
}) {
  return (
    <SurfaceCard className="px-4 py-4">
      <Label style={styles.kicker}>{title}</Label>
      <View className="mt-2 gap-1">
        {foods.map((food) => (
          <Body key={food.name} style={{ fontSize: 13 }}>
            {foodDisplayName(food.name)}
            <Text style={{ color: ZYNC.ghost }}>
              {hideKcal
                ? `  ${t("nutrition.energyHidden")}`
                : food.calories == null
                  ? `  ${t("fuel.kcalUnknown")}`
                  : `  ${food.calories} kcal`}
            </Text>
          </Body>
        ))}
      </View>
      <GradientButton
        label={t("fuel.logThis")}
        leadingIcon="plus"
        size="md"
        onPress={onLog}
        style={{ marginTop: 14 }}
      />
    </SurfaceCard>
  );
}

function MealSection({
  slot,
  title,
  entries,
  onAdd,
  onRemove,
  hideKcal = false,
}: {
  slot: FuelSlot;
  title?: string;
  entries: FuelEntry[];
  onAdd?: () => void;
  onRemove: (id: string) => void;
  hideKcal?: boolean;
}) {
  return (
    <SurfaceCard className="px-4 py-3">
      <View className="flex-row items-center justify-between">
        <Label style={styles.kicker}>{title ?? SLOT_LABEL[slot]}</Label>
        {onAdd ? (
          <Pressable accessibilityRole="button" onPress={onAdd} hitSlop={8}>
            <Text style={styles.add}>{t("fuel.add")}</Text>
          </Pressable>
        ) : null}
      </View>
      {entries.length === 0 ? (
        <Body style={styles.note}>{t("fuel.nothingLogged")}</Body>
      ) : (
        entries.map((entry) => (
          <View key={entry.id} className="mt-2 flex-row items-center justify-between gap-3">
            <Body numberOfLines={1} style={{ flex: 1, fontSize: 13 }}>
              {foodDisplayName(entry.name)}
            </Body>
            <Body style={{ fontSize: 12, color: ZYNC.ghost }}>
              {hideKcal
                ? t("nutrition.energyHidden")
                : entry.source === "manual" &&
                    entry.protein_g === 0 &&
                    entry.carbs_g === 0 &&
                    entry.fat_g === 0
                  ? `${entry.calories} kcal · ${t("fuel.macrosAwaiting")}`
                  : `${entry.calories} kcal`}
            </Body>
            <Pressable accessibilityRole="button" onPress={() => onRemove(entry.id)} hitSlop={6}>
              <Text style={styles.remove}>{t("fuel.remove")}</Text>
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
  incomplete = false,
}: {
  label: string;
  eaten: number;
  goal: number;
  tint: string;
  incomplete?: boolean;
}) {
  const pct = incomplete ? 0 : goal > 0 ? Math.min(100, (eaten / goal) * 100) : 0;
  return (
    <View>
      <View className="flex-row items-baseline justify-between">
        <Body style={{ fontSize: 12 }}>{label}</Body>
        <Body style={{ fontSize: 11, color: ZYNC.ghost }}>
          {incomplete ? `${t("fuel.kcalAwaiting")} · ${goal}g` : `${eaten} / ${goal}g`}
        </Body>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${pct}%`, backgroundColor: tint }]} />
      </View>
    </View>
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
  heroRow: { flexDirection: "row", alignItems: "center", gap: 16 },
  hero: {
    ...TYPE.clash,
    fontSize: 32,
    lineHeight: 38,
    color: ZYNC.ink,
  },
  note: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 18,
    color: ZYNC.ghost,
  },
  partialNote: {
    marginTop: 4,
    fontSize: 12,
    lineHeight: 16,
    color: ZYNC.orange,
  },
  track: {
    marginTop: 4,
    height: 8,
    overflow: "hidden",
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  fill: {
    height: "100%",
    borderRadius: 999,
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
