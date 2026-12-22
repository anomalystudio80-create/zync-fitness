import { router } from "expo-router";
import { useMemo } from "react";
import { KeyboardAvoidingView, Platform, Pressable, View } from "react-native";
import { Text } from "@/components/ui/ScaledText";

import { ChatPanel } from "@/components/chat/ChatPanel";
import { IconTile } from "@/components/ui/IconRow";
import { Pill } from "@/components/ui/Pill";
import { Screen } from "@/components/ui/Screen";
import { useTodayBoard } from "@/hooks/TodayBoardProvider";
import { useI18n } from "@/i18n";
import { TYPE } from "@/lib/fonts";
import { trackPaywallEvent } from "@/lib/paywallEvents";
import { coachQuotaBannerState, isCoachExhaustedNotice } from "@/lib/coachQuota";
import { FREE_COACH_MESSAGES, useSubscription } from "@/lib/subscription";
import { isConfirmGo } from "@/services/ai/todayPlan";
import { ZYNC } from "@/lib/theme";
import type { ChatController } from "@/types/chat";

export default function CoachScreen() {
  const { t } = useI18n();
  const { chat } = useTodayBoard();
  const { isPremium, freeCoachRemaining, consumeCoachMessage } = useSubscription();
  const exhaustedNotice = chat.messages.some((message) =>
    isCoachExhaustedNotice(message.text, t("chat.coachLimit")),
  );
  const quotaBanner = coachQuotaBannerState({
    isPremium,
    remaining: freeCoachRemaining,
    exhaustedNotice,
  });

  // Free users get a few Coach messages, then the paywall.
  const gated = useMemo<ChatController>(() => {
    if (isPremium) return chat;
    return {
      ...chat,
      send: (text: string) => {
        // Local short-circuits (vamos / let's go on a pending session) never
        // call the trainer — don't burn a free Coach message for that notice.
        if (isConfirmGo(text) && chat.sessionPending) {
          chat.send(text);
          return;
        }
        void consumeCoachMessage().then((allowed) => {
          if (allowed) {
            chat.send(text);
            return;
          }
          // Straight to a paywall framed around the limit (one tap fewer than an alert first).
          trackPaywallEvent("coach_limit_hit", { limit: FREE_COACH_MESSAGES });
          router.push({ pathname: "/paywall", params: { moment: "coach-limit" } });
        });
      },
    };
  }, [chat, consumeCoachMessage, isPremium]);

  const banner =
    quotaBanner.kind === "remaining" ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/paywall")}
            className="active:opacity-80"
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              marginHorizontal: 20,
              marginTop: 4,
              marginBottom: 2,
              paddingLeft: 8,
              paddingRight: 6,
              paddingVertical: 8,
              borderRadius: 18,
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.1)",
              backgroundColor: "rgba(28,30,38,0.92)",
            }}
          >
            <IconTile icon="lightning-bolt" size={28} />
            <Text style={[TYPE.satoshiBold, { flex: 1, fontSize: 13, color: ZYNC.ink }]}>
              {t("paywall.coachRemaining", { count: quotaBanner.count })}
            </Text>
            <Pill label={t("paywall.upgrade")} tone="solid" />
          </Pressable>
    ) : null;

  return (
    <Screen edges={{ bottom: false }} glow="data">
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ChatPanel chat={gated} banner={banner} />
      </KeyboardAvoidingView>
    </Screen>
  );
}
