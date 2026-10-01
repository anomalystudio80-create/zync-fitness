import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { Button } from "@/components/ui/Button";
import { Screen } from "@/components/ui/Screen";
import { Body, Heading, Label } from "@/components/ui/Typography";
import { useAuth } from "@/hooks/useAuth";
import { TYPE } from "@/lib/fonts";
import { ZYNC } from "@/lib/theme";

type Mode = "signIn" | "signUp";

export function AuthScreen() {
  const { signIn, signUp, signInAsDemo, error, isMock, status } = useAuth();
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
    <Screen>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}
          keyboardShouldPersistTaps="handled"
          className="px-6"
        >
          <View className="items-center">
            <View style={styles.mark}>
              <MaterialCommunityIcons
                name="lightning-bolt"
                size={30}
                color={ZYNC.orange}
              />
            </View>
            <Heading style={styles.wordmark}>Zync</Heading>
            <Body style={styles.tagline}>
              A trainer that reads your fatigue and{"\n"}negotiates the day with
              you.
            </Body>
          </View>

          <View className="mt-10 gap-3">
            <Field
              label="Email"
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              keyboardType="email-address"
              autoComplete="email"
            />
            <Field
              label="Password"
              value={password}
              onChangeText={setPassword}
              placeholder="At least 6 characters"
              secureTextEntry
              autoComplete={mode === "signIn" ? "current-password" : "new-password"}
            />
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Button
            label={mode === "signIn" ? "Sign in" : "Create account"}
            onPress={submit}
            disabled={!canSubmit}
            loading={busy}
            className="mt-6"
          />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              mode === "signIn" ? "Create an account" : "Sign in"
            }
            onPress={() => setMode(mode === "signIn" ? "signUp" : "signIn")}
            className="mt-4 items-center py-2 active:opacity-70"
          >
            <Body style={styles.switch}>
              {mode === "signIn"
                ? "New here? Create an account"
                : "Already have an account? Sign in"}
            </Body>
          </Pressable>

          <Text style={styles.legal}>
            {mode === "signUp"
              ? "Creating an account means you agree to the "
              : "Read the "}
            <Text
              accessibilityRole="link"
              accessibilityLabel="Terms"
              onPress={() => router.push("/terms")}
              style={styles.legalLink}
            >
              Terms
            </Text>
            {mode === "signUp" ? " and the " : " and "}
            <Text
              accessibilityRole="link"
              accessibilityLabel="Privacy policy"
              onPress={() => router.push("/privacy")}
              style={styles.legalLink}
            >
              Privacy Policy
            </Text>
            .
          </Text>

          <View className="my-6 flex-row items-center gap-4">
            <View style={styles.rule} />
            <Label style={{ fontSize: 11 }}>or</Label>
            <View style={styles.rule} />
          </View>

          <Button
            label="Explore the demo"
            variant="secondary"
            onPress={() => void signInAsDemo().catch(() => {})}
          />

          {isMock ? (
            <Body style={styles.mockNote}>
              Running on offline mock data. Any email and password works. Add
              Supabase keys to .env to connect a real project.
            </Body>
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
        { borderColor: focused ? "rgba(255,92,0,0.55)" : ZYNC.line },
      ]}
    >
      <Label style={{ fontSize: 11, letterSpacing: 1.4 }}>{label}</Label>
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
    marginTop: 20,
    fontSize: 32,
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  tagline: {
    marginTop: 8,
    textAlign: "center",
    fontSize: 14,
    lineHeight: 20,
    color: ZYNC.ghost,
  },
  error: {
    ...TYPE.satoshi,
    marginTop: 16,
    borderRadius: 12,
    backgroundColor: "rgba(255,69,58,0.12)",
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 14,
    color: ZYNC.ember,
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
    color: ZYNC.ink,
    textDecorationLine: "underline",
  },
  rule: {
    height: 1,
    flex: 1,
    backgroundColor: ZYNC.line,
  },
  mockNote: {
    marginTop: 20,
    textAlign: "center",
    fontSize: 11,
    lineHeight: 16,
    color: ZYNC.ghost,
  },
  field: {
    borderRadius: 16,
    borderWidth: 1,
    backgroundColor: ZYNC.surface,
    paddingHorizontal: 20,
    paddingVertical: 12,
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
