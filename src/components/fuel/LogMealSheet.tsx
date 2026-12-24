import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { type ReactNode, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text, TextInput } from "@/components/ui/ScaledText";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LinearGradient } from "expo-linear-gradient";

import { GradientButton } from "@/components/ui/GradientButton";
import { InlineError, Skeleton } from "@/components/ui/StateViews";
import { foodDisplayName } from "@/lib/fuel/displayName";
import { Body, Heading, Label } from "@/components/ui/Typography";
import { TYPE } from "@/lib/fonts";
import {
  applyCalorieCorrection,
  formatFoodCalories,
  mealReadyToSave,
  parseMealText,
  type ParsedFood,
} from "@/lib/fuel/parseMealText";
import { groundPhotoEstimate, photoEstimateToFoods, type ScanFailure } from "@/lib/fuel/photoFoods";
import { trackPaywallEvent } from "@/lib/paywallEvents";
import { freeScansLeft, photoScanGate } from "@/lib/fuel/freeScan";
import { useAuth } from "@/hooks/useAuth";
import { loadFreeScansUsed, recordFreeScanUsed } from "@/services/deviceStores";
import { useSubscription } from "@/lib/subscription";
import { REWARD, UI, ZYNC } from "@/lib/theme";
import { compressMealPhoto, estimateMealPhoto, pickMealPhoto, type PhotoSource } from "@/services/mealScan";
import type { FuelSlot } from "@/types/database";
import { t } from "@/i18n";
import { WEB_FIXED_FILL } from "@/components/ui/webFixedFill";

const SLOT_LABEL: Record<FuelSlot, string> = {
  get breakfast() { return t("fuel.slot.breakfast"); },
  get lunch() { return t("fuel.slot.lunch"); },
  get dinner() { return t("fuel.slot.dinner"); },
  get snack() { return t("fuel.slot.snack"); },
  get pre_workout() { return t("fuel.slot.pre_workout"); },
  get post_workout() { return t("fuel.slot.post_workout"); },
};

export function LogMealSheet({
  open,
  slot,
  preset,
  onClose,
  onSave,
  hideKcal = false,
}: {
  open: boolean;
  slot: FuelSlot;
  preset: ParsedFood[] | null;
  onClose: () => void;
  onSave: (foods: ParsedFood[]) => void;
  hideKcal?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState("");
  const [foods, setFoods] = useState<ParsedFood[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scanNote, setScanNote] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setText("");
    setScanNote(null);
    setFoods(preset ?? []);
    // Preset is read when the sheet opens. Including the array would wipe kcal edits on each parent render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, slot]);

  const { isPremium } = useSubscription();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  // One free photo scan before the paywall (off until the server allows it; see freeScan.ts).
  const [freeUsed, setFreeUsed] = useState(0);
  useEffect(() => {
    let active = true;
    void loadFreeScansUsed(userId).then((used) => {
      if (active) setFreeUsed(used);
    });
    return () => {
      active = false;
    };
  }, [userId, open]);
  const freeLeft = freeScansLeft({ isPremium, used: freeUsed });
  const canSave = mealReadyToSave(foods) && !scanning;
  const fromPhoto = foods.some((food) => food.certainty === "photo");
  const totalKcal = foods.every((food) => food.calories != null)
    ? Math.round(foods.reduce((sum, food) => sum + (food.calories ?? 0), 0))
    : null;

  // Photo scans are Premium-only: free users go to the paywall framed around them.
  const openPhotoPaywall = () => {
    trackPaywallEvent("photo_scan_locked", {});
    onClose();
    setTimeout(() => router.push({ pathname: "/paywall", params: { moment: "photo-scan" } }), 350);
  };

  const scanFailed = (reason: ScanFailure) => {
    if (reason === "premium-required") {
      openPhotoPaywall();
      return;
    }
    if (reason === "limit-daily") {
      setScanNote(t("fuel.photoDailyLimit"));
      return;
    }
    setScanNote(
      reason === "no-food"
        ? t("fuel.photoNoFood")
        : reason === "too-large"
          ? t("fuel.photoTooLarge")
          : t("fuel.photoUnavailable"),
    );
  };

  const scanPhoto = async (source: PhotoSource) => {
    if (scanning) return;
    if (photoScanGate({ isPremium, used: freeUsed }) === "paywall") {
      openPhotoPaywall();
      return;
    }
    setScanNote(null);
    const picked = await pickMealPhoto(source).catch(() => "cancelled" as const);
    if (picked === "cancelled") return;
    if (picked === "denied") {
      Alert.alert(
        source === "camera" ? t("fuel.cameraDeniedTitle") : t("fuel.libraryDeniedTitle"),
        t("fuel.permissionDeniedBody"),
        [
          { text: t("fuel.notNow"), style: "cancel" },
          { text: t("fuel.openSettings"), onPress: () => void Linking.openSettings() },
        ],
      );
      return;
    }
    setScanning(true);
    try {
      const image = await compressMealPhoto(picked);
      const result = await estimateMealPhoto(image);
      if (!result.ok) {
        scanFailed(result.reason);
        return;
      }
      const grounded = groundPhotoEstimate(result.estimate);
      if ("fallback" in grounded) {
        setScanNote(t("nutrition.scannerUnavailable"));
      } else if (grounded.needs_clarification) {
        setScanNote(grounded.clarification_questions[0] ?? t("nutrition.scannerUncertain"));
      }
      setFoods(photoEstimateToFoods(result.estimate));
      // Only a returned estimate uses the free scan; failures don't.
      if (!isPremium && !result.premium) {
        trackPaywallEvent("free_scan_used", {});
        void recordFreeScanUsed(userId).then(setFreeUsed);
      }
    } catch {
      scanFailed("unavailable");
    } finally {
      setScanning(false);
    }
  };

  const sheet = (
    <Pressable accessibilityLabel={t("fuel.dismissLog")} onPress={onClose} style={styles.overlay}>
      <Pressable
        onPress={(event) => event.stopPropagation()}
        className="rounded-t-[32px] border-t border-orange/30 bg-surface px-5 pt-3"
        style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}
      >
        <View className="mb-4 items-center">
          <View className="h-1.5 w-12 rounded-full bg-white/20" />
        </View>
        <Text style={styles.kicker}>{SLOT_LABEL[slot]}</Text>
        <Heading accessibilityRole="header" style={styles.title}>{t("fuel.logFood")}</Heading>
        {preset ? null : <Body style={styles.hint}>{t("fuel.photoHint")}</Body>}

        {/* Inputs scroll inside the sheet so the keyboard never hides them or the save button. */}
        <ScrollView
          style={styles.body}
          contentContainerStyle={{ paddingBottom: 4 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
        >
        {preset ? null : (
          <>
            {Platform.OS === "web" ? null : (
              <View style={styles.scanCard}>
                <LinearGradient
                  pointerEvents="none"
                  colors={["rgba(255,92,0,0.20)", "rgba(28,30,38,0)"]}
                  start={{ x: 1, y: 0 }}
                  end={{ x: 0.2, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <View style={styles.scanHead}>
                  <LinearGradient colors={REWARD.pick} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.scanIcon}>
                    <MaterialCommunityIcons name="camera-iris" size={22} color={ZYNC.ink} />
                  </LinearGradient>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.scanTitle}>{t("scanUi.title")}</Text>
                    <Body style={styles.scanBody}>{t("scanUi.body")}</Body>
                  </View>
                  {isPremium ? null : (
                    <View style={styles.premiumBadge}>
                      <MaterialCommunityIcons name={freeLeft > 0 ? "gift-outline" : "crown-outline"} size={11} color={ZYNC.obsidian} />
                      <Text style={styles.premiumBadgeText}>{freeLeft > 0 ? t("fuel.freeScanBadge") : t("fuel.premiumBadge")}</Text>
                    </View>
                  )}
                </View>
                {scanning ? (
                  <View style={styles.scanning} accessibilityLiveRegion="polite">
                    <View className="flex-row items-center gap-2">
                      <ActivityIndicator size="small" color={ZYNC.orange} />
                      <Body style={styles.scanningLabel}>{t("fuel.photoScanning")}</Body>
                    </View>
                    <Skeleton height={12} width="86%" />
                    <Skeleton height={12} width="58%" />
                  </View>
                ) : (
                  <View style={styles.photoRow}>
                    {(["camera", "library"] as const).map((source) => (
                      <GradientButton
                        key={source}
                        size="md"
                        variant={source === "camera" ? "primary" : "glass"}
                        leadingIcon={source === "camera" ? "camera-outline" : "image-outline"}
                        label={source === "camera" ? t("fuel.takePhoto") : t("fuel.choosePhoto")}
                        accessibilityLabel={`${source === "camera" ? t("fuel.takePhoto") : t("fuel.choosePhoto")}${isPremium ? "" : `, ${freeLeft > 0 ? t("fuel.freeScanBadge") : t("fuel.premiumBadge")}`}`}
                        disabled={scanning}
                        onPress={() => void scanPhoto(source)}
                        style={{ flex: 1 }}
                      />
                    ))}
                  </View>
                )}
              </View>
            )}
            {scanNote ? <InlineError message={scanNote} style={{ marginTop: 10 }} /> : null}
            {fromPhoto ? (
              <View style={styles.estimateBanner}>
                <MaterialCommunityIcons name="information-outline" size={15} color={ZYNC.orange} />
                <Body style={styles.estimateText}>{t("fuel.photoEstimateBanner")}</Body>
              </View>
            ) : null}
            {Platform.OS === "web" ? null : (
              <View style={styles.orRow}>
                <View style={styles.orLine} />
                <Text style={styles.orLabel}>{t("scanUi.or")}</Text>
                <View style={styles.orLine} />
              </View>
            )}
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={t("fuel.mealPlaceholder")}
              placeholderTextColor={ZYNC.ghost}
              style={styles.input}
              autoCorrect
              returnKeyType="done"
              onSubmitEditing={() => setFoods(parseMealText(text))}
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => setFoods(parseMealText(text))}
              style={({ pressed }) => [styles.secondary, pressed && { opacity: 0.7 }]}
            >
              <MaterialCommunityIcons name="text-search" size={15} color={ZYNC.ink} />
              <Text style={styles.secondaryLabel}>{t("fuel.readIt")}</Text>
            </Pressable>
          </>
        )}

        <View className="mt-3 gap-2">
          {foods.map((food, index) => (
            <View key={`${food.name}-${index}`} style={styles.row}>
              <View className="min-w-0 flex-1">
                {food.certainty === "photo" ? (
                  <TextInput
                    value={food.name}
                    accessibilityLabel={t("fuel.editFoodName")}
                    onChangeText={(name) =>
                      setFoods((current) =>
                        current.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, name: name.slice(0, 60) } : item,
                        ),
                      )
                    }
                    style={styles.nameInput}
                  />
                ) : (
                  <Body numberOfLines={1} style={{ fontSize: 14 }}>
                    {foodDisplayName(food.name)}
                  </Body>
                )}
                <Body style={styles.macros}>
                  {food.certainty === "photo"
                    ? `${food.note ? `${food.note} · ` : ""}${food.protein_g}p · ${food.carbs_g}c · ${food.fat_g}f · ${t("fuel.photoEstimateLabel")}`
                    : food.certainty === "catalog"
                    ? `${food.protein_g ?? "—"}p · ${food.carbs_g ?? "—"}c · ${food.fat_g ?? "—"}f · ${t("fuel.estimateLabel")}`
                    : food.certainty === "corrected"
                      ? food.protein_g == null
                        ? t("fuel.macrosIncomplete")
                        : `${food.protein_g}p · ${food.carbs_g}c · ${food.fat_g}f`
                      : food.certainty === "ambiguous"
                        ? t("fuel.ambiguousPortion")
                        : t("fuel.notInList")}
                </Body>
                {food.noteKey ? (
                  <Body style={[styles.macros, { marginTop: 2 }]}>{t(food.noteKey)}</Body>
                ) : null}
              </View>
              {hideKcal ? (
                <Body accessibilityLabel={t("nutrition.a11yHidden")} style={styles.macros}>
                  {t("nutrition.energyHidden")}
                </Body>
              ) : (
                <TextInput
                  value={formatFoodCalories(food)}
                  placeholder={t("fuel.enterKcal")}
                  placeholderTextColor={ZYNC.ghost}
                  keyboardType="number-pad"
                  onChangeText={(value) => {
                    const digits = value.replace(/[^\d]/g, "");
                    const calories =
                      digits.length === 0 ? null : Number.parseInt(digits, 10);
                    setFoods((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index
                          ? applyCalorieCorrection(
                              item,
                              calories != null && Number.isFinite(calories) ? calories : null,
                            )
                          : item,
                      ),
                    );
                  }}
                  style={styles.kcal}
                />
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("fuel.removeFood")}
                hitSlop={8}
                onPress={() => setFoods((current) => current.filter((_, itemIndex) => itemIndex !== index))}
              >
                <MaterialCommunityIcons name="close" size={16} color={ZYNC.ghost} />
              </Pressable>
            </View>
          ))}
        </View>

        {foods.length > 1 && totalKcal !== null ? (
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>{t("scanUi.total")}</Text>
            <Text style={styles.totalValue}>
              {hideKcal ? t("nutrition.energyHidden") : t("scanUi.kcal", { kcal: totalKcal })}
            </Text>
          </View>
        ) : null}

        {foods.length > 0 && !canSave ? (
          <Body style={[styles.macros, { marginTop: 10 }]}>{t("fuel.cannotSaveUnknown")}</Body>
        ) : null}
        </ScrollView>

        <GradientButton
          label={t("fuel.addTo", { slot: SLOT_LABEL[slot].toLowerCase() })}
          leadingIcon="plus"
          disabled={!canSave}
          onPress={() => onSave(foods)}
          style={{ marginTop: 16 }}
        />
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
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {sheet}
      </KeyboardAvoidingView>
    </Modal>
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
  fill: { flex: 1 },
  sheet: {
    // Leaves the status bar and a sliver of backdrop visible on an iPhone SE with the keyboard up.
    maxHeight: "92%",
  },
  body: {
    flexGrow: 0,
    flexShrink: 1,
  },
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(6,7,12,0.72)",
    ...WEB_FIXED_FILL,
  },
  kicker: { ...TYPE.satoshi, fontSize: 14, color: ZYNC.ghost },
  title: { marginTop: 2, fontSize: 26, lineHeight: 31, letterSpacing: -0.6 },
  hint: { marginTop: 4, fontSize: 13, lineHeight: 18, color: ZYNC.ghost },
  scanCard: {
    marginTop: 16,
    overflow: "hidden",
    borderRadius: UI.radius.card,
    borderWidth: 1,
    borderColor: UI.orangeLine,
    backgroundColor: ZYNC.surface,
    padding: 16,
  },
  scanHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  scanIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: ZYNC.orange,
    shadowOpacity: 0.45,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
  },
  scanTitle: { ...TYPE.clash, fontSize: 17, lineHeight: 22, color: ZYNC.ink },
  scanBody: { marginTop: 2, fontSize: 12, lineHeight: 17, color: ZYNC.ghost },
  scanningLabel: { fontSize: 13, color: UI.softInk },
  orRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 18 },
  orLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: UI.glassBorder },
  orLabel: { ...TYPE.satoshi, fontSize: 12, color: UI.muted },
  totalRow: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: UI.radius.row,
    backgroundColor: UI.orangeTint,
    borderWidth: 1,
    borderColor: UI.orangeLine,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  totalLabel: { ...TYPE.satoshiBold, fontSize: 13, color: UI.peach },
  totalValue: { ...TYPE.clash, fontSize: 18, color: ZYNC.ink },
  input: {
    ...TYPE.satoshi,
    marginTop: 14,
    borderRadius: UI.radius.row,
    borderWidth: 1,
    borderColor: UI.glassBorder,
    backgroundColor: UI.glassFill,
    color: ZYNC.ink,
    fontSize: 15,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  secondary: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: UI.glassBorder,
    backgroundColor: UI.glassFill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  secondaryLabel: {
    ...TYPE.satoshiBold,
    fontSize: 13,
    color: ZYNC.ink,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: UI.radius.row,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    backgroundColor: ZYNC.surface,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  macros: {
    marginTop: 2,
    fontSize: 11,
    color: ZYNC.ghost,
  },
  photoRow: { flexDirection: "row", gap: 10, marginTop: 14 },
  premiumBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    marginLeft: 2,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: ZYNC.orange,
  },
  premiumBadgeText: { ...TYPE.satoshiBold, fontSize: 10, letterSpacing: 0.3, color: ZYNC.obsidian },
  photoButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255,92,0,0.35)",
    backgroundColor: "rgba(255,92,0,0.08)",
    paddingHorizontal: 10,
  },
  photoLabel: { ...TYPE.satoshiBold, fontSize: 13, color: ZYNC.ink, flexShrink: 1 },
  scanning: { gap: 10, marginTop: 16 },
  estimateBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    marginTop: 10,
    borderRadius: UI.radius.row,
    borderWidth: 1,
    borderColor: UI.orangeLine,
    backgroundColor: UI.orangeTint,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  estimateText: { flex: 1, fontSize: 12, lineHeight: 16, color: ZYNC.ink },
  nameInput: {
    ...TYPE.satoshi,
    fontSize: 14,
    color: ZYNC.ink,
    paddingVertical: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255,255,255,0.2)",
  },
  kcal: {
    ...TYPE.satoshiBold,
    minWidth: 64,
    borderRadius: 12,
    backgroundColor: UI.sunken,
    color: ZYNC.ink,
    fontSize: 14,
    textAlign: "center",
    paddingVertical: 6,
  },
});
