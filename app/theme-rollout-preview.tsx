/**
 * Unauthenticated preview for v5 split-theme rollout screenshots.
 * ?screen=preworkout|workout|rest|hoy|rutinas|progress|profile|bodymap|complete  &kind=phul|full_body
 */
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AvatarStage } from "@/components/avatar/AvatarStage";
import { ActiveRoutineCard } from "@/components/routines/ActiveRoutineCard";
import { RestTimer } from "@/components/session/RestTimer";
import { PreWorkoutSheet } from "@/components/session/PreWorkoutSheet";
import { WorkoutCompleteModal, type WorkoutCompleteInfo } from "@/components/session/WorkoutCompleteModal";
import { WorkoutPlayer } from "@/components/session/WorkoutPlayer";
import {
  HoyMergedHero,
  HoyStatsRow,
  type HoyExploreVariant,
} from "@/components/today/HoyMergedHero";
import { TodayHeader, TodayReadinessRow, WeekCard } from "@/components/today/TodayHero";
import { GlowCard } from "@/components/ui/GlowCard";
import { IconRow } from "@/components/ui/IconRow";
import { Pill } from "@/components/ui/Pill";
import { PageHeader, SectionHeading } from "@/components/ui/SectionHeading";
import { ScreenBackground } from "@/components/ui/ScreenBackground";
import { Text } from "@/components/ui/ScaledText";
import { ThemePanel } from "@/components/ui/ThemePanel";
import { Body, Heading } from "@/components/ui/Typography";
import { ForceSplitTheme, useSplitTheme } from "@/hooks/SplitThemeProvider";
import { setLanguage, t } from "@/i18n";
import type { FlexCardData } from "@/lib/flexCard";
import { TYPE } from "@/lib/fonts";
import {
  buildActiveWeekDays,
  isSplitKind,
  SPLIT_OPTIONS,
  type CustomRoutine,
  type SplitKind,
} from "@/lib/routines";
import type { SplitThemeId } from "@/lib/splitTheme";
import { makeTheme } from "@/lib/splitTheme";
import { UI, ZYNC } from "@/lib/theme";
import { splitMinutes, type WeekSummary } from "@/lib/weekProgress";
import type { WorkoutExercise, WorkoutWithExercises } from "@/types/database";

function param(value: string | string[] | undefined, fallback: string): string {
  if (Array.isArray(value)) return value[0] ?? fallback;
  return value ?? fallback;
}

function lift(partial: Partial<WorkoutExercise> & Pick<WorkoutExercise, "id" | "exercise_name">): WorkoutExercise {
  return {
    workout_id: "preview-wo",
    sets: 3,
    reps: 10,
    weight_used: 40,
    time_minutes: null,
    target_muscles: ["chest"],
    position: 0,
    ...partial,
  };
}

const PREVIEW_WORKOUT: WorkoutWithExercises = {
  id: "preview-wo",
  user_id: "preview",
  type: "Workout",
  status: "Pending",
  date: "2026-12-10",
  user_feedback: null,
  created_at: "2026-12-10T12:00:00Z",
  exercises: [
    lift({ id: "e1", exercise_name: "Press banca", position: 0, sets: 4, reps: 8, weight_used: 60 }),
    lift({ id: "e2", exercise_name: "Remo con barra", position: 1, sets: 3, reps: 10, weight_used: 50 }),
    lift({ id: "e3", exercise_name: "Press militar", position: 2, sets: 3, reps: 10, weight_used: 30 }),
  ],
};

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

function HoyPreview({
  title,
  kind,
  explore,
}: {
  title: string;
  kind: SplitThemeId;
  explore?: HoyExploreVariant | null;
}) {
  const theme = useSplitTheme();
  const insets = useSafeAreaInsets();
  const neutral = kind === "brand";
  const { hours, minutes } = splitMinutes(WEEK.activeMinutes);
  const activeLabel = hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
  // Free AI protocol is a 3-day plan until the athlete picks a Premium split.
  const freeWeek = useMemo<WeekSummary>(
    () => ({
      ...WEEK,
      target: 3,
      done: 2,
      days: WEEK.days.map((day, index) => ({
        ...day,
        // Mon / Wed / Fri planned for the default 3-day protocol.
        done: index === 0 || index === 2 ? day.done : false,
      })),
    }),
    [],
  );
  const week = neutral ? freeWeek : WEEK;
  const weekDays = useMemo(() => {
    const split = kind === "brand" ? null : (kind as SplitKind);
    const trainingDays = neutral
      ? 3
      : split != null
        ? (SPLIT_OPTIONS.find((row) => row.kind === split)?.defaultDays ?? undefined)
        : undefined;
    const mapped = buildActiveWeekDays(split, { trainingDays });
    const planned = mapped.flatMap((day, index) => (day.planned ? [index] : []));
    const todayIndex = planned[Math.min(1, planned.length - 1)] ?? 2;
    const doneIndexes = planned.filter((d) => d < todayIndex).slice(0, 2);
    return buildActiveWeekDays(split, { trainingDays, todayIndex, doneIndexes });
  }, [kind, neutral]);
  const subtitle = neutral
    ? `${t("todayHero.minutes", { count: 45 })} · ${t("todayHero.exercises", { count: 6 })}`
    : `${t("todayHero.minutes", { count: 45 })} · ${t("todayHero.exercises", { count: 6 })} · ${theme.ghost}`;
  // English workout name for free / explore previews (Pedro: keep lift names EN).
  const workoutName = neutral ? "Push" : title;

  return (
    <View
      style={[styles.root, { paddingTop: insets.top + 8 }]}
      testID={
        explore
          ? `theme-rollout-hoy-explore-${explore}`
          : neutral
            ? "theme-rollout-hoy-free"
            : "theme-rollout-hoy"
      }
    >
      {neutral ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: ZYNC.obsidian }]} />
      ) : (
        <ScreenBackground color={theme.a} secondary={theme.b} variant="stage" style={StyleSheet.absoluteFill} />
      )}
      <View style={{ paddingHorizontal: 20 }}>
        <TodayHeader
          greeting="Buenos días"
          title="Listo para entrenar"
          streak={6}
          checkedIn={false}
          celebrate={false}
          celebrated={false}
          onStreakPress={() => undefined}
        />
        <HoyMergedHero
          name={workoutName}
          subtitle={subtitle}
          week={week}
          weekDays={weekDays}
          coachLabel={t("todayHero.talkCoach")}
          onCoach={() => undefined}
          primaryLabel={t("todayHero.startWorkout")}
          onPrimary={() => undefined}
          exploreVariant={explore ?? undefined}
        />
        <HoyStatsRow kcal={week.kcal} activeLabel={activeLabel} emphasize={neutral} />
        {!neutral ? (
          <>
            <TodayReadinessRow
              score={93}
              kind="clear"
              headline={t("readinessLib.clear")}
              onPress={() => undefined}
            />
            <View style={styles.quickRow}>
              <Pill label={t("adjust.shortChip")} icon="timer-sand" tone="ghost" onPress={() => undefined} />
              <Pill label={t("adjust.missedChip")} icon="calendar-refresh-outline" tone="ghost" onPress={() => undefined} />
              <Pill label={t("adjust.equipChip")} icon="swap-horizontal" tone="ghost" onPress={() => undefined} />
            </View>
          </>
        ) : null}
      </View>
    </View>
  );
}

function BodyMapPreview() {
  const theme = useSplitTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingTop: insets.top + 12, paddingHorizontal: 20 }]} testID="theme-rollout-bodymap">
      <ScreenBackground color={theme.a} secondary={theme.b} variant="heat" style={StyleSheet.absoluteFill} />
      <AvatarStage
        states={{
          chest: {
            id: "c",
            user_id: "preview",
            muscle_group: "chest",
            fatigue_level: 62,
            growth_level: 1,
            last_updated: "2026-12-10T12:00:00Z",
          },
          shoulders: {
            id: "s",
            user_id: "preview",
            muscle_group: "shoulders",
            fatigue_level: 28,
            growth_level: 1,
            last_updated: "2026-12-10T12:00:00Z",
          },
          quads: {
            id: "q",
            user_id: "preview",
            muscle_group: "quads",
            fatigue_level: 12,
            growth_level: 1,
            last_updated: "2026-12-10T12:00:00Z",
          },
        }}
        caption="Hoy: pecho y hombros"
        targetMuscles={["chest", "shoulders"]}
        height={420}
        forceModel="male"
      />
    </View>
  );
}

function RestDockPreview() {
  const theme = useSplitTheme();
  return (
    <View style={styles.root} testID="theme-rollout-rest">
      <ScreenBackground color={theme.a} secondary={theme.b} variant="focus" style={StyleSheet.absoluteFill} />
      <RestTimer onDismiss={() => undefined} />
    </View>
  );
}

function ProgressPreview() {
  const theme = useSplitTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]} testID="theme-rollout-progress">
      <ScreenBackground color={theme.a} secondary={theme.b} variant="data" style={StyleSheet.absoluteFill} />
      <View style={{ paddingHorizontal: 20 }}>
        <PageHeader kicker={t("tabs.progress")} title={t("progress.history")} />
        <WeekCard summary={WEEK} celebrate={false} style={{ marginTop: 16 }} />
        <View style={{ marginTop: 12, flexDirection: "row", gap: 10 }}>
          {[
            { label: t("streak.label"), value: "6", hint: "Racha" },
            { label: t("progress.trained"), value: "2", hint: t("progress.thisWeek") },
            { label: t("streak.rest"), value: "1", hint: t("progress.checkIns") },
          ].map((chip) => (
            <View key={chip.label} style={styles.progressChip}>
              <Text style={styles.progressChipValue}>{chip.value}</Text>
              <Text style={styles.progressChipLabel}>{chip.label}</Text>
              <Text style={styles.progressChipHint}>{chip.hint}</Text>
            </View>
          ))}
        </View>
        <ThemePanel style={{ marginTop: 12 }}>
          <Text style={styles.progressKicker}>{t("recap.thisWeek")}</Text>
          <Heading style={{ marginTop: 8, fontSize: 20 }}>
            {t("recap.weekCounts", { sessions: 2, training: 2, rest: 0 })}
          </Heading>
          <Body style={{ marginTop: 10, fontSize: 13, color: ZYNC.ghost }}>
            Listo para el siguiente bloque.
          </Body>
        </ThemePanel>
        <GlowCard style={{ marginTop: 12 }} contentStyle={{ paddingVertical: 8, paddingHorizontal: 12 }}>
          <IconRow icon="dumbbell" title="Press banca" subtitle="4×8 · 60 kg" />
        </GlowCard>
      </View>
    </View>
  );
}

function ProfilePreview() {
  const theme = useSplitTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]} testID="theme-rollout-profile">
      <ScreenBackground color={theme.a} secondary={theme.b} variant="data" style={StyleSheet.absoluteFill} />
      <View style={{ paddingHorizontal: 20 }}>
        <PageHeader kicker={t("profile.label")} title={t("profileUi.title")} />
        <View style={styles.profileHero}>
          <View style={styles.profileIdentity}>
            <View style={[styles.profileAvatar, { backgroundColor: theme.a }]}>
              <Text style={styles.profileAvatarLetter}>P</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Heading style={{ fontSize: 22 }}>Pedro</Heading>
              <Body style={{ marginTop: 2, fontSize: 13, color: ZYNC.ghost }}>pedro@zync.app</Body>
            </View>
          </View>
        </View>
        <SectionHeading label={t("routines.listTitle")} style={{ marginTop: 22 }} />
        <GlowCard style={{ marginTop: 10 }} contentStyle={{ paddingVertical: 4, paddingHorizontal: 8 }}>
          <IconRow
            icon="view-grid-outline"
            title={t("routines.pickSplit")}
            subtitle={t("routines.pickSplitHint")}
          />
        </GlowCard>
        <GlowCard style={{ marginTop: 10 }} contentStyle={{ paddingVertical: 4, paddingHorizontal: 8 }}>
          <IconRow icon="account-cog-outline" title={t("profile.equipment")} subtitle="Full gym" />
        </GlowCard>
        <View style={styles.coachBanner}>
          <MaterialCommunityIcons name="lightning-bolt" size={18} color={theme.hi} />
          <Text style={{ flex: 1, ...TYPE.satoshiBold, fontSize: 13, color: ZYNC.ink }}>
            {t("paywall.coachRemaining", { count: 3 })}
          </Text>
          <Pill label={t("paywall.upgrade")} tone="solid" />
        </View>
      </View>
    </View>
  );
}

function previewRoutineName(kind: SplitThemeId): string {
  // Mock-v2 titles: "PHUL de Pedro", "PPL de Pedro", "Arnold de Pedro"…
  if (kind === "ppl_3" || kind === "ppl_6") return "PPL de Pedro";
  if (kind === "upper_lower") return "Upper/Lower de Pedro";
  if (kind === "full_body") return "Full Body de Pedro";
  const ghost = makeTheme(kind).ghost;
  return `${ghost} de Pedro`;
}

function previewRoutine(kind: SplitThemeId, title: string): CustomRoutine {
  const splitKind = kind === "brand" ? "custom" : kind;
  const dayCount =
    kind !== "brand" ? (SPLIT_OPTIONS.find((row) => row.kind === kind)?.defaultDays ?? 4) : 4;
  return {
    id: `preview-${kind}`,
    name: previewRoutineName(kind),
    splitKind,
    source: kind === "brand" ? "custom" : "template",
    days: Array.from({ length: dayCount }, (_, index) => ({
      id: `d${index + 1}`,
      day: index + 1,
      name: index === 0 ? title : `Día ${index + 1}`,
      focus: index === 0 ? title : "",
      exercises: [],
    })),
    createdAt: "2026-12-10T12:00:00Z",
    updatedAt: "2026-12-10T12:00:00Z",
  };
}

/** Demo strip matching mock-v2: a couple completed, today ring, planned dashes. */
function previewWeekDays(kind: SplitThemeId) {
  const split = kind === "brand" ? null : (kind as SplitKind);
  const trainingDays =
    split != null ? (SPLIT_OPTIONS.find((row) => row.kind === split)?.defaultDays ?? undefined) : undefined;
  const mapped = buildActiveWeekDays(split, { trainingDays });
  const planned = mapped.flatMap((day, index) => (day.planned ? [index] : []));
  const todayIndex = planned[Math.min(2, planned.length - 1)] ?? 2;
  const doneIndexes = planned.filter((d) => d < todayIndex).slice(0, 2);
  return buildActiveWeekDays(split, { trainingDays, todayIndex, doneIndexes });
}

function RutinasPreview({ kind, title }: { kind: SplitThemeId; title: string }) {
  const theme = useSplitTheme();
  const insets = useSafeAreaInsets();
  const routine = useMemo(() => previewRoutine(kind, title), [kind, title]);
  const weekDays = useMemo(() => previewWeekDays(kind), [kind]);
  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]} testID="theme-rollout-rutinas">
      <ScreenBackground color={theme.a} secondary={theme.b} variant="stage" style={StyleSheet.absoluteFill} />
      <View style={{ paddingHorizontal: 20 }}>
        <PageHeader title={t("routines.listTitle")} />
        <ActiveRoutineCard
          routine={routine}
          weekDays={weekDays}
          onPress={() => undefined}
          onOpenEditor={() => undefined}
        />
        <View style={styles.rutinasActions}>
          <View style={[styles.rutinasChip, { borderColor: `${theme.a}73`, backgroundColor: `${theme.a}1F` }]}>
            <Text style={[styles.rutinasChipText, { color: theme.hi }]}>{t("routines.pickSplit")}</Text>
          </View>
          <View style={styles.rutinasChip}>
            <Text style={styles.rutinasChipText}>{t("routines.createRoutine")}</Text>
          </View>
        </View>
        <Text style={styles.rutinasSaved}>{t("routines.section")}</Text>
      </View>
    </View>
  );
}

function parseExplore(value: string): HoyExploreVariant | null {
  // V3 shipped as the free default — only discarded directions stay previewable.
  if (value === "v1" || value === "v2" || value === "v4") return value;
  return null;
}

export default function ThemeRolloutPreviewScreen() {
  const params = useLocalSearchParams<{ screen?: string; kind?: string; explore?: string }>();
  const [ready, setReady] = useState(false);
  const screen = param(params.screen, "preworkout");
  const kindParam = param(params.kind, "phul");
  const explore = parseExplore(param(params.explore, ""));
  const themeId: SplitThemeId =
    kindParam === "brand" || explore
      ? "brand"
      : isSplitKind(kindParam)
        ? (kindParam as SplitKind)
        : "phul";
  const title =
    themeId === "brand"
      ? "Push"
      : themeId === "full_body"
        ? "Full Body A"
        : themeId === "upper_lower"
          ? "Upper"
          : themeId === "ppl_3" || themeId === "ppl_6"
            ? "Push"
            : themeId === "arnold"
              ? "Chest + Back"
              : themeId === "bro"
                ? "Chest"
                : themeId === "phul"
                  ? "Power Upper"
                  : "Hoy";

  useEffect(() => {
    void setLanguage("es").then(() => setReady(true));
  }, []);

  const flex: FlexCardData = useMemo(
    () => ({
      title,
      volumeKg: 4200,
      durationMin: 48,
      streak: 6,
      readinessBefore: 72,
      readinessAfter: 58,
      frontMuscles: ["chest", "shoulders"],
      backMuscles: ["lats"],
      insight: "Subiste carga en press banca.",
      isRecovery: false,
      recapLines: ["Serie estrella: press banca 4×8", "Descanso promedio 90s"],
    }),
    [title],
  );

  const completeInfo: WorkoutCompleteInfo = useMemo(
    () => ({ name: title, kcal: 312, exerciseCount: 3 }),
    [title],
  );

  const body = useMemo(() => {
    if (!ready) return null;
    if (screen === "workout") {
      return (
        <WorkoutPlayer
          workout={PREVIEW_WORKOUT}
          title={title}
          visible
          logging={false}
          previewReps={5}
          onMinimize={() => undefined}
          onFinish={() => undefined}
        />
      );
    }
    if (screen === "rest") {
      return (
        <WorkoutPlayer
          workout={PREVIEW_WORKOUT}
          title={title}
          visible
          logging={false}
          previewPhase="rest"
          onMinimize={() => undefined}
          onFinish={() => undefined}
        />
      );
    }
    if (screen === "rest-dock") {
      return <RestDockPreview />;
    }
    if (screen === "hoy") {
      return <HoyPreview title={title} kind={themeId} explore={explore} />;
    }
    if (screen === "rutinas") {
      return <RutinasPreview kind={themeId} title={title} />;
    }
    if (screen === "progress") {
      return <ProgressPreview />;
    }
    if (screen === "profile") {
      return <ProfilePreview />;
    }
    if (screen === "bodymap") {
      return <BodyMapPreview />;
    }
    if (screen === "complete") {
      return <WorkoutCompleteModal data={flex} info={completeInfo} onClose={() => undefined} />;
    }
    return (
      <PreWorkoutSheet
        visible
        workout={PREVIEW_WORKOUT}
        title={title}
        minutes={45}
        seed="2026-12-10"
        onClose={() => undefined}
        onReady={() => undefined}
        onCoach={() => undefined}
      />
    );
  }, [completeInfo, explore, flex, ready, screen, themeId, title]);

  if (!ready) return <View style={styles.root} testID="theme-rollout-preview" />;

  return (
    <View style={styles.root} testID="theme-rollout-preview">
      <ForceSplitTheme id={themeId}>{body}</ForceSplitTheme>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ZYNC.obsidian },
  quickRow: { marginTop: 12, flexDirection: "row", flexWrap: "wrap", gap: 8 },
  rutinasActions: { marginTop: 16, flexDirection: "row", flexWrap: "wrap", gap: 8 },
  rutinasChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
    backgroundColor: "rgba(28,30,38,0.88)",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  rutinasChipText: { ...TYPE.satoshiBold, fontSize: 13, color: ZYNC.ink },
  rutinasSaved: {
    ...TYPE.satoshiBold,
    marginTop: 22,
    fontSize: 13,
    letterSpacing: 1.1,
    textTransform: "uppercase",
    color: ZYNC.ghost,
  },
  progressChip: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    backgroundColor: "rgba(28,30,38,0.92)",
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  progressChipValue: { ...TYPE.clash, fontSize: 24, letterSpacing: -0.5, color: ZYNC.ink },
  progressChipLabel: { ...TYPE.satoshiBold, marginTop: 4, fontSize: 12, color: UI.softInk },
  progressChipHint: { ...TYPE.satoshi, marginTop: 2, fontSize: 11, color: ZYNC.ghost },
  progressKicker: {
    ...TYPE.satoshiBold,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    color: ZYNC.ghost,
  },
  profileHero: {
    marginTop: 16,
    borderRadius: UI.radius.hero,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    backgroundColor: "rgba(28,30,38,0.92)",
    padding: 18,
  },
  profileIdentity: { flexDirection: "row", alignItems: "center", gap: 14 },
  profileAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  profileAvatarLetter: { ...TYPE.clash, fontSize: 22, color: ZYNC.ink },
  coachBanner: {
    marginTop: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    backgroundColor: "rgba(28,30,38,0.92)",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
});
