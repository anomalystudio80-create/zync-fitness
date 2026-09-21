import { useEffect, useRef } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { ChatBubble, ThinkingBubble } from "@/components/chat/ChatBubble";
import { Composer, QuickReplies } from "@/components/chat/Composer";
import { Heading, Label } from "@/components/ui/Typography";
import { TYPE } from "@/lib/fonts";
import { PENDING_CHIPS } from "@/lib/negotiate";
import { ZYNC } from "@/lib/theme";
import type { ChatController } from "@/types/chat";

/**
 * Full-screen daily check-in. The injected ChatController owns persistence,
 * streak writes, and the trainer engine (mock / OpenAI / Edge).
 */
export function ChatPanel({ chat }: { chat: ChatController }) {
  const scroll = useRef<ScrollView>(null);
  const previousCount = useRef(0);

  useEffect(() => {
    const count = chat.messages.length + (chat.isThinking ? 1 : 0);
    if (count <= 1 || count === previousCount.current) {
      previousCount.current = count;
      return;
    }
    previousCount.current = count;
    const handle = requestAnimationFrame(() => {
      scroll.current?.scrollToEnd({ animated: true });
    });
    return () => cancelAnimationFrame(handle);
  }, [chat.messages, chat.isThinking]);

  return (
    <View className="flex-1 bg-obsidian" style={{ backgroundColor: ZYNC.obsidian }}>
      <View style={styles.header}>
        <View>
          <Label style={styles.kicker}>Coach</Label>
          <Heading style={styles.title}>Daily check-in</Heading>
        </View>
        <EngineBadge engine={chat.engine} />
      </View>

      <ScrollView
        ref={scroll}
        className="flex-1"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12 }}
        keyboardShouldPersistTaps="handled"
      >
        {chat.messages.map((message) => {
          const open =
            (message.proposalState ?? "open") === "open" &&
            !chat.isLogging &&
            !chat.checkedInToday;
          return (
            <ChatBubble
              key={message.id}
              message={message}
              replace={Boolean(chat.sessionPending)}
              onAcceptProposal={
                chat.acceptProposal && message.proposal && open
                  ? () => chat.acceptProposal?.(message)
                  : undefined
              }
              onDeclineProposal={
                chat.declineProposal && message.proposal && open
                  ? () => chat.declineProposal?.(message)
                  : undefined
              }
            />
          );
        })}
        {chat.isThinking ? <ThinkingBubble /> : null}
      </ScrollView>

      <View style={styles.composer}>
        <QuickReplies
          replies={
            chat.sessionPending && !chat.checkedInToday
              ? [...PENDING_CHIPS]
              : chat.quickReplies
          }
          onSelect={chat.send}
          disabled={chat.isThinking || Boolean(chat.isLogging)}
        />
        <Composer onSend={chat.send} disabled={chat.isThinking || Boolean(chat.isLogging)} />
      </View>
    </View>
  );
}

function EngineBadge({ engine }: { engine?: ChatController["engine"] }) {
  const label = engine === "edge" ? "Edge" : "Mock";
  return (
    <View style={styles.badge}>
      <Text style={styles.badgeLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: ZYNC.surface,
    backgroundColor: ZYNC.obsidian,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  kicker: {
    fontSize: 11,
    letterSpacing: 1.6,
  },
  title: {
    fontSize: 16,
    letterSpacing: 0.2,
  },
  composer: {
    borderTopWidth: 1,
    borderTopColor: ZYNC.surface,
    backgroundColor: ZYNC.obsidian,
    paddingHorizontal: 20,
    paddingBottom: 12,
    paddingTop: 10,
  },
  badge: {
    borderRadius: 999,
    backgroundColor: "rgba(10,132,255,0.16)",
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeLabel: {
    ...TYPE.satoshiBold,
    fontSize: 10,
    letterSpacing: 0.8,
    textTransform: "uppercase",
    color: ZYNC.steel,
  },
});
