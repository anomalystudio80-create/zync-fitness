import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import Animated, { FadeInDown, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CoachAvatar } from "@/components/chat/CoachAvatar";
import { GradientButton } from "@/components/ui/GradientButton";
import { HeroGlow } from "@/components/ui/HeroGlow";
import { ProgressRing } from "@/components/ui/ProgressRing";
import { Text } from "@/components/ui/ScaledText";
import { Body, Heading } from "@/components/ui/Typography";
import { useAuth } from "@/hooks/useAuth";
import { useUserProfile } from "@/hooks/UserProfileProvider";
import { useI18n } from "@/i18n";
import { TYPE } from "@/lib/fonts";
import { COACH_TONE_LABEL_KEY } from "@/lib/coachStyle";
import { OBJECTIVE_META } from "@/lib/objectives";
import { firstName, revealDays, type RevealDay } from "@/lib/onboardingPlan";
import { trackPaywallEvent } from "@/lib/paywallEvents";
import { useCoachStyle } from "@/services/deviceStores";
import { planBuildNext, planBuildSteps, STEP_MS } from "@/lib/planBuild";
import { EQUIPMENT_LABELS, EXPERIENCE_LABELS } from "@/lib/profilePrefs";
import { useSubscription } from "@/lib/subscription";
import { UI, ZYNC } from "@/lib/theme";

/**
 * Shown once after onboarding: steps check off from the athlete's real answers,
 * then the plan-framed paywall (which keeps its close button). Premium users
 * go straight to Today.
 */
export function PlanBuildingScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const { profile } = useAuth();
  const { protocol, protocolStatus } = useUserProfile();
  const { isPremium } = useSubscription();
  const started = useRef(Date.now());
  const [done, setDone] = useState(0);
  const navigated = useRef(false);
  // "Tu plan está listo": the real generated week, shown before any paywall.
  const [reveal, setReveal] = useState<{ days: RevealDay[]; next: "paywall" | "home" } | null>(null);
  const coachStyle = useCoachStyle();
  const days = useMemo(() => revealDays(protocol?.split), [protocol]);

  const leave = (next: "paywall" | "home") => {
    if (next === "home") {
      if (router.canGoBack()) router.back();
      else router.replace("/(tabs)");
    } else {
      router.replace({ pathname: "/paywall", params: { moment: "plan-ready" } });
    }
  };

  const steps = useMemo(
    () =>
      planBuildSteps(
        {
          goalLabel: profile ? OBJECTIVE_META[profile.objective]?.label ?? null : null,
          levelLabel: profile ? EXPERIENCE_LABELS[profile.experience] ?? null : null,
          equipmentLabels: (profile?.equipment ?? []).map((item) => EQUIPMENT_LABELS[item]).filter(Boolean),
          sessionMinutes: profile?.session_minutes ?? null,
          dayTitles: protocol?.split.map((day) => day.title).filter(Boolean) ?? [],
        },
        t,
      ),
    [profile, protocol, t],
  );

  useEffect(() => {
    const tick = setInterval(() => {
      setDone((count) => Math.min(count + 1, steps.length));
      const next = planBuildNext({
        elapsedMs: Date.now() - started.current,
        stepCount: steps.length,
        planLoading: protocolStatus === "loading",
        isPremium,
      });
      if (next === "wait" || navigated.current) return;
      navigated.current = true;
      clearInterval(tick);
      if (days) {
        setReveal({ days, next });
        return;
      }
      // No plan to show (it timed out): keep the old hand-off.
      leave(next);
    }, STEP_MS);
    return () => clearInterval(tick);
  }, [days, isPremium, protocolStatus, steps.length]);

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(t("planBuild.title"));
  }, [t]);

  useEffect(() => {
    if (!reveal) return;
    AccessibilityInfo.announceForAccessibility(t("planBuild.revealTitle"));
    trackPaywallEvent("plan_reveal_shown", { days: reveal.days.length, next: reveal.next });
  }, [reveal, t]);

  if (reveal) {
    const name = firstName(profile?.display_name);
    const summary = [
      profile ? OBJECTIVE_META[profile.objective]?.label : null,
      profile ? EXPERIENCE_LABELS[profile.experience] : null,
      profile?.session_minutes ? t("onb.minutesOption", { minutes: profile.session_minutes }) : null,
    ].filter(Boolean) as string[];
    return (
      <View style={[styles.root, { paddingTop: insets.top + 28, paddingBottom: insets.bottom + 16 }]}>
        <HeroGlow height={460 + insets.top} variant="strong" focusY={0.3} />
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 16 }}>
          <Animated.View entering={reduceMotion ? undefined : FadeInDown.duration(420)} style={{ alignItems: "center" }}>
            <ProgressRing size={64} stroke={6} progress={1} durationMs={STEP_MS} glow>
              <MaterialCommunityIcons name="check" size={26} color={ZYNC.ink} />
            </ProgressRing>
          </Animated.View>
          <Text style={[styles.kicker, { marginTop: 14 }]}>{t("planBuild.revealKicker")}</Text>
          <Heading accessibilityRole="header" style={styles.title}>
            {name ? t("planBuild.revealTitleNamed", { name }) : t("planBuild.revealTitle")}
          </Heading>
          <Body style={styles.sub}>{t("planBuild.revealSub")}</Body>
          {summary.length > 0 ? <Text style={styles.summary}>{summary.join(" · ")}</Text> : null}

          <View style={[styles.list, { marginTop: 20 }]}>
            {reveal.days.map((day, index) => (
              <Animated.View
                key={`${day.day}-${day.title}`}
                entering={reduceMotion ? undefined : FadeInDown.delay(160 + index * 140).duration(380)}
                style={[styles.dayRow, index > 0 && styles.rowDivider]}
              >
                <View style={styles.dayBadge}>
                  <Text style={styles.dayBadgeText}>{t("planBuild.revealDay", { day: day.day })}</Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.step} numberOfLines={1}>{day.title}</Text>
                  {day.focus ? <Text style={styles.dayFocus} numberOfLines={1}>{day.focus}</Text> : null}
                  {day.exerciseCount > 0 ? (
                    <Text style={styles.dayExercises} numberOfLines={2}>
                      {t("planBuild.revealExercises", { count: day.exerciseCount })}
                      {day.preview.length > 0 ? ` · ${day.preview.join(", ")}` : ""}
                    </Text>
                  ) : null}
                </View>
              </Animated.View>
            ))}
          </View>
          <View style={styles.coachLine}>
            <CoachAvatar size={28} />
            <Text style={styles.dayFocus}>{t("planBuild.revealCoach", { tone: t(COACH_TONE_LABEL_KEY[coachStyle.tone]) })}</Text>
          </View>
        </ScrollView>
        <GradientButton
          label={reveal.next === "home" ? t("planBuild.revealCtaPremium") : t("planBuild.revealCta")}
          icon="arrow-right"
          onPress={() => leave(reveal.next)}
        />
      </View>
    );
  }

  const progress = steps.length > 0 ? done / steps.length : 0;

  const percent = Math.round(progress * 100);

  return (
    <View style={[styles.root, { paddingTop: insets.top + 36, paddingBottom: insets.bottom + 24 }]}>
      {/* Keeps the paywall glow: this screen hands straight off to the plan-framed paywall. */}
      <HeroGlow height={460 + insets.top} variant="strong" focusY={0.3} />
      <Text style={styles.kicker}>{t("planBuild.kicker")}</Text>
      <Heading accessibilityRole="header" style={styles.title}>
        {t("planBuild.title")}
      </Heading>
      <Body style={styles.sub}>{t("planBuild.subhead")}</Body>

      <View
        style={styles.ringWrap}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: percent }}
      >
        <ProgressRing size={148} stroke={12} progress={progress} durationMs={STEP_MS} glow={progress >= 1}>
          <Text style={styles.percent} maxFontSizeMultiplier={1.15}>
            {percent}
            <Text style={styles.percentSign}>%</Text>
          </Text>
        </ProgressRing>
      </View>

      <View style={styles.list}>
        {steps.map((label, index) => {
          const checked = index < done;
          const active = index === done;
          return (
            <Animated.View
              key={label}
              entering={reduceMotion ? undefined : FadeInDown.delay(index * 120).duration(360)}
              style={[styles.row, index > 0 && styles.rowDivider]}
            >
              <View style={[styles.check, checked && styles.checkOn, active && styles.checkActive]}>
                {checked ? (
                  <MaterialCommunityIcons name="check" size={14} color={ZYNC.ink} />
                ) : active ? (
                  <ActivityIndicator size="small" color={ZYNC.orange} style={{ transform: [{ scale: 0.7 }] }} />
                ) : null}
              </View>
              <Text style={[styles.step, !checked && !active && { color: ZYNC.ghost }]}>{label}</Text>
            </Animated.View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ZYNC.obsidian, paddingHorizontal: 24 },
  kicker: { ...TYPE.satoshi, fontSize: 14, letterSpacing: 0.15, color: UI.peach, textAlign: "center" },
  title: { marginTop: 6, fontSize: 32, lineHeight: 36, letterSpacing: -0.9, textAlign: "center" },
  sub: { marginTop: 8, fontSize: 15, lineHeight: 21, color: ZYNC.ghost, textAlign: "center" },
  ringWrap: { marginTop: 28, alignItems: "center" },
  percent: { ...TYPE.clash, fontSize: 40, lineHeight: 44, color: ZYNC.ink, letterSpacing: -1 },
  percentSign: { ...TYPE.clash, fontSize: 20, color: ZYNC.ghost },
  list: {
    marginTop: 28,
    borderRadius: UI.radius.card,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    backgroundColor: "rgba(28,30,38,0.86)",
    paddingHorizontal: 16,
    paddingVertical: 4,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: UI.glassBorder },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: UI.muted,
  },
  checkOn: { backgroundColor: ZYNC.orange, borderColor: ZYNC.orange },
  checkActive: { borderColor: ZYNC.orange },
  step: { ...TYPE.satoshiBold, flex: 1, fontSize: 15, lineHeight: 20, color: ZYNC.ink },
  summary: { ...TYPE.satoshiBold, marginTop: 10, fontSize: 13, color: UI.peach, textAlign: "center" },
  dayRow: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 13 },
  dayBadge: {
    borderRadius: 999,
    backgroundColor: "rgba(255,92,0,0.16)",
    paddingHorizontal: 9,
    paddingVertical: 4,
    marginTop: 1,
  },
  dayBadgeText: { ...TYPE.satoshiBold, fontSize: 11, letterSpacing: 0.4, color: ZYNC.orange },
  dayFocus: { ...TYPE.satoshi, marginTop: 2, fontSize: 13, lineHeight: 18, color: ZYNC.ghost },
  dayExercises: { ...TYPE.satoshi, marginTop: 4, fontSize: 12, lineHeight: 17, color: ZYNC.ghost },
  coachLine: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 16 },
});
