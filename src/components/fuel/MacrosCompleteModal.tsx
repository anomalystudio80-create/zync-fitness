import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import ViewShot, { type ViewShotRef } from "react-native-view-shot";

import { RewardModal } from "@/components/reward/RewardModal";
import { ProgressRing } from "@/components/ui/ProgressRing";
import { Text } from "@/components/ui/ScaledText";
import type { MacroRing } from "@/lib/fuel/macroComplete";
import { TYPE } from "@/lib/fonts";
import { UI, ZYNC } from "@/lib/theme";
import { shareCardImage } from "@/services/shareCard";
import { t } from "@/i18n";

/** Frame 06: once a day when calories + protein land on target. */
export function MacrosCompleteModal({
  rings,
  name,
  onClose,
}: {
  rings: MacroRing[] | null;
  name: string | null;
  onClose: () => void;
}) {
  const shot = useRef<ViewShotRef>(null);
  const [sharing, setSharing] = useState(false);
  if (!rings) return null;

  const share = async () => {
    setSharing(true);
    try {
      const [kcal, protein] = rings;
      await shareCardImage(
        shot.current,
        t("macros.shareText", { kcal: kcal?.value ?? 0, protein: protein?.value ?? 0 }),
      );
    } finally {
      setSharing(false);
    }
  };

  return (
    <RewardModal
      visible
      showMascot={false}
      icon="food-apple"
      titleTop={t("macros.titleTop")}
      titleAccent={t("macros.titleAccent")}
      shareLabel={t("complete.share")}
      sharing={sharing}
      onShare={() => void share()}
      doneLabel={t("complete.done")}
      onDone={onClose}
    >
      <Text style={styles.kicker}>{t("macros.kicker")}</Text>
      <Text style={styles.coach}>{name ? t("macros.coachLine", { name }) : t("macros.coachLineNoName")}</Text>
      <ViewShot ref={shot} options={{ format: "png", quality: 1, result: "tmpfile" }} style={styles.shot}>
        <View style={styles.card}>
          {rings.map((ring, index) => (
            <View key={ring.key} style={styles.cell}>
              <ProgressRing size={88} stroke={9} progress={ring.progress} from={0} delayMs={300 + index * 120} durationMs={900} glow>
                <Text style={styles.v} maxFontSizeMultiplier={1.1}>
                  {ring.value.toLocaleString()}
                </Text>
                <Text style={styles.u} maxFontSizeMultiplier={1.1}>
                  {ring.unit}
                </Text>
              </ProgressRing>
              <Text style={styles.lab}>{t(`macros.${ring.key}`)}</Text>
              <Text style={styles.goal}>
                {ring.value.toLocaleString()} / {ring.target.toLocaleString()}
                {ring.unit === "g" ? " g" : ""}
              </Text>
            </View>
          ))}
        </View>
      </ViewShot>
    </RewardModal>
  );
}

const styles = StyleSheet.create({
  kicker: { ...TYPE.satoshiBold, marginTop: 8, textAlign: "center", fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase", color: ZYNC.ghost },
  coach: { ...TYPE.satoshi, marginTop: 12, marginHorizontal: 4, textAlign: "center", fontSize: 14, lineHeight: 19, color: ZYNC.ghost },
  shot: { marginTop: 18, borderRadius: 24, backgroundColor: ZYNC.obsidian },
  card: {
    flexDirection: "row",
    flexWrap: "wrap",
    rowGap: 14,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: "rgba(255,92,0,0.35)",
    backgroundColor: "rgba(255,92,0,0.08)",
    paddingTop: 16,
    paddingHorizontal: 10,
    paddingBottom: 14,
  },
  cell: { width: "50%", alignItems: "center", gap: 6 },
  v: { ...TYPE.clash, fontSize: 16, letterSpacing: -0.5, color: ZYNC.ink },
  u: { ...TYPE.satoshiBold, marginTop: 2, fontSize: 9, letterSpacing: 0.4, color: ZYNC.ghost },
  lab: { ...TYPE.satoshiBold, fontSize: 11, letterSpacing: 0.7, textTransform: "uppercase", color: ZYNC.ghost },
  goal: { ...TYPE.satoshi, marginTop: -4, fontSize: 11, color: UI.softInk },
});
