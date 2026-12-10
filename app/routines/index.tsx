import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ActiveRoutineCard } from "@/components/routines/ActiveRoutineCard";
import { Text } from "@/components/ui/ScaledText";
import { GlowCard } from "@/components/ui/GlowCard";
import { GradientButton } from "@/components/ui/GradientButton";
import { IconRow } from "@/components/ui/IconRow";
import { PageHeader } from "@/components/ui/SectionHeading";
import { Screen } from "@/components/ui/Screen";
import { Body } from "@/components/ui/Typography";
import { useRoutines } from "@/hooks/RoutinesProvider";
import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import { confirmDestructive } from "@/lib/confirm";
import { TYPE } from "@/lib/fonts";
import { openCustomRoutinePaywall } from "@/lib/routines/paywallNav";
import { MERGED } from "@/lib/mergedChrome";
import { ZYNC } from "@/lib/theme";
import { t } from "@/i18n";

export default function RoutinesListScreen() {
  const insets = useSafeAreaInsets();
  const theme = useSplitTheme();
  const { state, access, activate, remove, duplicate, createBlank, activeRoutine } = useRoutines();
  const saved = state.routines.filter((routine) => routine.id !== activeRoutine?.id);

  const openLocked = (source: string) => {
    openCustomRoutinePaywall({ source });
  };

  return (
    <Screen edges={{ bottom: false }} glow="stage">
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }} testID="routines-list">
        <View style={styles.pad}>
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}>
            <MaterialCommunityIcons name="chevron-left" size={28} color={ZYNC.ink} />
          </Pressable>
          <PageHeader title={t("routines.listTitle")} />
          {!access.canEdit ? <Body style={styles.readOnly}>{t("routines.readOnly")}</Body> : null}

          {activeRoutine ? (
            <ActiveRoutineCard
              routine={activeRoutine}
              onPress={() => router.push(`/routines/${activeRoutine.id}`)}
              onOpenEditor={() => router.push(`/routines/${activeRoutine.id}`)}
            />
          ) : null}

          <View style={styles.actions}>
            <GradientButton
              label={t("routines.pickSplit")}
              leadingIcon="view-grid-outline"
              onPress={() => router.push("/routines/split-picker")}
            />
            <GradientButton
              label={t("routines.createRoutine")}
              variant="glass"
              leadingIcon={access.canEdit ? "plus" : "lock-outline"}
              accent={theme.hi}
              style={{ marginTop: 10 }}
              onPress={() => {
                if (!access.canEdit) {
                  openLocked("routines_create");
                  return;
                }
                void createBlank(t("routines.blankName")).then((routine) => {
                  router.push(`/routines/${routine.id}`);
                });
              }}
            />
          </View>

          {state.routines.length === 0 ? (
            <Body style={styles.empty}>{t("routines.empty")}</Body>
          ) : (
            saved.map((routine) => {
              return (
                <GlowCard key={routine.id} style={{ marginTop: 12 }} contentStyle={styles.card}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.push(`/routines/${routine.id}`)}
                    style={styles.cardTop}
                  >
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.name} numberOfLines={2}>
                        {routine.name}
                      </Text>
                      <Body style={styles.meta}>{t("routines.days", { count: routine.days.length })}</Body>
                    </View>
                    <MaterialCommunityIcons name="chevron-right" size={22} color={ZYNC.ghost} />
                  </Pressable>
                  <View style={styles.rowActions}>
                    <IconRow
                      icon="play-circle-outline"
                      title={t("routines.setActive")}
                      onPress={() => {
                        if (!access.canEdit) {
                          openLocked("routines_activate");
                          return;
                        }
                        void activate(routine.id);
                      }}
                    />
                    <IconRow
                      divider
                      icon="content-copy"
                      title={t("routines.duplicate")}
                      onPress={() => {
                        if (!access.canEdit) {
                          openLocked("routines_duplicate");
                          return;
                        }
                        void duplicate(routine.id);
                      }}
                    />
                    <IconRow
                      divider
                      icon="trash-can-outline"
                      tint={ZYNC.ember}
                      titleColor={ZYNC.ember}
                      title={t("routines.delete")}
                      onPress={() => {
                        if (!access.canEdit) {
                          openLocked("routines_delete");
                          return;
                        }
                        confirmDestructive(
                          t("routines.deleteTitle"),
                          t("routines.deleteBody"),
                          t("common.delete"),
                          () => void remove(routine.id),
                        );
                      }}
                    />
                  </View>
                </GlowCard>
              );
            })
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 20, paddingTop: 8 },
  back: { alignSelf: "flex-start", marginBottom: 4, marginLeft: -8 },
  readOnly: { marginTop: 8, color: ZYNC.ghost, fontSize: 13 },
  actions: { marginTop: 18 },
  empty: { marginTop: 24, color: ZYNC.ghost, lineHeight: 20 },
  card: { paddingVertical: 4, paddingHorizontal: 4 },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 12 },
  name: { ...TYPE.clash, fontSize: 20, color: ZYNC.ink, letterSpacing: -0.4 },
  meta: { marginTop: 4, fontSize: 13, color: ZYNC.ghost },
  rowActions: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: MERGED.border },
});
