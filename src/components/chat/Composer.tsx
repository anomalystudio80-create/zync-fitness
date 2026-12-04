import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text, TextInput } from "@/components/ui/ScaledText";

import { TYPE } from "@/lib/fonts";
import { REWARD, UI, ZYNC } from "@/lib/theme";
import { t } from "@/i18n";

export function Composer({
  onSend,
  disabled = false,
}: {
  onSend: (text: string) => void;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const canSend = draft.trim().length > 0 && !disabled;

  const submit = () => {
    if (!canSend) return;
    onSend(draft);
    setDraft("");
  };

  return (
    <View className="flex-row items-end gap-2">
      <View style={styles.field}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={submit}
          editable={!disabled}
          placeholder={t("chat.placeholder")}
          placeholderTextColor={ZYNC.ghost}
          selectionColor={ZYNC.orange}
          returnKeyType="send"
          accessibilityLabel={t("chat.messageTrainer")}
          style={styles.input}
          multiline
        />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("chat.send")}
        onPress={submit}
        disabled={!canSend}
        style={({ pressed }) => [styles.send, !canSend && styles.sendOff, pressed && canSend && { transform: [{ scale: 0.94 }] }]}
      >
        {canSend ? (
          <LinearGradient colors={REWARD.pick} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        ) : null}
        <MaterialCommunityIcons name="arrow-up" size={20} color={canSend ? ZYNC.ink : UI.muted} />
      </Pressable>
    </View>
  );
}

export function QuickReplies({
  replies,
  onSelect,
  disabled = false,
}: {
  replies: string[];
  onSelect: (text: string) => void;
  disabled?: boolean;
}) {
  if (replies.length === 0) return null;

  return (
    <View className="mb-2.5 flex-row flex-wrap gap-1.5">
      {replies.map((reply) => (
        <Pressable
          key={reply}
          accessibilityRole="button"
          onPress={() => onSelect(reply)}
          disabled={disabled}
          style={({ pressed }) => [styles.chip, disabled && { opacity: 0.5 }, pressed && { opacity: 0.7 }]}
        >
          <Text style={styles.chipLabel}>{reply}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    minHeight: 48,
    flex: 1,
    justifyContent: "center",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: UI.glassBorder,
    backgroundColor: UI.glassFill,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  input: {
    ...TYPE.satoshi,
    maxHeight: 110,
    padding: 0,
    fontSize: 15,
    color: ZYNC.ink,
    outlineStyle: "none",
  } as never,
  send: {
    height: 48,
    width: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 24,
    overflow: "hidden",
    shadowColor: ZYNC.orange,
    shadowOpacity: 0.4,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  sendOff: { backgroundColor: UI.glassFill, borderWidth: 1, borderColor: UI.glassBorder, shadowOpacity: 0 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: UI.orangeLine,
    backgroundColor: UI.orangeTint,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  chipLabel: {
    ...TYPE.satoshiBold,
    fontSize: 12,
    color: UI.peach,
  },
});
