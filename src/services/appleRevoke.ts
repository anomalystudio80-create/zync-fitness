import * as AppleAuthentication from "expo-apple-authentication";
import { Platform } from "react-native";

/**
 * Sign in with Apple token revocation on account deletion.
 *
 * FEATURE FLAG (client): EXPO_PUBLIC_APPLE_REVOKE=1 must be set for the build.
 * FEATURE FLAG (server): APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_SIGNIN_PRIVATE_KEY
 * secrets on the delete-account function. Turn the server on first.
 *
 * When on, an Apple user is asked to confirm with Apple once more right before
 * deletion; the fresh one-time authorizationCode lets the server revoke their
 * Apple token. Cancel or any failure returns null and deletion still proceeds.
 */
export async function appleRevocationCode(providers: unknown): Promise<string | null> {
  if (process.env.EXPO_PUBLIC_APPLE_REVOKE !== "1") return null;
  if (Platform.OS !== "ios") return null;
  if (!Array.isArray(providers) || !providers.includes("apple")) return null;
  try {
    if (!(await AppleAuthentication.isAvailableAsync())) return null;
    const credential = await AppleAuthentication.signInAsync({ requestedScopes: [] });
    return credential.authorizationCode ?? null;
  } catch {
    return null;
  }
}
