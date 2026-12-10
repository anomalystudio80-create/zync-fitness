import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";

import { SplitGhostWord } from "@/components/routines/SplitGhostWord";
import { Text } from "@/components/ui/ScaledText";
import { TYPE } from "@/lib/fonts";
import { isSplitKind, type CustomRoutine } from "@/lib/routines";
import { hoyMascotLayout, makeTheme } from "@/lib/splitTheme";
import { UI, ZYNC } from "@/lib/theme";
import { t } from "@/i18n";

const BREAKOUT = 56;

type Props = {
  routine: CustomRoutine;
  onPress: () => void;
  onOpenEditor?: () => void;
};

/**
 * Split-themed active-routine hero on Mis rutinas — same ghost word + mascot
 * language as the carousel and Hoy pick card.
 */
export function ActiveRoutineCard({ routine, onPress, onOpenEditor }: Props) {
  const kind = isSplitKind(routine.splitKind) ? routine.splitKind : null;
  const theme = makeTheme(kind);
  const mascotFit = hoyMascotLayout(theme.id);
  const [cardW, setCardW] = useState(0);

  return (
    <View style={[styles.wrap, { shadowColor: theme.a }]} testID="active-routine-card">
      <View style={styles.cardSlot}>
        <LinearGradient
          colors={[theme.a, theme.b, theme.deep]}
          locations={[0, 0.48, 1]}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={styles.card}
          onLayout={(event) => setCardW(event.nativeEvent.layout.width)}
        >
          <LinearGradient
            colors={["rgba(255,255,255,0.16)", "rgba(255,255,255,0)"]}
            locations={[0, 0.4]}
            start={{ x: 0.85, y: 0 }}
            end={{ x: 0.2, y: 0.7 }}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
          <LinearGradient
            colors={["rgba(6,7,12,0.94)", "rgba(6,7,12,0.7)", "rgba(6,7,12,0.22)", "rgba(6,7,12,0)"]}
            locations={[0, 0.35, 0.7, 1]}
            start={{ x: 0, y: 0.55 }}
            end={{ x: 1, y: 0.3 }}
            style={styles.scrim}
            pointerEvents="none"
          />
          <LinearGradient
            colors={["transparent", "rgba(6,7,12,0.55)", "rgba(6,7,12,0.9)"]}
            locations={[0, 0.4, 1]}
            style={styles.deep}
            pointerEvents="none"
          />
          <SplitGhostWord word={theme.ghost} width={cardW} opacity={0.18} style={styles.ghost} />
          <View style={[styles.titles, { paddingRight: mascotFit.textInset }]}>
            <Text style={styles.kicker}>{t("routines.active")}</Text>
            <Text style={styles.name} numberOfLines={2}>
              {routine.name}
            </Text>
            <Text style={styles.meta}>
              {t("routines.days", { count: routine.days.length })}
              {kind ? ` · ${theme.ghost}` : ""}
            </Text>
          </View>
          <View style={styles.actions}>
            {onOpenEditor ? (
              <Pressable accessibilityRole="button" onPress={onOpenEditor} style={styles.secondary}>
                <MaterialCommunityIcons name="pencil-outline" size={16} color={ZYNC.ink} />
                <Text style={styles.secondaryText}>{t("routines.edit")}</Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={routine.name}
              onPress={onPress}
              style={styles.primary}
            >
              <Text style={styles.primaryText}>{t("routines.openRoutine")}</Text>
              <MaterialCommunityIcons name="chevron-right" size={18} color={ZYNC.ink} />
            </Pressable>
          </View>
        </LinearGradient>
      </View>
      <View
        pointerEvents="none"
        style={[
          styles.mascot,
          {
            width: mascotFit.width,
            height: mascotFit.height,
            right: mascotFit.right,
            top: mascotFit.top,
          },
        ]}
      >
        {(() => {
          const crop = Math.min(0.45, Math.max(0, mascotFit.cropLeft ?? 0));
          const drawW = Math.round(mascotFit.height * (560 / 747));
          return (
            <Image
              source={theme.mascot}
              style={{
                position: "absolute",
                top: 0,
                right: 0,
                width: drawW,
                height: mascotFit.height,
                transform: crop > 0 ? [{ translateX: Math.round(drawW * crop) }] : undefined,
              }}
              resizeMode="contain"
            />
          );
        })()}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 8,
    overflow: "visible",
    shadowOpacity: 0.28,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 12 },
  },
  cardSlot: { marginTop: BREAKOUT },
  card: {
    borderRadius: UI.radius.hero,
    overflow: "hidden",
    paddingTop: 20,
    paddingHorizontal: 20,
    paddingBottom: 16,
    minHeight: 196,
  },
  scrim: { ...StyleSheet.absoluteFill, width: "82%" },
  deep: { position: "absolute", left: 0, right: 0, bottom: 0, height: "60%" },
  ghost: { top: "10%", left: "10%" },
  titles: { flex: 1, minWidth: 0, zIndex: 5 },
  kicker: {
    ...TYPE.satoshiBold,
    fontSize: 11,
    letterSpacing: 1.5,
    textTransform: "uppercase",
    color: "rgba(255,255,255,0.78)",
  },
  name: {
    ...TYPE.clash,
    marginTop: 8,
    fontSize: 28,
    lineHeight: 31,
    letterSpacing: -0.8,
    color: ZYNC.ink,
  },
  meta: {
    ...TYPE.satoshiBold,
    marginTop: 10,
    fontSize: 13,
    color: "rgba(255,255,255,0.78)",
  },
  actions: { marginTop: 22, gap: 10, zIndex: 5 },
  secondary: {
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.32)",
    backgroundColor: "rgba(255,255,255,0.08)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  secondaryText: { ...TYPE.satoshiBold, fontSize: 14, color: ZYNC.ink },
  primary: {
    height: 50,
    borderRadius: 25,
    backgroundColor: ZYNC.obsidian,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  primaryText: { ...TYPE.satoshiBold, fontSize: 15, color: ZYNC.ink },
  mascot: { position: "absolute", zIndex: 3, overflow: "hidden" },
});
