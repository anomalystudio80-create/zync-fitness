import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { SharedValue } from "react-native-reanimated";

import { Text } from "@/components/ui/ScaledText";
import { ScreenBackground } from "@/components/ui/ScreenBackground";
import { SplitCarousel } from "@/components/routines/SplitCarousel";
import { GradientButton } from "@/components/ui/GradientButton";
import { Screen } from "@/components/ui/Screen";
import { Body, Label } from "@/components/ui/Typography";
import { useAuth } from "@/hooks/useAuth";
import { useRoutines } from "@/hooks/RoutinesProvider";
import { TYPE } from "@/lib/fonts";
import { SPLIT_OPTIONS, splitVisual, type SplitKind } from "@/lib/routines";
import { openCustomRoutinePaywall } from "@/lib/routines/paywallNav";
import { DEFAULT_SESSION_MINUTES } from "@/lib/profilePrefs";
import { MERGED } from "@/lib/mergedChrome";
import { UI, ZYNC } from "@/lib/theme";
import { t } from "@/i18n";

export default function SplitPickerScreen() {
  const insets = useSafeAreaInsets();
  const { profile } = useAuth();
  const { access, createFromSplit } = useRoutines();
  const [kind, setKind] = useState<SplitKind>("full_body");
  const [days, setDays] = useState(3);
  const [busy, setBusy] = useState(false);
  const [backdrop, setBackdrop] = useState<{
    kind: SplitKind;
    nextKind: SplitKind;
    blend?: SharedValue<number>;
  }>({ kind: "full_body", nextKind: "upper_lower" });

  const option = useMemo(() => SPLIT_OPTIONS.find((row) => row.kind === kind)!, [kind]);
  const minutes = profile?.session_minutes ?? option.sessionMinutes ?? DEFAULT_SESSION_MINUTES;
  const current = splitVisual(backdrop.kind);
  const next = splitVisual(backdrop.nextKind);

  const onBackdrop = useCallback(
    (state: { kind: SplitKind; nextKind: SplitKind; blend: SharedValue<number> }) => {
      setBackdrop(state);
    },
    [],
  );

  const generate = async (activate: boolean) => {
    if (!access.canEdit) {
      openCustomRoutinePaywall({ source: "split_picker_cta", kind });
      return;
    }
    setBusy(true);
    try {
      const routine = await createFromSplit({
        kind,
        trainingDays: days,
        sessionMinutes: minutes,
        equipment: profile?.equipment,
        activate,
      });
      router.replace(`/routines/${routine.id}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={{ top: false, bottom: false }} glow={false}>
      <ScreenBackground
        color={current.a}
        secondary={current.b}
        nextColor={next.a}
        nextSecondary={next.b}
        blend={backdrop.blend}
      />
      <View
        style={[
          styles.shell,
          { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 12) },
        ]}
        testID="split-picker"
      >
        <View style={styles.pad}>
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back} hitSlop={12}>
            <MaterialCommunityIcons name="chevron-left" size={28} color={ZYNC.ink} />
          </Pressable>
          <Text style={styles.title}>{t("routines.changeTitle")}</Text>
          <Body style={styles.sub}>{t("routines.changeSub")}</Body>
        </View>

        <View style={styles.carouselSlot}>
          <SplitCarousel
            selected={kind}
            locked={!access.canEdit}
            onBackdrop={onBackdrop}
            onSelect={(nextKind) => {
              setKind(nextKind);
              const row = SPLIT_OPTIONS.find((entry) => entry.kind === nextKind);
              if (row) setDays(row.defaultDays);
            }}
          />
        </View>

        <View style={styles.pad}>
          {option.dayChoices.length > 1 ? (
            <>
              <Label style={{ marginTop: 4 }}>{t("routines.daysPerWeek")}</Label>
              <View style={styles.daysRow}>
                {option.dayChoices.map((n) => (
                  <Pressable
                    key={n}
                    accessibilityRole="button"
                    onPress={() => setDays(n)}
                    style={[styles.dayChip, days === n && styles.dayChipOn]}
                  >
                    <Text style={[styles.dayChipText, days === n && styles.dayChipTextOn]}>{n}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}

          <GradientButton
            label={t("routines.useSplit")}
            style={{ marginTop: 14 }}
            loading={busy}
            leadingIcon={access.canEdit ? "lightning-bolt" : "lock-outline"}
            onPress={() => void generate(true)}
          />
          {access.canEdit ? (
            <GradientButton
              label={t("routines.generate")}
              variant="glass"
              style={{ marginTop: 10 }}
              loading={busy}
              onPress={() => void generate(false)}
            />
          ) : (
            <Body style={styles.browseHint}>{t("routines.browseFreeHint")}</Body>
          )}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1 },
  pad: { paddingHorizontal: 20, paddingTop: 4 },
  back: { alignSelf: "flex-start", marginBottom: 2, marginLeft: -8 },
  title: {
    ...TYPE.clash,
    fontSize: 30,
    lineHeight: 34,
    letterSpacing: -0.5,
    color: ZYNC.ink,
  },
  sub: {
    marginTop: 6,
    fontSize: 14,
    color: "rgba(255,255,255,0.62)",
  },
  carouselSlot: { flex: 1, justifyContent: "center" },
  daysRow: { marginTop: 10, flexDirection: "row", gap: 8 },
  dayChip: {
    minWidth: 48,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: MERGED.border,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    backgroundColor: MERGED.pill,
  },
  dayChipOn: { borderColor: ZYNC.orange, backgroundColor: UI.orangeTint },
  dayChipText: { ...TYPE.clash, fontSize: 18, color: ZYNC.ghost },
  dayChipTextOn: { color: ZYNC.ink },
  browseHint: { marginTop: 12, fontSize: 13, color: ZYNC.ghost, textAlign: "center" },
});
