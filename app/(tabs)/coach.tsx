import { router } from "expo-router";
import { useMemo } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, Text, View } from "react-native";

import { ChatPanel } from "@/components/chat/ChatPanel";
import { IconTile } from "@/components/ui/IconRow";
import { Pill } from "@/components/ui/Pill";
import { Screen } from "@/components/ui/Screen";
import { useTodayBoard } from "@/hooks/TodayBoardProvider";
import { useI18n } from "@/i18n";
import { TYPE } from "@/lib/fonts";
import { FREE_COACH_MESSAGES, useSubscription } from "@/lib/subscription";
import { ZYNC } from "@/lib/theme";
import type { ChatController } from "@/types/chat";

export default function CoachScreen() {
  const { t } = useI18n();
  const { chat } = useTodayBoard();
  const { isPremium, freeCoachRemaining, consumeCoachMessage } = useSubscription();

  // Free users get a few Coach messages, then the paywall.
  const gated = useMemo<ChatController>(() => {
    if (isPremium) return chat;
    return {
      ...chat,
      send: (text: string) => {
        void consumeCoachMessage().then((allowed) => {
          if (allowed) {
            chat.send(text);
            return;
          }
          Alert.alert(
            t("paywall.coachLimitTitle"),
            t("paywall.coachLimitBody", { count: FREE_COACH_MESSAGES }),
            [
              { text: t("paywall.close"), style: "cancel" },
              { text: t("paywall.upgrade"), onPress: () => router.push("/paywall") },
            ],
          );
        });
      },
    };
  }, [chat, consumeCoachMessage, isPremium, t]);

  return (
    <Screen edges={{ bottom: false }} glow>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {!isPremium ? (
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
              marginBottom: 4,
              paddingLeft: 8,
              paddingRight: 8,
              paddingVertical: 8,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: "rgba(255,92,0,0.35)",
              backgroundColor: "rgba(255,92,0,0.10)",
            }}
          >
            <IconTile icon="lightning-bolt" size={28} />
            <Text style={[TYPE.satoshiBold, { flex: 1, fontSize: 13, color: ZYNC.ink }]}>
              {t("paywall.coachRemaining", { count: freeCoachRemaining })}
            </Text>
            <Pill label={t("paywall.upgrade")} tone="solid" />
          </Pressable>
        ) : (
          <View />
        )}
        <ChatPanel chat={gated} />
      </KeyboardAvoidingView>
    </Screen>
  );
}
