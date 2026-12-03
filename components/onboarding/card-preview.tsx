import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";

import { useSettingsStore } from "@/store/settings-store";
import { getCurrencySymbol } from "@/utils/currencies";

/**
 * A picture of the account cards the app is built around, with made-up figures
 * that are labelled as an example. Decorative, so text scaling and screen
 * readers skip it.
 */
export function CardPreview() {
  const currency = useSettingsStore((state) => state.settings.currency);
  const symbol = getCurrencySymbol(currency);

  return (
    <View
      style={styles.stage}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View entering={FadeInDown.delay(60).duration(420)} style={styles.backSlot}>
        <LinearGradient colors={["#93C5FD", "#60A5FA"]} style={[styles.card, styles.back]} />
      </Animated.View>
      <Animated.View entering={FadeInDown.delay(140).duration(420)} style={styles.middleSlot}>
        <LinearGradient colors={["#667EEA", "#764BA2"]} style={[styles.card, styles.middle]} />
      </Animated.View>
      <Animated.View entering={FadeInDown.delay(220).duration(420)} style={styles.frontSlot}>
        <LinearGradient
          colors={["#2563EB", "#1E40AF"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.card, styles.front]}
        >
          <View style={styles.row}>
            <Text allowFontScaling={false} style={styles.name}>
              Savings account
            </Text>
            <View style={styles.badge}>
              <Text allowFontScaling={false} style={styles.badgeText}>
                Example
              </Text>
            </View>
          </View>
          <View>
            <Text allowFontScaling={false} style={styles.label}>
              Available balance
            </Text>
            <Text allowFontScaling={false} style={styles.balance}>
              {symbol}24,500.00
            </Text>
          </View>
          <View style={styles.stats}>
            <Stat icon="arrow-down" label="Income" value={`${symbol}40,000`} />
            <Stat icon="arrow-up" label="Spent" value={`${symbol}15,500`} />
          </View>
        </LinearGradient>
      </Animated.View>
    </View>
  );
}

function Stat({
  icon,
  label,
  value,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  value: string;
}) {
  return (
    <View style={styles.stat}>
      <View style={styles.statHeading}>
        <Ionicons name={icon} size={12} color={ON_CARD} />
        <Text allowFontScaling={false} style={styles.label}>
          {label}
        </Text>
      </View>
      <Text allowFontScaling={false} style={styles.statValue}>
        {value}
      </Text>
    </View>
  );
}

const ON_CARD = "#FFFFFF";

const styles = StyleSheet.create({
  stage: { width: "100%", maxWidth: 360, alignSelf: "center", height: 246 },
  backSlot: { position: "absolute", top: 0, left: 28, right: 28 },
  middleSlot: { position: "absolute", top: 18, left: 14, right: 14 },
  frontSlot: { position: "absolute", top: 38, left: 0, right: 0 },
  card: { borderRadius: 22 },
  back: { height: 120, transform: [{ rotate: "-3deg" }] },
  middle: { height: 140, transform: [{ rotate: "2deg" }] },
  front: {
    height: 204,
    padding: 18,
    justifyContent: "space-between",
    shadowColor: "#1E3A8A",
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 8,
  },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  name: { color: ON_CARD, fontSize: 15, fontWeight: "700" },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  badgeText: { color: ON_CARD, fontSize: 11, fontWeight: "600" },
  label: { color: ON_CARD, fontSize: 12, fontWeight: "500" },
  balance: {
    color: ON_CARD,
    fontSize: 32,
    fontWeight: "800",
    letterSpacing: -0.8,
    fontVariant: ["tabular-nums"],
  },
  stats: { flexDirection: "row", gap: 10 },
  stat: {
    flex: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "rgba(0,0,0,0.18)",
  },
  statHeading: { flexDirection: "row", alignItems: "center", gap: 4 },
  statValue: { color: ON_CARD, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] },
});
