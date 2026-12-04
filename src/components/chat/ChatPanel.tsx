import { useEffect, useRef, type ReactNode } from "react";
import { Keyboard, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/ScaledText";

import { MaterialCommunityIcons } from "@expo/vector-icons";

import { ChatBubble, ThinkingBubble } from "@/components/chat/ChatBubble";
import { CoachAvatar } from "@/components/chat/CoachAvatar";
import { COACH_TONE_LABEL_KEY } from "@/lib/coachStyle";
import { useCoachStyle } from "@/services/deviceStores";
import { EmptyState } from "@/components/ui/StateViews";
import { Composer, QuickReplies } from "@/components/chat/Composer";
import { Pill } from "@/components/ui/Pill";
import { TYPE } from "@/lib/fonts";
import { UI, ZYNC } from "@/lib/theme";
import type { ChatController } from "@/types/chat";
import { t } from "@/i18n";

/**
 * Full-screen daily check-in. The injected ChatController owns persistence,
 * streak writes, and the trainer engine (mock / OpenAI / Edge).
 */
export function ChatPanel({ chat, banner }: { chat: ChatController; banner?: ReactNode }) {
  const scroll = useRef<ScrollView>(null);
  const previousCount = useRef(0);
  const coachStyle = useCoachStyle();

  // Opening the keyboard shrinks the thread; keep the newest message in view above the composer.
  useEffect(() => {
    const event = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const subscription = Keyboard.addListener(event, () => {
      setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), Platform.OS === "ios" ? 250 : 0);
    });
    return () => subscription.remove();
  }, []);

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
      {/* Header like Today: quiet line over a Clash title, with the coach mark. */}
      <View style={styles.header}>
        <CoachAvatar size={44} online={!chat.isThinking} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.kicker} numberOfLines={1}>
            {chat.isThinking ? t("coachUi.typing") : t("coachUi.kickerTone", { tone: t(COACH_TONE_LABEL_KEY[coachStyle.tone]).toLowerCase() })}
          </Text>
          <Text accessibilityRole="header" style={styles.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            {t("chat.dailyCheckIn")}
          </Text>
        </View>
        <EngineBadge engine={chat.engine} />
      </View>
      {banner}

      <ScrollView
        ref={scroll}
        className="flex-1"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        onContentSizeChange={() => {
          if (Keyboard.isVisible()) scroll.current?.scrollToEnd({ animated: false });
        }}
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
        {chat.messages.length === 0 && !chat.isThinking ? (
          <EmptyState
            icon="message-text-outline"
            title={t("coachUi.emptyTitle")}
            body={t("coachUi.emptyBody")}
            style={{ marginTop: 12 }}
          />
        ) : null}
        {chat.isThinking ? <ThinkingBubble /> : null}
        {chat.messages.some((message) => message.kind === "error") && chat.retryLast ? (
          <Pressable
            accessibilityRole="button"
            onPress={chat.retryLast}
            style={({ pressed }) => [styles.retry, pressed && { opacity: 0.7 }]}
          >
            <MaterialCommunityIcons name="refresh" size={15} color={ZYNC.ink} />
            <Text style={styles.retryLabel}>{t("chat.retry")}</Text>
          </Pressable>
        ) : null}
      </ScrollView>

      <View style={styles.composer}>
        <QuickReplies
          replies={
            chat.sessionPending && !chat.checkedInToday
              ? [t("chat.qr.go"), t("chat.qr.swap"), t("chat.qr.rest")]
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
  // Production users on the live coach don't need an engine tag; demo mode keeps one.
  if (engine === "edge" && !__DEV__) return null;
  const label = engine === "edge" ? t("chat.engineEdge") : t("chat.engineMock");
  return <Pill label={label} tone="ghost" icon="robot-outline" uppercase />;
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 12,
  },
  kicker: { ...TYPE.satoshi, fontSize: 14, letterSpacing: 0.15, color: ZYNC.ghost },
  title: { ...TYPE.clash, marginTop: 2, fontSize: 28, lineHeight: 32, letterSpacing: -0.8, color: ZYNC.ink },
  composer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(14,15,21,0.97)",
    paddingHorizontal: 16,
    paddingBottom: 12,
    paddingTop: 10,
  },
  retry: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    marginTop: 4,
    marginLeft: 38,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: UI.glassBorder,
    backgroundColor: UI.glassFill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  retryLabel: { ...TYPE.satoshiBold, fontSize: 13, color: ZYNC.ink },
});
