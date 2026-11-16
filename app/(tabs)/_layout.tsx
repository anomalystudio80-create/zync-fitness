import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router, Tabs } from "expo-router";
import { useEffect } from "react";
import { type ColorValue, StyleSheet, View } from "react-native";

import { BioProfileGate } from "@/components/BioProfileGate";
import { TodayBoardProvider } from "@/hooks/TodayBoardProvider";
import { useSubscription } from "@/lib/subscription";
import { FONTS } from "@/lib/fonts";
import { ZYNC } from "@/lib/theme";
import { t, useI18n } from "@/i18n";

export default function TabLayout() {
  useI18n();
  const { takeIntroPaywall, isLoading } = useSubscription();

  useEffect(() => {
    if (isLoading) return;
    let active = true;
    void takeIntroPaywall().then((show) => {
      if (show && active) setTimeout(() => router.push("/paywall"), 600);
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
          tabBarActiveTintColor: ZYNC.orange,
          tabBarInactiveTintColor: ZYNC.ghost,
          tabBarHideOnKeyboard: true,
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
  return (
    <View style={[styles.iconWrap, focused && styles.iconWrapOn]}>
      <MaterialCommunityIcons name={name} color={color} size={22} />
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
  iconWrapOn: {
    backgroundColor: "rgba(255,92,0,0.16)",
    borderWidth: 1,
    borderColor: "rgba(255,92,0,0.35)",
    shadowColor: ZYNC.orange,
    shadowOpacity: 0.45,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
  },
});
