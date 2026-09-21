import { KeyboardAvoidingView, Platform } from "react-native";

import { ChatPanel } from "@/components/chat/ChatPanel";
import { Screen } from "@/components/ui/Screen";
import { useTodayBoard } from "@/hooks/TodayBoardProvider";

export default function CoachScreen() {
  const { chat } = useTodayBoard();

  return (
    <Screen edges={{ bottom: false }}>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ChatPanel chat={chat} />
      </KeyboardAvoidingView>
    </Screen>
  );
}
