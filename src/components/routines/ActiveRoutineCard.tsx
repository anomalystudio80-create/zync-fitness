import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { HeroMascot } from "@/components/routines/HeroMascot";
import { SplitGhostWord } from "@/components/routines/SplitGhostWord";
import { Text } from "@/components/ui/ScaledText";
import { TYPE } from "@/lib/fonts";
import {
  activeRoutineSubtitle,
  buildActiveWeekDays,
  formatActiveRoutineTitle,
  isSplitKind,
  type ActiveWeekDay,
  type CustomRoutine,
} from "@/lib/routines";
import { WEEK_DAY_LETTERS } from "@/lib/routines/splitVisual";
import { chromeOn, makeTheme, rutinasMascotLayout } from "@/lib/splitTheme";
import { UI, ZYNC } from "@/lib/theme";
import { t } from "@/i18n";

export type { ActiveWeekDay };
export { activeRoutineSubtitle, buildActiveWeekDays };

type Props = {
  routine: CustomRoutine;
  /** Whole card opens the routine (mock-v2 has no separate Ver rutina CTA). */
  onPress: () => void;
  onOpenEditor?: () => void;
  /**
   * Mon…Sun strip. When omitted, planned days come from the split template
   * and today is the local weekday (nothing marked done).
   */
  weekDays?: readonly ActiveWeekDay[];
};

/**
 * Mock-v2 active-routine hero on Mis rutinas: Activa pill, large right mascot,
 * ghost word, weekday strip + Editar. Whole card is the "Ver rutina" tap.
 */
export function ActiveRoutineCard({ routine, onPress, onOpenEditor, weekDays }: Props) {
  const kind = isSplitKind(routine.splitKind) ? routine.splitKind : null;
  const theme = makeTheme(kind);
  // Large right-half figure — sits behind the footer via z-order (mock-v2),
  // not shrunk above the dots like the Hoy Habla CTA clearance.
  const mascotFit = rutinasMascotLayout(theme.id);
  const [cardW, setCardW] = useState(0);
  const strip = useMemo(
    () => weekDays ?? buildActiveWeekDays(kind, { trainingDays: routine.days.length }),
    [kind, routine.days.length, weekDays],
  );
  const subtitle = activeRoutineSubtitle(kind, routine.days.length);
  const title = formatActiveRoutineTitle(routine.name);
  const accent = theme.a;
  const checkOn = chromeOn(theme);
  // Keep the title column wide — long names like "Upper/Lower" must not soft-wrap.
  const titlePad = cardW > 0 ? Math.round(cardW * 0.34) : Math.max(110, mascotFit.textInset - 48);
  // Web often ignores adjustsFontSizeToFit — shrink long primaries explicitly.
  const primaryLong = title.primary.length >= 10;
  const primaryStyle = primaryLong ? [styles.name, styles.nameLong] : styles.name;

  return (
    <View style={[styles.wrap, { shadowColor: theme.a }]} testID="active-routine-card">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={routine.name}
        onPress={onPress}
        style={({ pressed }) => [pressed && { opacity: 0.96 }]}
      >
        <LinearGradient
          colors={[theme.a, theme.b, theme.deep, "#06070C"]}
          locations={[0, 0.38, 0.72, 1]}
          start={{ x: 0.15, y: 0 }}
          end={{ x: 0.85, y: 1 }}
          style={styles.card}
          onLayout={(event) => setCardW(event.nativeEvent.layout.width)}
        >
          <LinearGradient
            colors={["rgba(255,255,255,0.14)", "rgba(255,255,255,0)"]}
            locations={[0, 0.42]}
            start={{ x: 0.9, y: 0 }}
            end={{ x: 0.25, y: 0.65 }}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
          <LinearGradient
            colors={["rgba(6,7,12,0.55)", "rgba(6,7,12,0.18)", "rgba(6,7,12,0)", "rgba(6,7,12,0.82)"]}
            locations={[0, 0.28, 0.55, 1]}
            style={styles.scrim}
            pointerEvents="none"
          />
          <LinearGradient
            colors={["transparent", "rgba(6,7,12,0.35)", "rgba(6,7,12,0.88)"]}
            locations={[0, 0.45, 1]}
            style={styles.deep}
            pointerEvents="none"
          />
          <SplitGhostWord word={theme.ghost} width={cardW} opacity={0.2} style={styles.ghost} />
          {/* Behind titles + footer — large right half, cropped by card overflow. */}
          <HeroMascot theme={theme} fit={mascotFit} />

          <View style={[styles.titles, { paddingRight: titlePad }]}>
            <View style={styles.activePill}>
              <View style={[styles.activeDot, { backgroundColor: accent, shadowColor: accent }]} />
              <Text style={styles.activeText}>{t("routines.active")}</Text>
            </View>
            <Text
              style={primaryStyle}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.58}
              ellipsizeMode="clip"
            >
              {title.primary}
            </Text>
            {title.secondary ? (
              <Text
                style={styles.nameSecondary}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
                ellipsizeMode="clip"
              >
                {title.secondary}
              </Text>
            ) : null}
            <Text style={styles.meta} numberOfLines={2}>
              {subtitle}
            </Text>
          </View>

          <View style={styles.footer} testID="active-routine-actions">
            <View style={styles.week} accessibilityRole="summary">
              {strip.map((day, index) => (
                <WeekDot
                  key={WEEK_DAY_LETTERS[index]}
                  label={t(`todayHero.dow.${index}`)}
                  accent={accent}
                  checkOn={checkOn}
                  planned={day.planned}
                  done={day.done}
                  isToday={day.isToday}
                />
              ))}
            </View>
            {onOpenEditor ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("routines.edit")}
                onPress={onOpenEditor}
                hitSlop={8}
                style={styles.edit}
                testID="active-routine-edit"
              >
                <MaterialCommunityIcons name="pencil-outline" size={15} color={ZYNC.ink} />
                <Text style={styles.editText}>{t("routines.edit")}</Text>
              </Pressable>
            ) : null}
          </View>
        </LinearGradient>
      </Pressable>
    </View>
  );
}

function WeekDot({
  label,
  accent,
  checkOn,
  planned,
  done,
  isToday,
}: {
  label: string;
  accent: string;
  checkOn: string;
  planned: boolean;
  done: boolean;
  isToday: boolean;
}) {
  const inner = (
    <View
      style={[
        styles.dot,
        done && {
          backgroundColor: accent,
          borderColor: accent,
          shadowColor: accent,
          shadowOpacity: 0.55,
          shadowRadius: 7,
          shadowOffset: { width: 0, height: 0 },
        },
        !done &&
          planned && {
            backgroundColor: "transparent",
            borderColor: accent,
            borderStyle: "dashed",
            borderWidth: 1.5,
          },
        !done &&
          !planned && {
            backgroundColor: "rgba(255,255,255,0.1)",
            borderColor: "transparent",
          },
      ]}
    >
      {done ? <MaterialCommunityIcons name="check" size={12} color={checkOn} /> : null}
    </View>
  );

  return (
    <View style={styles.day} accessible accessibilityLabel={`${label}${done ? ", ✓" : ""}`}>
      {isToday && !done ? <View style={styles.dotTodayRing}>{inner}</View> : inner}
      <Text style={[styles.dow, isToday && { color: ZYNC.ink }]} maxFontSizeMultiplier={1.1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 8,
    overflow: "visible",
    shadowOpacity: 0.3,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 12 },
  },
  card: {
    borderRadius: UI.radius.hero,
    overflow: "hidden",
    paddingTop: 16,
    paddingHorizontal: 16,
    paddingBottom: 14,
    minHeight: 236,
  },
  scrim: { ...StyleSheet.absoluteFill },
  deep: { position: "absolute", left: 0, right: 0, bottom: 0, height: "58%" },
  ghost: { top: "6%", left: "18%" },
  titles: { flex: 1, minWidth: 0, zIndex: 5, paddingRight: 140 },
  activePill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(6,7,12,0.45)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  activeDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    shadowOpacity: 0.8,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 0 },
  },
  activeText: {
    ...TYPE.satoshiBold,
    fontSize: 12,
    color: ZYNC.ink,
  },
  name: {
    ...TYPE.clash,
    marginTop: 12,
    fontSize: 28,
    lineHeight: 30,
    letterSpacing: -0.8,
    color: ZYNC.ink,
  },
  nameLong: {
    fontSize: 20,
    lineHeight: 22,
    letterSpacing: -0.5,
  },
  nameSecondary: {
    ...TYPE.clash,
    marginTop: 2,
    fontSize: 24,
    lineHeight: 26,
    letterSpacing: -0.6,
    color: ZYNC.ink,
  },
  meta: {
    ...TYPE.satoshi,
    marginTop: 8,
    fontSize: 13,
    lineHeight: 18,
    color: "rgba(255,255,255,0.7)",
  },
  // Above the mascot so dots / Editar never sit under feet or props.
  footer: {
    marginTop: 22,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 10,
    zIndex: 8,
  },
  week: { flexDirection: "row", alignItems: "flex-end", gap: 7, flexShrink: 1 },
  day: { alignItems: "center", width: 22 },
  dot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "transparent",
  },
  dotTodayRing: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  dow: {
    ...TYPE.satoshiBold,
    marginTop: 4,
    fontSize: 10,
    color: "rgba(255,255,255,0.72)",
  },
  edit: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.28)",
    backgroundColor: "rgba(10,11,16,0.42)",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 0,
  },
  editText: { ...TYPE.satoshiBold, fontSize: 13, color: ZYNC.ink },
});
