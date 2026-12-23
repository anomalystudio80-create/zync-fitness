import { Redirect } from "expo-router";

import { useAuth } from "@/hooks/useAuth";

/**
 * Root `/` entry. Expo Router opens this for the default launch URL.
 * Auth-gated destinations live behind Stack.Protected; preview routes must
 * never be the first available fallback when this redirects.
 */
export default function Index() {
  const { status } = useAuth();

  if (status === "signedOut") {
    return <Redirect href="/sign-in" />;
  }
  if (status === "onboarding") {
    return <Redirect href="/onboarding" />;
  }
  if (status === "ready") {
    return <Redirect href="/(tabs)" />;
  }
  return null;
}
