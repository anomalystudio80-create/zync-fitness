/**
 * Unauthenticated preview of the real body-map UI (Spanish) for screenshots.
 * Query: ?model=male|female&facing=front|back&select=arms|glutes|none
 *        &scenario=mixed|recovering8&shell=today|stage
 */
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AvatarStage } from "@/components/avatar/AvatarStage";
import { PlaceholderAvatar } from "@/components/avatar/PlaceholderAvatar";
import { Text } from "@/components/ui/ScaledText";
import { setLanguage, t } from "@/i18n";
import { TYPE } from "@/lib/fonts";
import { MUSCLE_GROUPS, type MuscleGroup } from "@/lib/muscles";
import { UI, ZYNC } from "@/lib/theme";
import type { MuscleStateMap } from "@/services/database";
import type { MuscleState } from "@/types/database";

const nowIso = () => new Date().toISOString();

function row(muscle: MuscleGroup, fatigue: number): MuscleState {
  return {
    id: `preview-${muscle}`,
    user_id: "preview",
    muscle_group: muscle,
    fatigue_level: fatigue,
    growth_level: 1,
    last_updated: nowIso(),
  };
}

/**
 * Mixed sheet-like states: cooked glutes/quads, loaded shoulders, recovering
 * back/core, ready elsewhere (steel targets applied via targetMuscles in stage).
 */
function sampleStates(): Partial<MuscleStateMap> {
  const out: Partial<MuscleStateMap> = {};
  for (const muscle of MUSCLE_GROUPS) out[muscle] = row(muscle, 12);
  out.shoulders = row("shoulders", 55);
  out.triceps = row("triceps", 48);
  out.biceps = row("biceps", 42);
  out.back = row("back", 52);
  out.lats = row("lats", 48);
  out.core = row("core", 40);
  out.glutes = row("glutes", 88);
  out.quads = row("quads", 82);
  out.hamstrings = row("hamstrings", 45);
  out.calves = row("calves", 38);
  out.forearms = row("forearms", 10);
  return out;
}

/** Eight female-back zones in recovering (35–50) so the subtle amber stays readable. */
function recoveringEightStates(): Partial<MuscleStateMap> {
  const out: Partial<MuscleStateMap> = {};
  for (const muscle of MUSCLE_GROUPS) out[muscle] = row(muscle, 10);
  const recovering: MuscleGroup[] = [
    "back",
    "lats",
    "shoulders",
    "biceps",
    "triceps",
    "glutes",
    "hamstrings",
    "calves",
  ];
  const levels = [42, 46, 40, 38, 44, 48, 41, 39];
  recovering.forEach((muscle, index) => {
    out[muscle] = row(muscle, levels[index]!);
  });
  return out;
}

/** Kit QA: chest+triceps good, shoulders moderate, everything else none. */
function kitSampleStates(): Partial<MuscleStateMap> {
  const out: Partial<MuscleStateMap> = {};
  for (const muscle of MUSCLE_GROUPS) out[muscle] = row(muscle, 8);
  out.chest = row("chest", 78);
  out.triceps = row("triceps", 72);
  out.shoulders = row("shoulders", 44);
  return out;
}

/** Kit QA: adjacent leg groups all active (exclusive masks / no wash stack). */
function kitLegsStates(): Partial<MuscleStateMap> {
  const out: Partial<MuscleStateMap> = {};
  for (const muscle of MUSCLE_GROUPS) out[muscle] = row(muscle, 8);
  out.quads = row("quads", 70);
  out.glutes = row("glutes", 68);
  out.hamstrings = row("hamstrings", 55);
  out.calves = row("calves", 42);
  return out;
}

function param(value: string | string[] | undefined, fallback: string): string {
  if (Array.isArray(value)) return value[0] ?? fallback;
  return value ?? fallback;
}

export default function BodyMapPreviewScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    model?: string;
    facing?: string;
    select?: string;
    shell?: string;
    scenario?: string;
  }>();
  const [ready, setReady] = useState(false);
  const model = param(params.model, "male") === "female" ? "female" : "male";
  const facing = param(params.facing, "front") === "back" ? "back" : "front";
  const select = param(params.select, "arms");
  const shell = param(params.shell, "today");
  const scenario = param(params.scenario, "mixed");
  const states = useMemo(() => {
    if (scenario === "recovering8") return recoveringEightStates();
    if (scenario === "kit") return kitSampleStates();
    if (scenario === "kit-legs") return kitLegsStates();
    return sampleStates();
  }, [scenario]);

  const initialSelection: MuscleGroup[] | null =
    select === "arms"
      ? ["biceps", "triceps"]
      : select === "glutes"
        ? ["glutes"]
        : select === "back"
          ? ["back"]
          : select === "chest"
            ? ["chest"]
            : select === "quads"
              ? ["quads"]
              : select === "none"
                ? null
                : null;

  useEffect(() => {
    void setLanguage("es").finally(() => setReady(true));
  }, []);

  if (!ready) {
    return <View style={[styles.root, { paddingTop: insets.top }]} />;
  }

  const stage = (
    <AvatarStage
      states={states}
      caption={t("board.stillHot", { names: "glúteos y cuádriceps" })}
      height={420}
      forceModel={model}
      initialFacing={facing}
      initialSelection={initialSelection}
      targetMuscles={["core", "forearms"]}
      onMarkSore={() => {}}
      onMarkRecovered={() => {}}
      onTargetToday={() => {}}
    />
  );

  if (shell === "stage") {
    return (
      <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]} testID="body-map-preview">
        <View style={styles.stageOnly}>{stage}</View>
      </View>
    );
  }

  if (shell === "compact") {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]} testID="body-map-preview-compact">
        <View style={styles.compactCard}>
          <Text style={styles.compactTitle}>{t("today.bodyMap")}</Text>
          <PlaceholderAvatar states={states} sex={model} facing={facing} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root} testID="body-map-preview">
      <View style={[styles.phone, { paddingTop: Math.max(insets.top, 12) }]}>
        <View style={styles.statusRow}>
          <Text style={styles.statusTime}>9:41</Text>
          <View style={styles.statusIcons}>
            <MaterialCommunityIcons name="wifi" size={14} color={ZYNC.ink} />
            <MaterialCommunityIcons name="battery" size={16} color={ZYNC.ink} />
          </View>
        </View>

        <View style={styles.header}>
          <Text style={styles.brand}>Zync</Text>
          <Text style={styles.headerSub}>{t("tabs.today")}</Text>
        </View>

        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <View style={styles.mapCard}>
            <View style={styles.mapHeader}>
              <View style={styles.mapIcon}>
                <MaterialCommunityIcons name="human" size={18} color={ZYNC.ember} />
              </View>
              <Text style={styles.mapTitle}>{t("today.bodyMap")}</Text>
              <MaterialCommunityIcons name="chevron-up" size={20} color={ZYNC.ghost} />
            </View>
          </View>
          <View style={styles.stageWrap}>{stage}</View>
        </ScrollView>

        <View style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
          {(
            [
              ["white-balance-sunny", "tabs.today", true],
              ["message-text-outline", "tabs.coach", false],
              ["chart-timeline-variant", "tabs.progress", false],
              ["food-apple-outline", "tabs.fuel", false],
              ["account-outline", "tabs.profile", false],
            ] as const
          ).map(([icon, label, on]) => (
            <Pressable key={label} style={styles.tabItem}>
              <View style={[styles.tabIcon, on && styles.tabIconOn]}>
                <MaterialCommunityIcons name={icon} size={22} color={on ? ZYNC.orange : UI.muted} />
              </View>
              <Text style={[styles.tabLabel, on && styles.tabLabelOn]}>{t(label)}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ZYNC.obsidian },
  phone: { flex: 1, backgroundColor: ZYNC.obsidian },
  statusRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 22,
    marginBottom: 8,
  },
  statusTime: { ...TYPE.satoshiBold, fontSize: 14, color: ZYNC.ink },
  statusIcons: { flexDirection: "row", gap: 8, alignItems: "center" },
  header: { paddingHorizontal: 20, marginBottom: 12 },
  brand: { ...TYPE.clash, fontSize: 28, color: ZYNC.ink, letterSpacing: -0.6 },
  headerSub: { ...TYPE.satoshi, fontSize: 13, color: ZYNC.ghost, marginTop: 2 },
  scroll: { paddingHorizontal: 16, paddingBottom: 24 },
  mapCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: UI.glassBorder,
    backgroundColor: UI.glassFill,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  mapHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  mapIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,69,58,0.14)",
  },
  mapTitle: { ...TYPE.satoshiBold, flex: 1, fontSize: 15, color: ZYNC.ink },
  stageWrap: { marginTop: 10 },
  stageOnly: { flex: 1, padding: 12, justifyContent: "center" },
  compactCard: {
    margin: 20,
    padding: 16,
    borderRadius: 18,
    backgroundColor: UI.glassFill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: UI.glassBorder,
    alignItems: "center",
  },
  compactTitle: { ...TYPE.satoshiBold, fontSize: 14, color: ZYNC.ink, marginBottom: 12 },
  tabBar: {
    flexDirection: "row",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(14,15,21,0.97)",
    paddingTop: 6,
    minHeight: 72,
  },
  tabItem: { flex: 1, alignItems: "center", gap: 2 },
  tabIcon: {
    width: 44,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  tabIconOn: { backgroundColor: "rgba(255,92,0,0.14)" },
  tabLabel: { ...TYPE.satoshiBold, fontSize: 10, color: UI.muted, letterSpacing: 0.3 },
  tabLabelOn: { color: ZYNC.orange },
});
