import { Stack } from "expo-router";
import "@/i18n";
import { StatusBar } from "expo-status-bar";

import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { RoutinesProvider } from "@/hooks/RoutinesProvider";
import { SplitThemeProvider } from "@/hooks/SplitThemeProvider";
import { UserProfileProvider } from "@/hooks/UserProfileProvider";
import { SubscriptionProvider } from "@/lib/subscription";
import { useZyncFonts } from "@/lib/fonts";
import { ZYNC } from "@/lib/theme";
import { SplashScreen } from "@/screens/SplashScreen";
import { t } from "@/i18n";

/** Prefer `/` (index → auth redirect) over any screenshot preview route. */
export const unstable_settings = {
  initialRouteName: "index",
  anchor: "index",
};

export default function RootLayout() {
  return (
    <AuthProvider>
      <SubscriptionProvider>
        <UserProfileProvider>
          <RoutinesProvider>
            <SplitThemeProvider>
              <StatusBar style="light" />
              <RootNavigator />
            </SplitThemeProvider>
          </RoutinesProvider>
        </UserProfileProvider>
      </SubscriptionProvider>
    </AuthProvider>
  );
}

function RootNavigator() {
  const { status, error, retryProfile, signOut } = useAuth();
  // Wait for the brand fonts so text is never measured with a fallback face.
  const fontsReady = useZyncFonts();

  if (status === "profileError") {
    return (
      <SplashScreen
        error={error ?? t("splash.loadError")}
        onRetry={() => void retryProfile()}
        onSignOut={() => void signOut()}
      />
    );
  }

  if (status === "loading" || !fontsReady) {
    return <SplashScreen />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: ZYNC.obsidian },
        animation: "fade",
      }}
    >
      {/* Launch URL `/` — redirects into the auth-gated flow. */}
      <Stack.Screen name="index" />
      <Stack.Protected guard={status === "signedOut"}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
      <Stack.Protected guard={status === "onboarding"}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
      <Stack.Protected guard={status === "ready"}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="routines/index" />
        <Stack.Screen name="routines/split-picker" />
        <Stack.Screen name="routines/[routineId]" />
        <Stack.Screen name="paywall" options={{ presentation: "modal", animation: "slide_from_bottom" }} />
        <Stack.Screen
          name="paywall-custom-routine"
          options={{ presentation: "modal", animation: "slide_from_bottom" }}
        />
        <Stack.Screen name="paywall-offer" options={{ presentation: "modal", animation: "slide_from_bottom" }} />
        <Stack.Screen
          name="plan-ready"
          options={{ presentation: "fullScreenModal", animation: "fade", gestureEnabled: false }}
        />
      </Stack.Protected>
      <Stack.Screen name="privacy" />
      <Stack.Screen name="terms" />
      {/* QA / screenshot surfaces — never declare these before auth screens. */}
      <Stack.Screen name="body-map-preview" />
      <Stack.Screen name="today-hero-preview" />
      <Stack.Screen name="routines-preview" />
      <Stack.Screen name="theme-rollout-preview" />
      <Stack.Screen name="nutrition-n4-preview" />
    </Stack>
  );
}
