import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "@/components/ui/ScaledText";
import { SplitAtmosphere } from "@/components/routines/SplitAtmosphere";
import { SplitCarousel } from "@/components/routines/SplitCarousel";
import { GradientButton } from "@/components/ui/GradientButton";
import { PageHeader } from "@/components/ui/SectionHeading";
import { Screen } from "@/components/ui/Screen";
import { Body, Label } from "@/components/ui/Typography";
import { useAuth } from "@/hooks/useAuth";
import { useRoutines } from "@/hooks/RoutinesProvider";
import { TYPE } from "@/lib/fonts";
import { SPLIT_OPTIONS, type SplitKind } from "@/lib/routines";
import { openCustomRoutinePaywall } from "@/lib/routines/paywallNav";
import {
  DEFAULT_EQUIPMENT,
  DEFAULT_EXPERIENCE,
  DEFAULT_SESSION_MINUTES,
  EQUIPMENT_LABELS,
  EXPERIENCE_LABELS,
} from "@/lib/profilePrefs";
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
  const experience = profile?.experience ?? DEFAULT_EXPERIENCE;
  const minutes = profile?.session_minutes ?? DEFAULT_SESSION_MINUTES;
  const gear = (profile?.equipment?.length ? profile.equipment : DEFAULT_EQUIPMENT)
    .map((item) => EQUIPMENT_LABELS[item])
    .slice(0, 2)
    .join(" · ");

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
    <Screen edges={{ bottom: false }}>
      <SplitAtmosphere kind={kind} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 28 }}
        testID="split-picker"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.pad}>
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}>
            <MaterialCommunityIcons name="chevron-left" size={28} color={ZYNC.ink} />
          </Pressable>
          <PageHeader title={t("routines.changeTitle")} subtitle={t("routines.changeSub")} />
        </View>

        <SplitCarousel
          selected={kind}
          locked={!access.canEdit}
          onSelect={(next) => {
            setKind(next);
            const row = SPLIT_OPTIONS.find((entry) => entry.kind === next);
            if (row) setDays(row.defaultDays);
          }}
        />

        <View style={styles.metaRow}>
          <View style={styles.metaChip}>
            <Text style={styles.metaLabel}>{t("routines.metaLevel")}</Text>
            <Text style={styles.metaValue}>{EXPERIENCE_LABELS[experience]}</Text>
          </View>
          <View style={styles.metaChip}>
            <Text style={styles.metaLabel}>{t("routines.metaSession")}</Text>
            <Text style={styles.metaValue}>{t("routines.metaMinutes", { count: minutes })}</Text>
          </View>
          <View style={[styles.metaChip, { flex: 1.25 }]}>
            <Text style={styles.metaLabel}>{t("routines.metaEquipment")}</Text>
            <Text style={styles.metaValue} numberOfLines={2}>
              {gear}
            </Text>
          </View>
        </View>

        <View style={styles.pad}>
          {option.dayChoices.length > 1 ? (
            <>
              <Label style={{ marginTop: 8 }}>{t("routines.daysPerWeek")}</Label>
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
            style={{ marginTop: 18 }}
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
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 20, paddingTop: 8 },
  back: { alignSelf: "flex-start", marginBottom: 4, marginLeft: -8 },
  metaRow: {
    marginTop: 14,
    paddingHorizontal: 20,
    flexDirection: "row",
    gap: 8,
  },
  metaChip: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    backgroundColor: ZYNC.surface,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  metaLabel: { ...TYPE.satoshi, fontSize: 11, color: ZYNC.ghost },
  metaValue: { ...TYPE.satoshiBold, fontSize: 13, color: ZYNC.ink, marginTop: 3 },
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
  browseHint: { marginTop: 12, fontSize: 13, color: ZYNC.ghost, textAlign: "center" },
});
