import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import React from "react";
import { StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from "react-native";
import Animated, { FadeInDown, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Blue header for the restore pages, with the account cards coming back down. */
export function HeroHeader({
  title,
  detail,
  onBack,
}: {
  title: string;
  detail: string;
  onBack: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { height, fontScale } = useWindowDimensions();
  // The picture gives way to the choices on short screens and with large text.
  const showArt = height >= 700 && fontScale <= 1.3;

  return (
    <LinearGradient
      colors={["#1E40AF", "#2563EB", "#4F46E5"]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.header, { paddingTop: insets.top + 8 }]}
    >
      <StatusBar style="light" />
      <View style={styles.column}>
        <TouchableOpacity
          onPress={onBack}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Back"
          testID="onboarding-back"
          style={styles.back}
        >
          <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>

        {showArt ? <ReturningCards /> : null}

        <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={styles.title}>
          {title}
        </Text>
        <Text maxFontSizeMultiplier={1.6} style={styles.detail}>
          {detail}
        </Text>
      </View>
    </LinearGradient>
  );
}

function ReturningCards() {
  return (
    <View
      style={styles.art}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {/* The tilt sits on an inner view: the entrance animation owns the outer transform. */}
      <Animated.View entering={FadeInDown.duration(380)} style={[styles.slot, styles.slotLeft]}>
        <View style={[styles.card, styles.cardLeft]} />
      </Animated.View>
      <Animated.View
        entering={FadeInDown.delay(80).duration(380)}
        style={[styles.slot, styles.slotRight]}
      >
        <View style={[styles.card, styles.cardRight]} />
      </Animated.View>
      <Animated.View entering={FadeInDown.delay(160).duration(380)} style={styles.front}>
        <View style={styles.chip} />
        <View style={styles.amount} />
        <View style={styles.line} />
      </Animated.View>
      <Animated.View entering={ZoomIn.delay(340).duration(260)} style={styles.badge}>
        <Ionicons name="arrow-down" size={22} color="#FFFFFF" />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { borderBottomLeftRadius: 32, borderBottomRightRadius: 32, paddingBottom: 28 },
  column: { width: "100%", maxWidth: 520, alignSelf: "center", paddingHorizontal: 24 },
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  art: { alignSelf: "center", width: 220, height: 128, marginTop: -8, marginBottom: 20 },
  slot: { position: "absolute", top: 18 },
  slotLeft: { left: 14 },
  slotRight: { right: 14 },
  card: { width: 132, height: 86, borderRadius: 16 },
  cardLeft: { backgroundColor: "#93C5FD", transform: [{ rotate: "-12deg" }] },
  cardRight: { backgroundColor: "#A5B4FC", transform: [{ rotate: "12deg" }] },
  front: {
    position: "absolute",
    left: 36,
    top: 24,
    width: 148,
    height: 96,
    borderRadius: 18,
    padding: 14,
    justifyContent: "space-between",
    backgroundColor: "#FFFFFF",
    shadowColor: "#0B1B4D",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 8,
  },
  chip: { width: 26, height: 18, borderRadius: 5, backgroundColor: "#FBBF24" },
  amount: { width: 92, height: 12, borderRadius: 6, backgroundColor: "#1E3A8A" },
  line: { width: 60, height: 8, borderRadius: 4, backgroundColor: "#BFDBFE" },
  badge: {
    position: "absolute",
    right: 20,
    bottom: -6,
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 3,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#059669",
  },
  title: { color: "#FFFFFF", fontSize: 30, lineHeight: 36, fontWeight: "800", letterSpacing: -0.6 },
  detail: { marginTop: 6, color: "#FFFFFF", fontSize: 16, lineHeight: 23 },
});
