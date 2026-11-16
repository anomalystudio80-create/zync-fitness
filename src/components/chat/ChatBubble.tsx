import { MaterialCommunityIcons } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";

import { ProposalCard } from "@/components/chat/ProposalCard";
import { TYPE } from "@/lib/fonts";
import { ZYNC } from "@/lib/theme";
import type { ChatMessage } from "@/types/chat";

export function ChatBubble({
  message,
  onAcceptProposal,
  onDeclineProposal,
  replace = false,
}: {
  message: ChatMessage;
  onAcceptProposal?: () => void;
  onDeclineProposal?: () => void;
  replace?: boolean;
}) {
  const isUser = message.role === "user";

  if (isUser) {
    return (
      <View className="mb-3 flex-row justify-end pl-10">
        <View style={styles.userBubble}>
          <Text style={styles.userText}>{message.text}</Text>
        </View>
      </View>
    );
  }

  return (
    <View className="mb-3 flex-row gap-2.5 pr-6">
      <View style={styles.mark}>
        <MaterialCommunityIcons name="lightning-bolt" size={13} color={ZYNC.orange} />
      </View>
      <View className="flex-1">
        <View style={[styles.coachBubble, message.kind === "error" && styles.errorBubble]}>
          <Text style={[styles.coachText, message.kind === "error" && styles.errorText]}>
            {message.text}
          </Text>
        </View>
        {message.proposal ? (
          <ProposalCard
            proposal={message.proposal}
            state={message.proposalState ?? "open"}
            onAccept={onAcceptProposal}
            onDecline={onDeclineProposal}
            replace={replace}
          />
        ) : null}
      </View>
    </View>
  );
}

/** Three-dot indicator shown while the trainer is composing a reply. */
export function ThinkingBubble() {
  return (
    <View className="mb-3 flex-row gap-2.5">
      <View style={styles.mark}>
        <MaterialCommunityIcons name="lightning-bolt" size={13} color={ZYNC.orange} />
      </View>
      <View style={[styles.coachBubble, styles.thinking]}>
        {[0, 1, 2].map((index) => (
          <View
            key={index}
            style={[styles.dot, { opacity: 0.4 + index * 0.25 }]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  userBubble: {
    borderRadius: 20,
    borderBottomRightRadius: 6,
    backgroundColor: ZYNC.orange,
    shadowColor: ZYNC.orange,
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  userText: {
    ...TYPE.satoshi,
    fontSize: 14,
    lineHeight: 20,
    color: ZYNC.ink,
  },
  mark: {
    marginTop: 2,
    height: 28,
    width: 28,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(28,30,38,0.88)",
  },
  coachBubble: {
    alignSelf: "flex-start",
    borderRadius: 20,
    borderTopLeftRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(28,30,38,0.88)",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  coachText: {
    ...TYPE.satoshi,
    fontSize: 14,
    lineHeight: 20,
    color: ZYNC.ink,
  },
  errorBubble: {
    borderColor: "rgba(255,69,58,0.45)",
    backgroundColor: "rgba(255,69,58,0.10)",
  },
  errorText: {
    color: ZYNC.ember,
  },
  thinking: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  dot: {
    height: 6,
    width: 6,
    borderRadius: 3,
    backgroundColor: ZYNC.ghost,
  },
});
