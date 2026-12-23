import { LinearGradient } from "expo-linear-gradient";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { CoachAvatar } from "@/components/chat/CoachAvatar";
import { ProposalCard } from "@/components/chat/ProposalCard";
import { Text } from "@/components/ui/ScaledText";
import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import { TYPE } from "@/lib/fonts";
import { MERGED } from "@/lib/mergedChrome";
import { splitAccentGradient } from "@/lib/splitTheme";
import { UI, ZYNC } from "@/lib/theme";
import type { ChatMessage } from "@/types/chat";
import { t } from "@/i18n";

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
  const theme = useSplitTheme();
  const isUser = message.role === "user";

  if (isUser) {
    return (
      <View className="mb-3 flex-row justify-end pl-12">
        <LinearGradient
          colors={[...splitAccentGradient(theme)]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.userBubble, { shadowColor: theme.a }]}
        >
          <Text style={styles.userText}>{message.text}</Text>
        </LinearGradient>
      </View>
    );
  }

  const isError = message.kind === "error";
  const isStatus = message.kind === "queued";

  return (
    <View className="mb-3 flex-row gap-2.5 pr-6">
      <View style={{ marginTop: 2 }}>
        <CoachAvatar size={28} />
      </View>
      <View className="flex-1">
        <View style={[styles.coachBubble, isError && styles.errorBubble, isStatus && styles.statusBubble]}>
          <Text style={[styles.coachText, isError && styles.errorText]}>{message.text}</Text>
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

/** Typing state: three bouncing dots + "Coach is typing…" (static dots with Reduce Motion). */
export function ThinkingBubble() {
  const reduceMotion = useReducedMotion();
  const theme = useSplitTheme();
  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeInDown.duration(220)}
      accessibilityRole="text"
      accessibilityLabel={t("coachUi.typing")}
      accessibilityLiveRegion="polite"
      className="mb-3 flex-row items-center gap-2.5"
    >
      <CoachAvatar size={28} />
      <View style={[styles.coachBubble, styles.thinking]}>
        {[0, 1, 2].map((index) => (
          <Dot key={index} index={index} still={reduceMotion} color={theme.a} />
        ))}
      </View>
      <Text style={styles.typingLabel}>{t("coachUi.typing")}</Text>
    </Animated.View>
  );
}

function Dot({ index, still, color }: { index: number; still: boolean; color: string }) {
  const lift = useSharedValue(0);
  useEffect(() => {
    if (still) return;
    lift.value = withDelay(
      index * 140,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 280, easing: Easing.out(Easing.quad) }),
          withTiming(0, { duration: 280, easing: Easing.in(Easing.quad) }),
          withTiming(0, { duration: 260 }),
        ),
        -1,
      ),
    );
    return () => cancelAnimation(lift);
  }, [index, lift, still]);
  const style = useAnimatedStyle(() => ({
    opacity: 0.45 + lift.value * 0.55,
    transform: [{ translateY: -3 * lift.value }],
  }));
  return (
    <Animated.View
      style={[
        { height: 7, width: 7, borderRadius: 3.5, backgroundColor: color },
        still && { opacity: 0.45 + index * 0.25 },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  userBubble: {
    borderRadius: 22,
    borderBottomRightRadius: 8,
    paddingHorizontal: 15,
    paddingVertical: 11,
    shadowOpacity: 0.28,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
  },
  userText: { ...TYPE.satoshi, fontSize: 15, lineHeight: 21, color: ZYNC.ink },
  coachBubble: {
    alignSelf: "flex-start",
    borderRadius: 22,
    borderTopLeftRadius: 8,
    borderWidth: 1,
    borderColor: MERGED.border,
    backgroundColor: MERGED.panel,
    paddingHorizontal: 15,
    paddingVertical: 11,
  },
  coachText: { ...TYPE.satoshi, fontSize: 15, lineHeight: 21, color: UI.softInk },
  statusBubble: { backgroundColor: UI.sunken, borderStyle: "dashed", borderColor: UI.glassBorder },
  errorBubble: { borderColor: "rgba(255,69,58,0.45)", backgroundColor: "rgba(255,69,58,0.10)" },
  errorText: { color: ZYNC.ember },
  thinking: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 16, paddingVertical: 15 },
  typingLabel: { ...TYPE.satoshi, fontSize: 12, color: UI.muted },
});
