import { MaterialCommunityIcons } from "@expo/vector-icons";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { Screen } from "@/components/ui/Screen";
import { Heading } from "@/components/ui/Typography";
import { ZYNC } from "@/lib/theme";

/** Shown while the persisted session is being restored. */
export function SplashScreen() {
  return (
    <Screen>
      <View className="flex-1 items-center justify-center gap-5">
        <View style={styles.mark}>
          <MaterialCommunityIcons
            name="lightning-bolt"
            size={30}
            color={ZYNC.orange}
          />
        </View>
        <Heading style={styles.wordmark}>Zync</Heading>
        <ActivityIndicator size="small" color={ZYNC.ghost} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  mark: {
    height: 64,
    width: 64,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: ZYNC.line,
    backgroundColor: ZYNC.surface,
  },
  wordmark: {
    fontSize: 18,
    letterSpacing: 1.2,
    textTransform: "uppercase",
  },
});
