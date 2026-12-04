import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text, TextInput } from "@/components/ui/ScaledText";

import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { InlineError } from "@/components/ui/StateViews";
import { PRIMARY_GRADIENT } from "@/components/ui/GradientButton";
import { Screen } from "@/components/ui/Screen";
import { Body, Heading, Label } from "@/components/ui/Typography";
import { useAuth } from "@/hooks/useAuth";
import { TYPE } from "@/lib/fonts";
import { UI, ZYNC } from "@/lib/theme";
import { t, useI18n } from "@/i18n";

type Mode = "signIn" | "signUp";

export function AuthScreen() {
  useI18n();
  const { signIn, signUp, signInWithApple, signInAsDemo, error, isMock, status } =
    useAuth();
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [appleError, setAppleError] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== "ios" || isMock) return;
    let alive = true;
    AppleAuthentication.isAvailableAsync()
      .then((ok) => alive && setAppleAvailable(ok))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isMock]);

  const signInApple = async () => {
    setAppleError(null);
    try {
      const rawNonce = Crypto.randomUUID() + Crypto.randomUUID();
      const hashedNonce = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        rawNonce,
      );
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
        nonce: hashedNonce,
      });
      if (!credential.identityToken) {
        setAppleError(t("auth.apple.noToken"));
        return;
      }
      const fullName = [
        credential.fullName?.givenName,
        credential.fullName?.familyName,
      ]
        .filter(Boolean)
        .join(" ");
      await signInWithApple(credential.identityToken, rawNonce, fullName || null);
    } catch (appleErr) {
      const code = (appleErr as { code?: string } | null)?.code;
      if (code === "ERR_REQUEST_CANCELED") return; // user backed out
      // Backend errors already surface through `error` from useAuth.
      if (code) setAppleError(t("auth.apple.failed"));
    }
  };
  const [mode, setMode] = useState<Mode>("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const busy = status === "loading";
  const canSubmit = email.trim().length > 3 && password.length >= 6;

  const submit = () => {
    const action = mode === "signIn" ? signIn : signUp;
    void action(email.trim(), password).catch(() => {});
  };

  return (
    <Screen glow="subtle">
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}
          keyboardShouldPersistTaps="handled"
          className="px-6"
        >
          <Text style={styles.welcome}>{t("auth.welcome")}</Text>
          <View className="items-center">
            <View style={styles.markGlow}>
              <LinearGradient
                colors={PRIMARY_GRADIENT}
                start={{ x: 0.1, y: 0 }}
                end={{ x: 0.9, y: 1 }}
                style={styles.mark}
              >
                <MaterialCommunityIcons name="lightning-bolt" size={38} color={ZYNC.ink} />
              </LinearGradient>
            </View>
            <Heading style={styles.wordmark}>Zync</Heading>
            <Body style={styles.tagline}>{t("auth.tagline")}</Body>
          </View>

          {appleAvailable ? (
            <>
              <AppleAuthentication.AppleAuthenticationButton
                buttonType={
                  mode === "signIn"
                    ? AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN
                    : AppleAuthentication.AppleAuthenticationButtonType.SIGN_UP
                }
                buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
                cornerRadius={26}
                style={styles.apple}
                onPress={() => void signInApple()}
              />
              <View className="mt-6 flex-row items-center gap-4">
                <View style={styles.rule} />
                <Label style={{ fontSize: 11 }}>{t("auth.or")}</Label>
                <View style={styles.rule} />
              </View>
            </>
          ) : null}

          <Segmented
            accessibilityLabel={t("auth.welcome")}
            style={{ marginTop: appleAvailable ? 22 : 32 }}
            options={[
              { value: "signIn", label: t("auth.signInTab") },
              { value: "signUp", label: t("auth.signUpTab") },
            ]}
            value={mode}
            onChange={setMode}
          />

          <View style={styles.card}>
            <Field
              label={t("auth.email")}
              value={email}
              onChangeText={setEmail}
              placeholder={t("auth.emailPlaceholder")}
              keyboardType="email-address"
              autoComplete="email"
            />
            <Field
              label={t("auth.password")}
              value={password}
              onChangeText={setPassword}
              placeholder={t("auth.passwordPlaceholder")}
              secureTextEntry
              autoComplete={mode === "signIn" ? "current-password" : "new-password"}
            />
          </View>

          {error || appleError ? (
            <InlineError message={(error ?? appleError) as string} style={{ marginTop: 14 }} />
          ) : null}

          <Button
            label={mode === "signIn" ? t("auth.signIn") : t("auth.createAccount")}
            onPress={submit}
            disabled={!canSubmit}
            loading={busy}
            className="mt-6"
          />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              mode === "signIn" ? t("auth.createAnAccount") : t("auth.signIn")
            }
            onPress={() => setMode(mode === "signIn" ? "signUp" : "signIn")}
            className="mt-4 items-center py-2 active:opacity-70"
          >
            <Body style={styles.switch}>
              {mode === "signIn"
                ? t("auth.newHere")
                : t("auth.haveAccount")}
            </Body>
          </Pressable>

          <Text style={styles.legal}>
            {mode === "signUp"
              ? t("auth.agreePrefix")
              : t("auth.readPrefix")}
            <Text
              accessibilityRole="link"
              accessibilityLabel={t("legal.terms")}
              onPress={() => router.push("/terms")}
              style={styles.legalLink}
            >
              {t("legal.terms")}
            </Text>
            {mode === "signUp" ? t("auth.andThe") : t("auth.and")}
            <Text
              accessibilityRole="link"
              accessibilityLabel={t("legal.privacyPolicy")}
              onPress={() => router.push("/privacy")}
              style={styles.legalLink}
            >
              {t("auth.privacyPolicyCaps")}
            </Text>
            .
          </Text>

          {isMock ? (
            <>
              <View className="my-6 flex-row items-center gap-4">
                <View style={styles.rule} />
                <Label style={{ fontSize: 11 }}>{t("auth.or")}</Label>
                <View style={styles.rule} />
              </View>

              <Button
                label={t("auth.demo")}
                variant="secondary"
                onPress={() => void signInAsDemo().catch(() => {})}
              />

              <Body style={styles.mockNote}>
                {t("auth.mockNote")}
              </Body>
            </>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

type FieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  secureTextEntry?: boolean;
  keyboardType?: "default" | "email-address";
  autoComplete?: "email" | "current-password" | "new-password";
};

function Field({ label, ...input }: FieldProps) {
  const [focused, setFocused] = useState(false);

  return (
    <View
      style={[
        styles.field,
        { borderColor: focused ? UI.orangeLine : "transparent", backgroundColor: focused ? UI.orangeTint : "transparent" },
      ]}
    >
      <Label style={{ fontSize: 12, letterSpacing: 0.4, color: UI.muted }}>{label}</Label>
      <TextInput
        {...input}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoCapitalize="none"
        placeholderTextColor={ZYNC.ghost}
        selectionColor={ZYNC.orange}
        accessibilityLabel={label}
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  apple: {
    marginTop: 40,
    height: 54,
    width: "100%",
  },
  markGlow: {
    borderRadius: 26,
    shadowColor: ZYNC.orange,
    shadowOpacity: 0.6,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  mark: {
    height: 80,
    width: 80,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 26,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
  },
  welcome: { ...TYPE.satoshi, alignSelf: "center", marginBottom: 18, fontSize: 14, color: ZYNC.ghost },
  wordmark: {
    marginTop: 22,
    fontSize: 44,
    lineHeight: 48,
    letterSpacing: -1.2,
  },
  tagline: {
    marginTop: 10,
    maxWidth: 300,
    textAlign: "center",
    fontSize: 15,
    lineHeight: 22,
    color: ZYNC.ghost,
  },
  switch: {
    fontSize: 14,
    color: ZYNC.ghost,
  },
  legal: {
    ...TYPE.satoshi,
    marginTop: 8,
    textAlign: "center",
    fontSize: 13,
    lineHeight: 18,
    color: ZYNC.ghost,
  },
  legalLink: {
    ...TYPE.satoshiBold,
    color: UI.peach,
    textDecorationLine: "underline",
  },
  rule: {
    height: StyleSheet.hairlineWidth,
    flex: 1,
    backgroundColor: UI.glassBorder,
  },
  card: {
    marginTop: 16,
    gap: 4,
    borderRadius: UI.radius.card,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    backgroundColor: ZYNC.surface,
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  mockNote: {
    marginTop: 20,
    textAlign: "center",
    fontSize: 11,
    lineHeight: 16,
    color: ZYNC.ghost,
  },
  field: {
    borderRadius: UI.radius.row,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  input: {
    ...TYPE.satoshi,
    marginTop: 4,
    padding: 0,
    fontSize: 16,
    color: ZYNC.ink,
    outlineStyle: "none",
  } as never,
});
