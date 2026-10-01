import { type ReactNode, useEffect, useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Body, Heading, Label } from "@/components/ui/Typography";
import { TYPE } from "@/lib/fonts";
import type { ReadinessBandItem, ReadinessView } from "@/lib/readiness";
import { SLEEP_NIGHTS, type SleepNight } from "@/lib/sleepCheck";
import { ZYNC } from "@/lib/theme";
import type { ProtocolDay } from "@/services/aiCoach";

export function ReadinessSheet({
  open,
  view,
  pending,
  started,
  loggedToday,
  onClose,
  onStart,
  onSwitchDay,
  onAskCoach,
  onSleep,
  onEase,
}: {
  open: boolean;
  view: ReadinessView;
  pending: boolean;
  started: boolean;
  loggedToday: boolean;
  onClose: () => void;
  onStart: () => void;
  onSwitchDay: (day: ProtocolDay) => void;
  onAskCoach: () => void;
  onSleep: (night: SleepNight) => void;
  /** Present when a rough night can drop one set from the pending session. */
  onEase?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const canStart = pending && !loggedToday && !started;
  const showStart = canStart && (view.kind === "clear" || view.kind === "baseline");
  const showAnyway = canStart && view.kind === "around" && !view.switchTo;
  const showSwitch = !loggedToday && view.kind === "around" && view.switchTo !== null;
  const showRest =
    view.kind === "hold" && !loggedToday && !started;
  const showEase =
    view.sleep === "rough" && pending && !started && !loggedToday && Boolean(onEase);

  const sheet = (
    <Pressable
      accessibilityLabel="Dismiss readiness"
      onPress={onClose}
      style={styles.overlay}
    >
      <Pressable
        onPress={(event) => event.stopPropagation()}
        className="rounded-t-3xl border-t border-line bg-obsidian px-5 pt-4"
        style={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }}
      >
        <View className="mb-4 items-center">
          <View className="h-1 w-10 rounded-full bg-line" />
        </View>

        <Label style={styles.kicker}>Readiness</Label>
        <Heading style={styles.headline}>{view.headline}</Heading>

        {view.score !== null ? (
          <View className="mt-4">
            <Text style={styles.score}>{view.score}</Text>
            <Body style={styles.caption}>
              Average recovery across 12 groups. 100 means nothing is still sore.
              Not a medical reading.
            </Body>
          </View>
        ) : null}

        <Label style={[styles.kicker, { marginTop: 18 }]}>Sleep</Label>
        <View style={styles.sleepRow}>
          {SLEEP_NIGHTS.map((night) => {
            const selected = view.sleep === night;
            return (
              <Pressable
                key={night}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => onSleep(night)}
                style={[styles.sleepChip, selected && styles.sleepChipOn]}
              >
                <Text style={[styles.sleepLabel, selected && styles.sleepLabelOn]}>
                  {sleepLabel(night)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View className="mt-5 gap-3">
          <Band title="Load" tint={ZYNC.steel} items={view.load} empty="Nothing fresh on this day." />
          <Band
            title="Wait"
            tint={ZYNC.orange}
            items={view.wait}
            empty="No group is still on the clock."
            withEta
          />
          <Band title="Avoid" tint={ZYNC.ember} items={view.avoid} empty="Nothing to skip." />
        </View>

        {view.protocolLine ? (
          <Body style={styles.protocol} numberOfLines={2}>
            {view.protocolLine}
          </Body>
        ) : null}

        {started && !loggedToday ? (
          <View style={[styles.cta, styles.ctaQuiet]}>
            <Text style={styles.ctaLabel}>Logging now</Text>
          </View>
        ) : null}

        {showStart ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              onClose();
              onStart();
            }}
            style={styles.cta}
          >
            <Text style={styles.ctaLabel}>Start workout</Text>
          </Pressable>
        ) : null}

        {showSwitch && view.switchTo ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              onSwitchDay(view.switchTo!);
              onClose();
            }}
            style={styles.cta}
          >
            <Text style={styles.ctaLabel}>Switch to Day {view.switchTo.day}</Text>
          </Pressable>
        ) : null}

        {showEase ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              onClose();
              onEase?.();
            }}
            style={styles.cta}
          >
            <Text style={styles.ctaLabel}>Ease today's plan</Text>
          </Pressable>
        ) : null}

        {showAnyway ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              onClose();
              onStart();
            }}
            style={styles.cta}
          >
            <Text style={styles.ctaLabel}>Start anyway</Text>
          </Pressable>
        ) : null}

        {showRest ? (
          <Pressable accessibilityRole="button" onPress={onAskCoach} style={styles.cta}>
            <Text style={styles.ctaLabel}>Ask Coach for a rest day</Text>
          </Pressable>
        ) : null}
      </Pressable>
    </Pressable>
  );

  if (Platform.OS === "web") {
    return open ? <WebPortal>{sheet}</WebPortal> : null;
  }

  return (
    <Modal
      visible={open}
      transparent
      animationType="slide"
      presentationStyle="overFullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      {sheet}
    </Modal>
  );
}

function sleepLabel(night: SleepNight): string {
  if (night === "well") return "Well";
  if (night === "ok") return "Okay";
  return "Rough";
}

function Band({
  title,
  tint,
  items,
  empty,
  withEta = false,
}: {
  title: string;
  tint: string;
  items: ReadinessBandItem[];
  empty: string;
  withEta?: boolean;
}) {
  return (
    <View>
      <View className="flex-row items-center gap-2">
        <View style={[styles.dot, { backgroundColor: tint }]} />
        <Label style={styles.band}>{title}</Label>
      </View>
      {items.length === 0 ? (
        <Body style={styles.empty}>{empty}</Body>
      ) : (
        items.map((item) => (
          <Body key={`${title}-${item.muscle}`} style={styles.row}>
            {withEta && item.eta ? `${item.label} · ${item.eta}` : item.label}
          </Body>
        ))
      )}
    </View>
  );
}

function WebPortal({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<Element | null>(null);

  useEffect(() => {
    setTarget(document.body);
  }, []);

  if (!target) return null;

  const { createPortal } = require("react-dom") as {
    createPortal: (node: ReactNode, container: Element) => ReactNode;
  };
  return createPortal(children, target) as ReactNode;
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(18,19,26,0.88)",
    ...(Platform.OS === "web"
      ? {
          position: "fixed" as const,
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          zIndex: 1000,
        }
      : null),
  },
  kicker: {
    fontSize: 10,
    letterSpacing: 1.4,
  },
  headline: {
    marginTop: 4,
    fontSize: 22,
  },
  score: {
    ...TYPE.clash,
    fontSize: 40,
    lineHeight: 44,
    color: ZYNC.ink,
  },
  caption: {
    marginTop: 4,
    fontSize: 12,
    lineHeight: 17,
    color: ZYNC.ghost,
  },
  sleepRow: {
    marginTop: 8,
    flexDirection: "row",
    gap: 8,
  },
  sleepChip: {
    flex: 1,
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: ZYNC.line,
    backgroundColor: ZYNC.surface,
    paddingVertical: 8,
  },
  sleepChipOn: {
    borderColor: ZYNC.orange,
    backgroundColor: "rgba(255,92,0,0.18)",
  },
  sleepLabel: {
    ...TYPE.satoshiBold,
    fontSize: 12,
    color: ZYNC.ghost,
  },
  sleepLabelOn: {
    color: ZYNC.ink,
  },
  band: {
    fontSize: 10,
    letterSpacing: 1.2,
  },
  dot: {
    height: 6,
    width: 6,
    borderRadius: 3,
  },
  row: {
    marginTop: 4,
    marginLeft: 14,
    fontSize: 13,
    color: ZYNC.ink,
  },
  empty: {
    marginTop: 4,
    marginLeft: 14,
    fontSize: 12,
    color: ZYNC.ghost,
  },
  protocol: {
    marginTop: 16,
    fontSize: 12,
    lineHeight: 17,
    color: ZYNC.ghost,
  },
  cta: {
    marginTop: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: ZYNC.orange,
    borderRadius: 14,
    paddingVertical: 12,
  },
  ctaQuiet: {
    backgroundColor: ZYNC.surface,
    borderWidth: 1,
    borderColor: ZYNC.line,
  },
  ctaLabel: {
    ...TYPE.satoshiBold,
    fontSize: 14,
    color: ZYNC.ink,
  },
});
