import { Tabs } from "expo-router";

import { HapticTab } from "@/components/haptic-tab";
import { BRAND, resolveHue } from "@/components/split/color";
import { OrbIcon, SPLIT_ORB } from "@/components/split/orb-icon";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { Colors } from "@/constants/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useSettingsStore } from "@/store/settings-store";

export default function TabLayout() {
  const scheme = useColorScheme();
  const colorScheme: "light" | "dark" = scheme === "dark" ? "dark" : "light";
  const { settings } = useSettingsStore();
  // The bar carries Split Orb's page tint while that tab is in front
  const orbPage = resolveHue(BRAND, colorScheme === "dark").page;

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: Colors[colorScheme].tint,
        headerShown: false,
        // Icons only: seven labels do not fit. Titles still name each tab to VoiceOver
        tabBarShowLabel: false,
        tabBarIconStyle: { marginTop: 6 },
        tabBarButton: HapticTab,
        tabBarInactiveTintColor: Colors[colorScheme].tabIconDefault,
        tabBarStyle: {
          backgroundColor: Colors[colorScheme].background,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Dashboard",
          tabBarIcon: ({ color }) => (
            <IconSymbol size={28} name="chart.bar.fill" color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="accounts"
        options={{
          title: "Accounts",
          tabBarIcon: ({ color }) => (
            <IconSymbol size={28} name="creditcard.fill" color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="expenses"
        options={{
          title: "Expenses",
          tabBarIcon: ({ color }) => (
            <IconSymbol size={28} name="list.bullet" color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="exchanges"
        options={{
          title: "Exchange",
          href: settings.exchangeEnabled ? undefined : null,
          tabBarIcon: ({ color }) => (
            <IconSymbol
              size={28}
              name="arrow.left.arrow.right.circle.fill"
              color={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="groups"
        options={{
          title: SPLIT_ORB.name,
          href: settings.groupsEnabled ? undefined : null,
          tabBarStyle: { backgroundColor: orbPage, borderTopColor: orbPage },
          tabBarIcon: ({ color }) => (
            <OrbIcon size={28} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="reports"
        options={{
          title: "Reports",
          tabBarIcon: ({ color }) => (
            <IconSymbol size={28} name="doc.text.fill" color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: "Settings",
          tabBarIcon: ({ color }) => (
            <IconSymbol size={28} name="gearshape.fill" color={color} />
          ),
        }}
      />
    </Tabs>
  );
}
