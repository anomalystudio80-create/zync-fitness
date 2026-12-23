import { type ReactNode, useEffect, useState } from "react";
import { Modal, Platform, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/ScaledText";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GradientButton } from "@/components/ui/GradientButton";
import { ProgressRing } from "@/components/ui/ProgressRing";
import { Segmented } from "@/components/ui/Segmented";
import { SHEET_KICKER, SHEET_TITLE, SheetChrome } from "@/components/ui/SheetChrome";
import { Body, Heading, Label } from "@/components/ui/Typography";
import { TYPE } from "@/lib/fonts";
import type { ReadinessBandItem, ReadinessView } from "@/lib/readiness";
import { SLEEP_NIGHTS, type SleepNight } from "@/lib/sleepCheck";
import { MERGED } from "@/lib/mergedChrome";
import { UI, ZYNC } from "@/lib/theme";
import type { ProtocolDay } from "@/services/aiCoach";
import { t } from "@/i18n";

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
    <SheetChrome dismissLabel={t("readiness.dismiss")} onDismiss={onClose} bottomInset={insets.bottom}>
        <Text style={styles.kicker}>{t("readiness.label")}</Text>
        <Heading style={styles.headline}>{view.headline}</Heading>

        {view.score !== null ? (
          <View style={styles.scoreRow}>
            <ProgressRing size={108} stroke={10} progress={Math.max(0, Math.min(1, view.score / 100))} glow={view.score >= 80}>
              <Text style={styles.score} maxFontSizeMultiplier={1.2}>{view.score}</Text>
            </ProgressRing>
            <Body style={styles.caption}>{t("readiness.caption")}</Body>
          </View>
        ) : null}

        <Text style={[styles.kicker, { marginTop: 18 }]}>{t("readiness.sleep")}</Text>
        <Segmented
          accessibilityLabel={t("readiness.sleep")}
          style={{ marginTop: 8 }}
          options={SLEEP_NIGHTS.map((night) => ({ value: night, label: sleepLabel(night) }))}
          value={view.sleep ?? "ok"}
          onChange={onSleep}
        />

        <View className="mt-5 gap-3">
          <Band title={t("readiness.load")} tint={ZYNC.steel} items={view.load} empty={t("readiness.loadEmpty")} />
          <Band
            title={t("readiness.wait")}
            tint={ZYNC.orange}
            items={view.wait}
            empty={t("readiness.waitEmpty")}
            withEta
          />
          <Band title={t("readiness.avoid")} tint={ZYNC.ember} items={view.avoid} empty={t("readiness.avoidEmpty")} />
        </View>

        {view.protocolLine ? (
          <Body style={styles.protocol} numberOfLines={2}>
            {view.protocolLine}
          </Body>
        ) : null}

        {started && !loggedToday ? (
          <GradientButton label={t("readiness.loggingNow")} variant="glass" size="md" disabled onPress={() => {}} style={{ marginTop: 12 }} />
        ) : null}

        {showStart ? (
          <GradientButton
            label={t("hud.start")}
            onPress={() => {
              onClose();
              onStart();
            }}
            style={{ marginTop: 12 }}
          />
        ) : null}

        {showSwitch && view.switchTo ? (
          <GradientButton
            label={t("readiness.switchDay", { day: view.switchTo.day })}
            variant="glass"
            size="md"
            onPress={() => {
              onSwitchDay(view.switchTo!);
              onClose();
            }}
            style={{ marginTop: 12 }}
          />
        ) : null}

        {showEase ? (
          <GradientButton
            label={t("readiness.ease")}
            variant="glass"
            size="md"
            onPress={() => {
              onClose();
              onEase?.();
            }}
            style={{ marginTop: 12 }}
          />
        ) : null}

        {showAnyway ? (
          <GradientButton
            label={t("readiness.startAnyway")}
            onPress={() => {
              onClose();
              onStart();
            }}
            style={{ marginTop: 12 }}
          />
        ) : null}

        {showRest ? (
          <GradientButton
            label={t("readiness.askRest")}
            variant="glass"
            size="md"
            onPress={onAskCoach}
            style={{ marginTop: 12 }}
          />
        ) : null}
    </SheetChrome>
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
  if (night === "well") return t("sleep.well");
  if (night === "ok") return t("sleep.ok");
  return t("sleep.rough");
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
    <View style={styles.bandCard}>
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
  kicker: SHEET_KICKER,
  headline: SHEET_TITLE,
  scoreRow: { marginTop: 16, flexDirection: "row", alignItems: "center", gap: 16 },
  score: { ...TYPE.clash, fontSize: 28, lineHeight: 32, color: ZYNC.ink, letterSpacing: -0.6 },
  caption: { flex: 1, fontSize: 13, lineHeight: 18, color: ZYNC.ghost },
  band: { fontSize: 11, letterSpacing: 1.2 },
  bandCard: {
    borderRadius: MERGED.radius.chip,
    borderWidth: 1,
    borderColor: MERGED.border,
    backgroundColor: MERGED.panel,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  dot: { height: 8, width: 8, borderRadius: 4 },
  row: { marginTop: 6, marginLeft: 16, fontSize: 14, color: ZYNC.ink },
  empty: { marginTop: 6, marginLeft: 16, fontSize: 13, color: ZYNC.ghost },
  protocol: { marginTop: 16, fontSize: 13, lineHeight: 18, color: ZYNC.ghost },
});
