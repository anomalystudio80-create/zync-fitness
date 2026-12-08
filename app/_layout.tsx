import { Stack } from "expo-router";
import "@/i18n";
import { StatusBar } from "expo-status-bar";

import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { UserProfileProvider } from "@/hooks/UserProfileProvider";
import { SubscriptionProvider } from "@/lib/subscription";
import { useZyncFonts } from "@/lib/fonts";
import { ZYNC } from "@/lib/theme";
import { SplashScreen } from "@/screens/SplashScreen";

export default function RootLayout() {
  return (
    <AuthProvider>
      <SubscriptionProvider>
        <UserProfileProvider>
          <StatusBar style="light" />
          <RootNavigator />
        </UserProfileProvider>
      </SubscriptionProvider>
    </AuthProvider>
  );
}

function RootNavigator() {
  const { status } = useAuth();
  // Wait for the brand fonts so text is never measured with a fallback face.
  const fontsReady = useZyncFonts();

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
      {/* Unauthenticated body-map screenshot / QA surface (Spanish sample data). */}
      <Stack.Screen name="body-map-preview" />
      <Stack.Screen name="today-hero-preview" />
      <Stack.Protected guard={status === "signedOut"}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
      <Stack.Protected guard={status === "onboarding"}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
      <Stack.Protected guard={status === "ready"}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="paywall" options={{ presentation: "modal", animation: "slide_from_bottom" }} />
        <Stack.Screen name="paywall-offer" options={{ presentation: "modal", animation: "slide_from_bottom" }} />
        <Stack.Screen
          name="plan-ready"
          options={{ presentation: "fullScreenModal", animation: "fade", gestureEnabled: false }}
        />
      </Stack.Protected>
      <Stack.Screen name="privacy" />
      <Stack.Screen name="terms" />
    </Stack>
  );
}
