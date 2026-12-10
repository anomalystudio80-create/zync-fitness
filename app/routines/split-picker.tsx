import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "@/components/ui/ScaledText";
import { GradientButton } from "@/components/ui/GradientButton";
import { PageHeader } from "@/components/ui/SectionHeading";
import { Screen } from "@/components/ui/Screen";
import { Body, Label } from "@/components/ui/Typography";
import { useAuth } from "@/hooks/useAuth";
import { useRoutines } from "@/hooks/RoutinesProvider";
import { TYPE } from "@/lib/fonts";
import { trackPaywallEvent } from "@/lib/paywallEvents";
import { CUSTOM_ROUTINE_MOMENT, SPLIT_OPTIONS, type SplitKind } from "@/lib/routines";
import { DEFAULT_SESSION_MINUTES } from "@/lib/profilePrefs";
import { UI, ZYNC } from "@/lib/theme";
import { t } from "@/i18n";

export default function SplitPickerScreen() {
  const insets = useSafeAreaInsets();
  const { profile } = useAuth();
  const { access, createFromSplit } = useRoutines();
  const [kind, setKind] = useState<SplitKind>("full_body");
  const [days, setDays] = useState(3);
  const [busy, setBusy] = useState(false);

  const option = useMemo(() => SPLIT_OPTIONS.find((row) => row.kind === kind)!, [kind]);

  const openLocked = () => {
    trackPaywallEvent("custom_routine_locked", { source: "split_picker" });
    router.push({ pathname: "/paywall", params: { moment: CUSTOM_ROUTINE_MOMENT } });
  };

  const generate = async (activate: boolean) => {
    if (!access.canEdit) {
      openLocked();
      return;
    }
    setBusy(true);
    try {
      const routine = await createFromSplit({
        kind,
        trainingDays: days,
        sessionMinutes: profile?.session_minutes ?? DEFAULT_SESSION_MINUTES,
        equipment: profile?.equipment,
        activate,
      });
      router.replace(`/routines/${routine.id}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={{ bottom: false }}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 28 }} testID="split-picker">
        <View style={styles.pad}>
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}>
            <MaterialCommunityIcons name="chevron-left" size={28} color={ZYNC.ink} />
          </Pressable>
          <PageHeader title={t("routines.splitTitle")} subtitle={t("routines.splitSub")} />

          {SPLIT_OPTIONS.map((row) => {
            const selected = row.kind === kind;
            return (
              <Pressable
                key={row.kind}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => {
                  setKind(row.kind);
                  setDays(row.defaultDays);
                }}
                style={[styles.option, selected && styles.optionOn]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.optionTitle}>{t(`routines.splits.${row.kind}`)}</Text>
                  <Body style={styles.optionHint}>{t(`routines.splits.${row.kind}Hint`)}</Body>
                </View>
                <MaterialCommunityIcons
                  name={selected ? "check-circle" : "circle-outline"}
                  size={22}
                  color={selected ? ZYNC.orange : ZYNC.ghost}
                />
              </Pressable>
            );
          })}

          <Label style={{ marginTop: 22 }}>{t("routines.daysPerWeek")}</Label>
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

          <GradientButton
            label={t("routines.generateActivate")}
            style={{ marginTop: 22 }}
            loading={busy}
            leadingIcon={access.canEdit ? "lightning-bolt" : "lock-outline"}
            onPress={() => void generate(true)}
          />
          <GradientButton
            label={t("routines.generate")}
            variant="glass"
            style={{ marginTop: 10 }}
            loading={busy}
            onPress={() => void generate(false)}
          />
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 20, paddingTop: 8 },
  back: { alignSelf: "flex-start", marginBottom: 4, marginLeft: -8 },
  option: {
    marginTop: 10,
    borderRadius: UI.radius.row,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    backgroundColor: ZYNC.surface,
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  optionOn: { borderColor: UI.orangeLine, backgroundColor: UI.orangeTint },
  optionTitle: { ...TYPE.satoshiBold, fontSize: 16, color: ZYNC.ink },
  optionHint: { marginTop: 4, fontSize: 13, color: ZYNC.ghost },
  daysRow: { marginTop: 10, flexDirection: "row", gap: 8 },
  dayChip: {
    minWidth: 48,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    backgroundColor: ZYNC.surface,
  },
  dayChipOn: { borderColor: ZYNC.orange, backgroundColor: UI.orangeTint },
  dayChipText: { ...TYPE.clash, fontSize: 18, color: ZYNC.ghost },
  dayChipTextOn: { color: ZYNC.ink },
});
