import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/ScaledText";

import { TYPE } from "@/lib/fonts";
import { PLAYER_RIR, type PlayerSetType } from "@/lib/setCapture";
import { UI, ZYNC } from "@/lib/theme";
import type { SetDraft } from "@/lib/ghostSets";
import { t } from "@/i18n";

type Props = {
  set: SetDraft;
  unilateral: boolean;
  onChange: (patch: Partial<SetDraft>) => void;
  compact?: boolean;
};

/**
 * Gym-friendly Phase 3 capture: working/warmup toggle, optional RIR 0–5,
 * and L/R only on unilateral lifts. Omitting RIR stores null.
 */
export function SetCaptureBar({ set, unilateral, onChange, compact = false }: Props) {
  const kind: PlayerSetType = set.set_type === "warmup" ? "warmup" : "working";
  const rir = set.rir ?? null;
  const side = set.side === "left" || set.side === "right" ? set.side : null;

  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]} testID="set-capture-bar">
      <View style={styles.row}>
        <Chip
          label={t("player.setTypeWorking")}
          selected={kind === "working"}
          onPress={() => onChange({ set_type: "working", confirmed: false })}
        />
        <Chip
          label={t("player.setTypeWarmup")}
          selected={kind === "warmup"}
          onPress={() => onChange({ set_type: "warmup", confirmed: false })}
        />
        {unilateral ? (
          <>
            <Chip
              label={t("player.sideL")}
              selected={side === "left"}
              onPress={() =>
                onChange({ side: side === "left" ? "unknown" : "left", confirmed: false })
              }
            />
            <Chip
              label={t("player.sideR")}
              selected={side === "right"}
              onPress={() =>
                onChange({ side: side === "right" ? "unknown" : "right", confirmed: false })
              }
            />
          </>
        ) : null}
      </View>
      <View style={styles.row}>
        <Text style={styles.rirLabel}>{t("player.rir")}</Text>
        <Chip
          label={t("player.rirOmit")}
          selected={rir == null}
          onPress={() => onChange({ rir: null, confirmed: false })}
        />
        {Array.from({ length: PLAYER_RIR.max - PLAYER_RIR.min + 1 }, (_, i) => PLAYER_RIR.min + i).map(
          (value) => (
            <Chip
              key={value}
              label={String(value)}
              selected={rir === value}
              onPress={() => onChange({ rir: value, confirmed: false })}
            />
          ),
        )}
      </View>
    </View>
  );
}

function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipOn]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 10, gap: 6, alignItems: "center", width: "100%", maxWidth: 320 },
  wrapCompact: { marginTop: 6, alignItems: "stretch", maxWidth: "100%" },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: 6 },
  rirLabel: {
    ...TYPE.satoshiBold,
    fontSize: 10,
    letterSpacing: 1.1,
    textTransform: "uppercase",
    color: ZYNC.ghost,
    marginRight: 2,
  },
  chip: {
    minHeight: 28,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: UI.glassBorder,
    backgroundColor: UI.glassFill,
    alignItems: "center",
    justifyContent: "center",
  },
  chipOn: {
    borderColor: ZYNC.orange,
    backgroundColor: UI.orangeTint,
  },
  chipText: { ...TYPE.satoshiBold, fontSize: 11, color: ZYNC.ghost },
  chipTextOn: { color: UI.peach },
});
