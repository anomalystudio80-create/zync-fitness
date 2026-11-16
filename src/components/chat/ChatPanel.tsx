import { useEffect, useRef } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { ChatBubble, ThinkingBubble } from "@/components/chat/ChatBubble";
import { Composer, QuickReplies } from "@/components/chat/Composer";
import { Pill } from "@/components/ui/Pill";
import { PageHeader } from "@/components/ui/SectionHeading";
import { TYPE } from "@/lib/fonts";
import { PENDING_CHIPS } from "@/lib/negotiate";
import { ZYNC } from "@/lib/theme";
import type { ChatController } from "@/types/chat";
import { t } from "@/i18n";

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
    <View className="flex-1">
      <View style={styles.header}>
        <PageHeader
          kicker={t("tabs.coach")}
          title={t("chat.dailyCheckIn")}
          right={<EngineBadge engine={chat.engine} />}
        />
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
        {chat.messages.some((message) => message.kind === "error") && chat.retryLast ? (
          <Pressable
            accessibilityRole="button"
            onPress={chat.retryLast}
            style={styles.retry}
          >
            <Text style={styles.retryLabel}>{t("chat.retry")}</Text>
          </Pressable>
        ) : null}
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
  return <Pill label={label} tone="steel" icon="robot-outline" uppercase style={{ marginBottom: 6 }} />;
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 10,
  },
  composer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(18,19,26,0.96)",
    paddingHorizontal: 20,
    paddingBottom: 12,
    paddingTop: 10,
  },
  retry: {
    alignSelf: "flex-start",
    marginTop: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: ZYNC.line,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  retryLabel: {
    ...TYPE.satoshiBold,
    fontSize: 12,
    color: ZYNC.ink,
  },
});
