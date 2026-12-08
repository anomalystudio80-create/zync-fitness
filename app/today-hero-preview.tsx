/**
 * Unauthenticated preview of the Hoy hero card for screenshots.
 * Query: ?title=short|long&kind=clear|around|hold|baseline&score=100
 *        &layout=after|before&shell=pick|done
 * `before` recreates the old standalone readiness row under the card.
 */
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ReadinessPill } from "@/components/today/ReadinessPill";
import { TodayDoneCard, TodayHeader, TodayPickCard, WeekCard } from "@/components/today/TodayHero";
import { Text } from "@/components/ui/ScaledText";
import { IconTile } from "@/components/ui/IconRow";
import { Label } from "@/components/ui/Typography";
import { setLanguage, t } from "@/i18n";
import { TYPE } from "@/lib/fonts";
import type { ReadinessKind } from "@/lib/readiness";
import { readinessAccent } from "@/lib/readiness";
import { UI, ZYNC } from "@/lib/theme";
import type { WeekSummary } from "@/lib/weekProgress";

function param(value: string | string[] | undefined, fallback: string): string {
  if (Array.isArray(value)) return value[0] ?? fallback;
  return value ?? fallback;
}

const WEEK: WeekSummary = {
  done: 2,
  target: 4,
  doneBeforeToday: 2,
  completedToday: false,
  kcal: 840,
  activeMinutes: 95,
  days: Array.from({ length: 7 }, (_, index) => ({
    date: `2026-12-0${index + 1}`,
    done: index < 2,
    isToday: index === 1,
    future: index > 1,
  })),
};

const SHORT_TITLE = "Tren inferior";
const LONG_TITLE = "Tren inferior + core y movilidad de cadera (sesión larga)";

export default function TodayHeroPreviewScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    title?: string;
    kind?: string;
    score?: string;
    layout?: string;
    shell?: string;
  }>();
  const [ready, setReady] = useState(false);
  const titleMode = param(params.title, "short");
  const kind = (param(params.kind, "clear") as ReadinessKind) || "clear";
  const score = Number.parseInt(param(params.score, "100"), 10);
  const layout = param(params.layout, "after");
  const shell = param(params.shell, "pick");
  const workoutName = titleMode === "long" ? LONG_TITLE : SHORT_TITLE;
  const tint = readinessAccent(kind);
  const scoreValue = Number.isFinite(score) ? score : 100;
  const doneShell = shell === "done";

  useEffect(() => {
    void setLanguage("es").finally(() => setReady(true));
  }, []);

  if (!ready) {
    return <View style={[styles.root, { paddingTop: insets.top }]} />;
  }

  const pickPill =
    layout === "after" && !doneShell ? (
      <ReadinessPill score={scoreValue} kind={kind} variant="onOrange" onPress={() => {}} />
    ) : null;
  const donePill = (
    <ReadinessPill score={scoreValue} kind={kind} variant="surface" onPress={() => {}} />
  );

  return (
    <View style={styles.root} testID="today-hero-preview">
      <View style={[styles.phone, { paddingTop: Math.max(insets.top, 12) }]}>
        <View style={styles.statusRow}>
          <Text style={styles.statusTime}>9:41</Text>
          <MaterialCommunityIcons name="battery" size={16} color={ZYNC.ink} />
        </View>
        <View style={styles.pad}>
          <TodayHeader
            greeting="Buenas tardes"
            title={doneShell ? "¡Bien hecho, Ana!" : "¿Listo, Ana?"}
            streak={4}
            checkedIn={doneShell}
            celebrate={false}
            celebrated={doneShell}
            onStreakPress={() => {}}
          />
          <WeekCard summary={{ ...WEEK, completedToday: doneShell, done: doneShell ? 3 : 2 }} celebrate={false} />
          {doneShell ? (
            <TodayDoneCard
              name={workoutName}
              meta="20 min · 118 kcal"
              streak={4}
              note="Siguiente: Día 2 del protocolo."
              onCoach={() => {}}
              readiness={donePill}
            />
          ) : (
            <TodayPickCard
              name={workoutName}
              meta="20 min · 118 kcal"
              coachLabel={t("todayHero.talkCoach")}
              onCoach={() => {}}
              primaryLabel={t("todayHero.startWorkout")}
              onPrimary={() => {}}
              readiness={pickPill}
            />
          )}
          {layout === "before" && !doneShell ? (
            <View style={styles.legacyRow} testID="legacy-readiness-row">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("today.openReadiness", {
                  label: `${scoreValue}`,
                  hint: t("today.ready"),
                })}
                onPress={() => {}}
                style={styles.legacyChip}
              >
                <IconTile icon="heart-pulse" tint={tint} size={28} />
                <Text style={styles.legacyValue}>{scoreValue}</Text>
                <Label style={styles.legacyHint}>{t("today.ready")}</Label>
              </Pressable>
            </View>
          ) : null}
          {!doneShell ? (
            <View style={styles.adjustRow} testID="adjust-chips">
              <View style={styles.adjustChip}>
                <Text style={styles.adjustText}>{t("adjust.shortChip")}</Text>
              </View>
              <View style={styles.adjustChip}>
                <Text style={styles.adjustText}>{t("adjust.missedChip")}</Text>
              </View>
              <View style={styles.adjustChip}>
                <Text style={styles.adjustText}>{t("adjust.equipChip")}</Text>
              </View>
            </View>
          ) : null}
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
    marginBottom: 4,
  },
  statusTime: { ...TYPE.satoshiBold, fontSize: 14, color: ZYNC.ink },
  pad: { paddingHorizontal: 20, paddingBottom: 24 },
  legacyRow: { marginTop: 16, flexDirection: "row", flexWrap: "wrap", gap: 8 },
  legacyChip: {
    minHeight: 52,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,92,0,0.30)",
    backgroundColor: ZYNC.surface,
    paddingLeft: 10,
    paddingRight: 14,
  },
  legacyValue: { ...TYPE.clash, fontSize: 17, color: ZYNC.ink },
  legacyHint: { fontSize: 10, letterSpacing: 1 },
  adjustRow: { marginTop: 12, flexDirection: "row", flexWrap: "wrap", gap: 8 },
  adjustChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    backgroundColor: ZYNC.surface,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  adjustText: { ...TYPE.satoshiBold, fontSize: 12, color: ZYNC.ghost },
});
