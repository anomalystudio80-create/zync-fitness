import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { UserProfileProvider } from "@/hooks/UserProfileProvider";
import { useZyncFonts } from "@/lib/fonts";
import { ZYNC } from "@/lib/theme";
import { SplashScreen } from "@/screens/SplashScreen";

export default function RootLayout() {
  return (
    <AuthProvider>
      <UserProfileProvider>
        <StatusBar style="light" />
        <RootNavigator />
      </UserProfileProvider>
    </AuthProvider>
  );
}

function RootNavigator() {
  const { status } = useAuth();
  useZyncFonts();

  if (status === "loading") {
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
      <Stack.Protected guard={status === "signedOut"}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
      <Stack.Protected guard={status === "onboarding"}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
      <Stack.Protected guard={status === "ready"}>
        <Stack.Screen name="(tabs)" />
      </Stack.Protected>
      <Stack.Screen name="privacy" />
      <Stack.Screen name="terms" />
    </Stack>
  );
}
