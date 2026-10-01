import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Tabs } from "expo-router";

import { BioProfileGate } from "@/components/BioProfileGate";
import { TodayBoardProvider } from "@/hooks/TodayBoardProvider";
import { FONTS } from "@/lib/fonts";
import { ZYNC } from "@/lib/theme";

export default function TabLayout() {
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
            backgroundColor: ZYNC.obsidian,
            borderTopColor: ZYNC.surface,
            borderTopWidth: 1,
          },
          tabBarLabelStyle: {
            fontFamily: FONTS.satoshiMedium,
            fontSize: 11,
            fontWeight: "500",
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: "Today",
            tabBarActiveTintColor: ZYNC.orange,
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons
                name="white-balance-sunny"
                color={color}
                size={size}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="coach"
          options={{
            title: "Coach",
            tabBarActiveTintColor: ZYNC.steel,
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons
                name="message-text-outline"
                color={color}
                size={size}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="progress"
          options={{
            title: "Progress",
            tabBarActiveTintColor: ZYNC.steel,
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons
                name="chart-timeline-variant"
                color={color}
                size={size}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="fuel"
          options={{
            title: "Fuel",
            tabBarActiveTintColor: ZYNC.steel,
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons
                name="food-apple-outline"
                color={color}
                size={size}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: "Profile",
            tabBarActiveTintColor: ZYNC.orange,
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons
                name="account-outline"
                color={color}
                size={size}
              />
            ),
          }}
        />
      </Tabs>
    </TodayBoardProvider>
  );
}
