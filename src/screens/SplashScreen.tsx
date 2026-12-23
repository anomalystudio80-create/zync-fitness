import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { GradientButton, PRIMARY_GRADIENT } from "@/components/ui/GradientButton";
import { Screen } from "@/components/ui/Screen";
import { Text } from "@/components/ui/ScaledText";
import { Body, Heading } from "@/components/ui/Typography";
import { TYPE } from "@/lib/fonts";
import { UI, ZYNC } from "@/lib/theme";
import { t } from "@/i18n";

/** Shown while the persisted session is being restored, or after a profile load failure. */
export function SplashScreen({
  error = null,
  onRetry,
  onSignOut,
}: {
  error?: string | null;
  onRetry?: () => void;
  onSignOut?: () => void;
}) {
  return (
    <Screen glow="subtle">
      <View style={styles.wrap} accessible accessibilityLabel="Zync">
        <View style={styles.markGlow}>
          <LinearGradient
            colors={PRIMARY_GRADIENT}
            start={{ x: 0.1, y: 0 }}
            end={{ x: 0.9, y: 1 }}
            style={styles.mark}
          >
            <MaterialCommunityIcons name="lightning-bolt" size={40} color={ZYNC.ink} />
          </LinearGradient>
        </View>
        <Heading style={styles.wordmark}>Zync</Heading>
        <Body style={styles.tagline}>{t("splash.tagline")}</Body>
        {error ? (
          <View style={styles.error} accessibilityRole="alert">
            <Text style={styles.errorTitle}>{t("splash.loadError")}</Text>
            <Text style={styles.errorBody}>{error || t("splash.loadErrorBody")}</Text>
            {onRetry ? (
              <GradientButton
                label={t("states.retry")}
                onPress={onRetry}
                style={styles.retry}
              />
            ) : null}
            {onSignOut ? (
              <Pressable
                accessibilityRole="button"
                onPress={onSignOut}
                style={({ pressed }) => [styles.signOut, pressed && { opacity: 0.7 }]}
              >
                <Text style={styles.signOutLabel}>{t("profile.signOut")}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <View style={styles.load} accessibilityRole="progressbar" accessibilityLabel={t("states.loading")}>
            <ActivityIndicator size="small" color={ZYNC.orange} />
            <Text style={styles.loadLabel}>{t("states.loading")}</Text>
          </View>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32 },
  markGlow: {
    borderRadius: 32,
    shadowColor: ZYNC.orange,
    shadowOpacity: 0.55,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 10 },
    elevation: 14,
  },
  mark: {
    height: 88,
    width: 88,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 32,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.28)",
  },
  wordmark: { marginTop: 22, fontSize: 44, lineHeight: 48, letterSpacing: -1.2 },
  tagline: { marginTop: 8, textAlign: "center", fontSize: 15, lineHeight: 21, color: ZYNC.ghost },
  load: { marginTop: 28, flexDirection: "row", alignItems: "center", gap: 10 },
  loadLabel: { ...TYPE.satoshi, fontSize: 14, color: UI.muted },
  error: { marginTop: 28, alignItems: "center", alignSelf: "stretch", gap: 10 },
  errorTitle: { ...TYPE.clash, fontSize: 18, color: ZYNC.ink, textAlign: "center" },
  errorBody: { ...TYPE.satoshi, fontSize: 14, lineHeight: 20, color: ZYNC.ghost, textAlign: "center" },
  retry: { marginTop: 8, alignSelf: "stretch" },
  signOut: { paddingVertical: 10 },
  signOutLabel: { ...TYPE.satoshi, fontSize: 14, color: ZYNC.ghost },
});
