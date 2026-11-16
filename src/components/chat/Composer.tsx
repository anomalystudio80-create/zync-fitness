import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { TYPE } from "@/lib/fonts";
import { ZYNC } from "@/lib/theme";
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
        style={[styles.send, { backgroundColor: canSend ? ZYNC.orange : "rgba(255,255,255,0.10)" }]}
      >
        <MaterialCommunityIcons
          name="arrow-up"
          size={18}
          color={canSend ? ZYNC.ink : ZYNC.ghost}
        />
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
          style={styles.chip}
        >
          <Text style={styles.chipLabel}>{reply}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    minHeight: 44,
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(28,30,38,0.88)",
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  input: {
    ...TYPE.satoshi,
    maxHeight: 96,
    padding: 0,
    fontSize: 14,
    color: ZYNC.ink,
    outlineStyle: "none",
  } as never,
  send: {
    height: 44,
    width: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
  },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(28,30,38,0.88)",
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipLabel: {
    ...TYPE.satoshi,
    fontSize: 11,
    color: ZYNC.ghost,
  },
});
