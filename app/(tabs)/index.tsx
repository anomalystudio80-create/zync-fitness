import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Link, router, useIsFocused } from "expo-router";
import { type ComponentProps, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { AvatarStage } from "@/components/avatar/AvatarStage";
import { ProtocolHud } from "@/components/ProtocolHud";
import { ActiveSessionCard } from "@/components/session/ActiveSessionCard";
import { FlexCardModal } from "@/components/session/FlexCardModal";
import { RestTimer } from "@/components/session/RestTimer";
import { ReadinessSheet } from "@/components/readiness/ReadinessSheet";
import { StreakCounter } from "@/components/streak/StreakCounter";
import { StreakSheet } from "@/components/streak/StreakSheet";
import { Screen } from "@/components/ui/Screen";
import { Body, Heading, Label } from "@/components/ui/Typography";
import { useAuth } from "@/hooks/useAuth";
import { useTodayBoard } from "@/hooks/TodayBoardProvider";
import { useUserProfile } from "@/hooks/UserProfileProvider";
import { TYPE } from "@/lib/fonts";
import { OBJECTIVE_META } from "@/lib/objectives";
import { muscleLabel } from "@/lib/muscles";
import { protocolDayMuscleGroups } from "@/lib/protocolSession";
import { easePendingWorkout } from "@/lib/easePlan";
import { describeReadiness } from "@/lib/readiness";
import { ZYNC } from "@/lib/theme";

export default function TodayScreen() {
  const { session, profile } = useAuth();
  const { bio, protocol } = useUserProfile();
  const {
    snapshot,
    pending,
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
  } = useTodayBoard();

  const objective = profile ? OBJECTIVE_META[profile.objective] : null;
  const todayFocused = useIsFocused();
  const restOpen = restNonce > 0 && todayFocused;
  const showLogger = Boolean(pending && sessionStarted);
  const scrollRef = useRef<ScrollView>(null);
  const scrolledToLogger = useRef(false);
  const [streakOpen, setStreakOpen] = useState(false);
  const [readinessOpen, setReadinessOpen] = useState(false);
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

  return (
    <Screen edges={{ bottom: false }}>
      <View className="relative flex-1 overflow-visible bg-obsidian">
      <ScrollView
        ref={scrollRef}
        className="flex-1"
        contentContainerStyle={{ paddingBottom: restOpen ? 168 : 24 }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        <View className="px-5 pt-1">
          <Label style={styles.kicker}>Today</Label>
          <Heading numberOfLines={1} style={styles.title}>
            {objective ? objective.label : "Zync"}
          </Heading>

          <View className="mt-2.5 flex-row gap-2">
            <StreakCounter profile={profile} onPress={() => setStreakOpen(true)} />
            <Chip
              icon="heart-pulse"
              tint={ZYNC.orange}
              label={readiness === null ? "—" : `${readiness}`}
              hint="ready"
              onPress={() => setReadinessOpen(true)}
            />
          </View>
        </View>

        {protocol ? (
          <View className="mt-4 px-5">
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

        <View className="mt-3 px-5">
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
              Targeting {targetMuscles.map((muscle) => muscleLabel(muscle).toLowerCase()).join(", ")} today
            </Body>
          ) : null}
        </View>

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

        <Link href="/coach" asChild>
          <Pressable style={styles.coachLink}>
            <MaterialCommunityIcons
              name="message-text-outline"
              size={16}
              color={ZYNC.steel}
            />
            <View className="flex-1">
              <Body style={styles.coachTitle}>Negotiate with coach</Body>
              <Body style={styles.coachHint}>
                Swap a lift or take recovery without leaving the protocol.
              </Body>
            </View>
            <MaterialCommunityIcons
              name="chevron-right"
              size={18}
              color={ZYNC.ghost}
            />
          </Pressable>
        </Link>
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
      </View>
    </Screen>
  );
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
      <MaterialCommunityIcons name={icon} size={13} color={tint} />
      <Text style={styles.chipValue}>{label}</Text>
      <Label style={styles.chipHint}>{hint}</Label>
    </>
  );

  if (!onPress) return <View style={styles.chip}>{body}</View>;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} ${hint}. Open readiness.`}
      onPress={onPress}
      style={styles.chip}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  kicker: {
    fontSize: 11,
    letterSpacing: 1.6,
  },
  title: {
    fontSize: 22,
    letterSpacing: 0.3,
  },
  targetHint: {
    marginTop: 8,
    fontSize: 11,
    color: ZYNC.ghost,
  },
  coachLink: {
    marginHorizontal: 20,
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: ZYNC.line,
    backgroundColor: ZYNC.surface,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  coachTitle: {
    fontSize: 13,
    color: ZYNC.ink,
  },
  coachHint: {
    marginTop: 2,
    fontSize: 11,
    color: ZYNC.ghost,
  },
  chip: {
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: ZYNC.line,
    backgroundColor: ZYNC.surface,
    paddingHorizontal: 10,
  },
  chipValue: {
    ...TYPE.satoshiBold,
    fontSize: 14,
    color: ZYNC.ink,
  },
  chipHint: {
    fontSize: 10,
    letterSpacing: 1,
  },
});
