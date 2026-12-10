import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router, Tabs } from "expo-router";
import { useEffect } from "react";
import { type ColorValue, Platform, StyleSheet, View } from "react-native";

import { BioProfileGate } from "@/components/BioProfileGate";
import { TodayBoardProvider } from "@/hooks/TodayBoardProvider";
import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import { useSubscription } from "@/lib/subscription";
import { FONTS } from "@/lib/fonts";
import { UI, ZYNC } from "@/lib/theme";
import { t, useI18n } from "@/i18n";

export default function TabLayout() {
  useI18n();
  const theme = useSplitTheme();
  const { takeIntroPaywall, isLoading } = useSubscription();

  useEffect(() => {
    if (isLoading) return;
    let active = true;
    void takeIntroPaywall().then((show) => {
      // "Construyendo tu plan…" first; it hands off to the plan-framed paywall.
      if (show && active) setTimeout(() => router.push("/plan-ready"), 400);
    });
    return () => {
      active = false;
    };
  }, [isLoading, takeIntroPaywall]);

  return (
    <TodayBoardProvider>
      <BioProfileGate />
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: theme.hi,
          tabBarInactiveTintColor: UI.muted,
          // iOS: the keyboard already covers the tab bar. Hiding it too resizes every
          // screen mid-animation and makes KeyboardAvoidingView jump (Coach, Profile).
          tabBarHideOnKeyboard: Platform.OS !== "ios",
          // Like UIKit tab bars, labels stay fixed size (the bar is a fixed 88 pt).
          tabBarAllowFontScaling: false,
          tabBarStyle: {
            backgroundColor: "rgba(14,15,21,0.97)",
            borderTopColor: "rgba(255,255,255,0.08)",
            borderTopWidth: StyleSheet.hairlineWidth,
            paddingTop: 6,
            height: 88,
            shadowColor: "#000",
            shadowOpacity: 0.5,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: -4 },
          },
          tabBarLabelStyle: {
            fontFamily: FONTS.satoshiBold,
            fontSize: 10,
            letterSpacing: 0.3,
            marginTop: 2,
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: t("tabs.today"),
            tabBarIcon: ({ color, focused }) => (
              <TabIcon name="white-balance-sunny" color={color} focused={focused} />
            ),
          }}
        />
        <Tabs.Screen
          name="coach"
          options={{
            title: t("tabs.coach"),
            tabBarIcon: ({ color, focused }) => (
              <TabIcon name="message-text-outline" color={color} focused={focused} />
            ),
          }}
        />
        <Tabs.Screen
          name="progress"
          options={{
            title: t("tabs.progress"),
            tabBarIcon: ({ color, focused }) => (
              <TabIcon name="chart-timeline-variant" color={color} focused={focused} />
            ),
          }}
        />
        <Tabs.Screen
          name="fuel"
          options={{
            title: t("tabs.fuel"),
            tabBarIcon: ({ color, focused }) => (
              <TabIcon name="food-apple-outline" color={color} focused={focused} />
            ),
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: t("tabs.profile"),
            tabBarIcon: ({ color, focused }) => (
              <TabIcon name="account-outline" color={color} focused={focused} />
            ),
          }}
        />
      </Tabs>
    </TodayBoardProvider>
  );
}

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

function TabIcon({ name, color, focused }: { name: IconName; color: ColorValue; focused: boolean }) {
  const theme = useSplitTheme();
  return (
    <View style={[styles.iconWrap, focused && { shadowColor: theme.hi, shadowOpacity: 0.55, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } }]}>
      <MaterialCommunityIcons name={name} color={color} size={22} />
      {focused ? <View style={[styles.pip, { backgroundColor: theme.hi, shadowColor: theme.hi }]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  iconWrap: {
    width: 48,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
  },
  pip: {
    position: "absolute",
    top: -2,
    width: 22,
    height: 3,
    borderRadius: 2,
    shadowOpacity: 0.7,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
  },
});
