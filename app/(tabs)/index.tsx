import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router, useIsFocused } from "expo-router";
import { type ComponentProps, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { AvatarStage } from "@/components/avatar/AvatarStage";
import { ProtocolHud } from "@/components/ProtocolHud";
import { ActiveSessionCard } from "@/components/session/ActiveSessionCard";
import { AdjustSheet } from "@/components/session/AdjustSheet";
import { FlexCardModal } from "@/components/session/FlexCardModal";
import { RestTimer } from "@/components/session/RestTimer";
import { TodayPrimaryCard } from "@/components/session/TodayPrimaryCard";
import { ReadinessSheet } from "@/components/readiness/ReadinessSheet";
import { StreakCounter } from "@/components/streak/StreakCounter";
import { StreakSheet } from "@/components/streak/StreakSheet";
import { GlowCard } from "@/components/ui/GlowCard";
import { IconRow, IconTile } from "@/components/ui/IconRow";
import { Pill } from "@/components/ui/Pill";
import { Screen } from "@/components/ui/Screen";
import { PageHeader } from "@/components/ui/SectionHeading";
import { Body, Label } from "@/components/ui/Typography";
import { useAuth } from "@/hooks/useAuth";
import { useTodayBoard } from "@/hooks/TodayBoardProvider";
import { useUserProfile } from "@/hooks/UserProfileProvider";
import { TYPE } from "@/lib/fonts";
import { OBJECTIVE_META } from "@/lib/objectives";
import { muscleLabel } from "@/lib/muscles";
import { protocolDayMuscleGroups } from "@/lib/protocolSession";
import { easePendingWorkout } from "@/lib/easePlan";
import { describeReadiness } from "@/lib/readiness";
import {
  previewEquipmentSwap,
  previewMissedYesterday,
  previewShortSession,
  type AdjustmentPreview,
} from "@/lib/sessionAdjustments";
import { ZYNC } from "@/lib/theme";
import { t, useI18n } from "@/i18n";
import { today } from "@/lib/dates";

type AdjustKind = "shorten" | "missed" | "equipment";

export default function TodayScreen() {
  useI18n();
  const { session, profile } = useAuth();
  const { bio, protocol, protocolStatus, protocolError, saveBioProfile } = useUserProfile();
  const {
    snapshot,
    pending,
    todaySession,
    logging,
    caption,
    readiness,
    finishToday,
    markSore,
    markRecovered,
    targetToday,
    targetMuscles,
    flexCard,
    dismissFlexCard,
    restNonce,
    startRest,
    clearRest,
    recentWorkouts,
    sessionStarted,
    startProtocolSession,
    selectProtocolDay,
    selectedProtocolDay,
    loggedToday,
    sleep,
    setSleep,
    chat,
    yesterdayWorkout,
    sessionRecap,
    applyPendingDraft,
    applyMissedYesterday,
  } = useTodayBoard();

  const objective = profile ? OBJECTIVE_META[profile.objective] : null;
  const todayFocused = useIsFocused();
  const restOpen = restNonce > 0 && todayFocused;
  const showLogger = Boolean(pending && sessionStarted);
  const scrollRef = useRef<ScrollView>(null);
  const scrolledToLogger = useRef(false);
  const [streakOpen, setStreakOpen] = useState(false);
  const [readinessOpen, setReadinessOpen] = useState(false);
  const [showProtocol, setShowProtocol] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [adjustKind, setAdjustKind] = useState<AdjustKind | null>(null);
  const [preview, setPreview] = useState<AdjustmentPreview | null>(null);
  const [adjusting, setAdjusting] = useState(false);
  const readinessView = useMemo(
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
  const easedPlan = pending ? easePendingWorkout(pending) : null;
  const protocolDay = protocol?.split.find((entry) => entry.day === selectedProtocolDay);
  const mapTargets = [
    ...new Set([
      ...(protocolDay ? protocolDayMuscleGroups(protocolDay) : []),
      ...targetMuscles,
    ]),
  ];

  const startAndRevealLogger = () => {
    scrolledToLogger.current = false;
    startProtocolSession();
  };

  const openAdjust = (kind: AdjustKind) => {
    setAdjustKind(kind);
    if (kind === "shorten") setPreview(previewShortSession(pending));
    else if (kind === "missed") {
      setPreview(
        previewMissedYesterday({
          today: today(),
          todayWorkout: todaySession,
          yesterdayWorkout,
          sessionStarted,
        }),
      );
    } else setPreview(null);
  };

  const confirmAdjust = async () => {
    if (!preview?.ok) return;
    setAdjusting(true);
    try {
      if (preview.kind === "missed-reschedule") await applyMissedYesterday(preview.plan);
      else await applyPendingDraft(preview.draft);
      setAdjustKind(null);
      setPreview(null);
    } finally {
      setAdjusting(false);
    }
  };

  return (
    <Screen edges={{ bottom: false }} glow>
      <View className="relative flex-1 overflow-visible">
      <ScrollView
        ref={scrollRef}
        className="flex-1"
        contentContainerStyle={{ paddingBottom: restOpen ? 168 : 24 }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        <View className="px-5 pt-1">
          <PageHeader kicker={t("tabs.today")} title={objective ? objective.label : "Zync"} />

          <View className="mt-3.5 flex-row gap-2">
            <StreakCounter profile={profile} onPress={() => setStreakOpen(true)} />
            <Chip
              icon="heart-pulse"
              tint={ZYNC.orange}
              label={readiness === null ? "—" : `${readiness}`}
              hint={t("today.ready")}
              onPress={() => setReadinessOpen(true)}
            />
          </View>
        </View>

        <View className="mt-5 px-5">
          <TodayPrimaryCard
            pending={pending}
            todaySession={todaySession}
            history={recentWorkouts}
            started={sessionStarted}
            loggedToday={loggedToday}
            recap={sessionRecap}
            loading={protocolStatus === "loading"}
            error={protocolError}
            onStart={startAndRevealLogger}
            onRetry={
              bio && !protocol
                ? () =>
                    void saveBioProfile(bio, {
                      equipment: profile?.equipment,
                      session_minutes: profile?.session_minutes,
                    })
                : undefined
            }
          />
        </View>

        {!loggedToday && !showLogger ? (
          <View className="mt-3 px-5 flex-row flex-wrap gap-2">
            {pending ? (
              <AdjustChip icon="timer-sand" label={t("adjust.shortChip")} onPress={() => openAdjust("shorten")} />
            ) : null}
            <AdjustChip icon="calendar-refresh-outline" label={t("adjust.missedChip")} onPress={() => openAdjust("missed")} />
            {pending ? (
              <AdjustChip icon="swap-horizontal" label={t("adjust.equipChip")} onPress={() => openAdjust("equipment")} />
            ) : null}
          </View>
        ) : null}

        {showLogger && pending ? (
          <View
            className="mt-3 px-5"
            onLayout={(event) => {
              if (scrolledToLogger.current) return;
              scrolledToLogger.current = true;
              const y = event.nativeEvent.layout.y;
              scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true });
            }}
          >
            <ActiveSessionCard
              key={pending.id}
              workout={pending}
              onFinish={(logs, feedback) => finishToday(logs, feedback)}
              onSetLogged={startRest}
              logging={logging}
            />
          </View>
        ) : null}

        <View className="mt-4 px-5">
          <GlowCard accent="steel" contentStyle={styles.rowCard}>
            <IconRow
              icon="message-text-outline"
              tint={ZYNC.steel}
              title={t("today.negotiate")}
              subtitle={t("today.negotiateHint")}
              chevron
              accessibilityRole="link"
              onPress={() => router.push("/coach")}
            />
          </GlowCard>
        </View>

        {protocol ? (
          <View className="mt-3 px-5">
            <GlowCard contentStyle={styles.rowCard}>
              <IconRow
                icon="calendar-week"
                title={t("today.protocolSection")}
                onPress={() => setShowProtocol((open) => !open)}
                right={
                  <MaterialCommunityIcons
                    name={showProtocol ? "chevron-up" : "chevron-down"}
                    size={20}
                    color={ZYNC.ghost}
                  />
                }
              />
            </GlowCard>
            {showProtocol ? (
              <View className="mt-2">
                <ProtocolHud
                  protocol={protocol}
                  bio={bio}
                  recentWorkouts={recentWorkouts}
                  canStart={Boolean(pending)}
                  started={sessionStarted}
                  loggedToday={loggedToday}
                  selectedDay={selectedProtocolDay}
                  onStart={startAndRevealLogger}
                  onSelectDay={selectProtocolDay}
                />
              </View>
            ) : null}
          </View>
        ) : null}

        <View className="mt-3 px-5">
          <GlowCard contentStyle={styles.rowCard}>
            <IconRow
              icon="human"
              tint={ZYNC.ember}
              title={t("today.bodyMap")}
              onPress={() => setShowMap((open) => !open)}
              right={
                <MaterialCommunityIcons
                  name={showMap ? "chevron-up" : "chevron-down"}
                  size={20}
                  color={ZYNC.ghost}
                />
              }
            />
          </GlowCard>
          {showMap ? (
            <View className="mt-2">
              <AvatarStage
                states={snapshot?.byMuscle ?? {}}
                caption={caption}
                height={400}
                targetMuscles={mapTargets}
                onMarkSore={markSore}
                onMarkRecovered={markRecovered}
                onTargetToday={targetToday}
              />
              {targetMuscles.length > 0 ? (
                <Body style={styles.targetHint}>
                  {t("board.targeting", {
                    names: targetMuscles.map((muscle) => muscleLabel(muscle).toLowerCase()).join(", "),
                  })}
                </Body>
              ) : null}
            </View>
          ) : null}
        </View>
      </ScrollView>
      {restOpen ? (
        <RestTimer key={restNonce} onDismiss={clearRest} />
      ) : null}
      <FlexCardModal data={flexCard} onClose={dismissFlexCard} />
      <StreakSheet
        open={streakOpen}
        profile={profile}
        userId={session?.userId ?? null}
        onClose={() => setStreakOpen(false)}
      />
      <ReadinessSheet
        open={readinessOpen}
        view={readinessView}
        pending={Boolean(pending)}
        started={sessionStarted}
        loggedToday={loggedToday}
        onClose={() => setReadinessOpen(false)}
        onStart={startAndRevealLogger}
        onSwitchDay={selectProtocolDay}
        onAskCoach={() => {
          setReadinessOpen(false);
          router.push("/coach");
        }}
        onSleep={setSleep}
        onEase={
          easedPlan
            ? () => {
                chat.offerEasierPlan?.(easedPlan);
                router.push("/coach");
              }
            : undefined
        }
      />
      <AdjustSheet
        open={adjustKind !== null}
        kind={adjustKind}
        pending={pending}
        preview={preview}
        confirming={adjusting}
        onClose={() => {
          setAdjustKind(null);
          setPreview(null);
        }}
        onConfirm={() => void confirmAdjust()}
        onPickLift={(name) =>
          setPreview(previewEquipmentSwap(pending, name, profile?.equipment ?? []))
        }
      />
      </View>
    </Screen>
  );
}

function AdjustChip({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: ComponentProps<typeof MaterialCommunityIcons>["name"];
  onPress: () => void;
}) {
  return <Pill label={label} icon={icon} tone="ghost" onPress={onPress} accessibilityLabel={label} />;
}

function Chip({
  icon,
  tint,
  label,
  hint,
  onPress,
}: {
  icon: ComponentProps<typeof MaterialCommunityIcons>["name"];
  tint: string;
  label: string;
  hint: string;
  onPress?: () => void;
}) {
  const body = (
    <>
      <IconTile icon={icon} tint={tint} size={28} />
      <Text style={styles.chipValue}>{label}</Text>
      <Label style={styles.chipHint}>{hint}</Label>
    </>
  );

  if (!onPress) return <View style={styles.chip}>{body}</View>;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("today.openReadiness", { label, hint })}
      onPress={onPress}
      style={styles.chip}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  targetHint: {
    marginTop: 8,
    fontSize: 11,
    color: ZYNC.ghost,
  },
  chip: {
    height: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,92,0,0.30)",
    backgroundColor: "rgba(28,30,38,0.85)",
    paddingLeft: 10,
    paddingRight: 14,
  },
  rowCard: {
    paddingVertical: 2,
    paddingHorizontal: 14,
  },
  chipValue: {
    ...TYPE.clash,
    fontSize: 17,
    color: ZYNC.ink,
  },
  chipHint: {
    fontSize: 10,
    letterSpacing: 1,
  },
});
