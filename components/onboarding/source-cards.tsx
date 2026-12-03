import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import React from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { useOnboardingTheme } from "@/components/onboarding/theme";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

interface SourceProps {
  title: string;
  detail: string;
  onPress: () => void;
  busy: boolean;
  disabled: boolean;
  testID: string;
}

function buttonProps({ title, detail, onPress, busy, disabled, testID }: SourceProps) {
  return {
    onPress,
    disabled,
    testID,
    activeOpacity: 0.8,
    accessibilityRole: "button" as const,
    accessibilityLabel: `${title}. ${detail}`,
    accessibilityState: { disabled, busy },
  };
}

/** The recommended source, given the most room and an obvious button. */
export function FeaturedSourceCard({
  action,
  ...props
}: SourceProps & { action: string }) {
  const theme = useOnboardingTheme();

  return (
    <TouchableOpacity
      {...buttonProps(props)}
      style={[
        styles.surface,
        styles.featured,
        { backgroundColor: theme.surface, borderColor: theme.border },
        props.disabled && !props.busy && styles.disabled,
      ]}
    >
      <View style={styles.featuredTop}>
        <LinearGradient
          colors={["#3B82F6", "#4F46E5"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.largeIcon}
        >
          <Ionicons name="logo-google" size={28} color="#FFFFFF" />
        </LinearGradient>
        <View style={[styles.badge, { backgroundColor: theme.successSoft }]}>
          <Text maxFontSizeMultiplier={1.4} style={[styles.badgeText, { color: theme.success }]}>
            Recommended
          </Text>
        </View>
      </View>
      <Text style={[styles.featuredTitle, { color: theme.text }]}>{props.title}</Text>
      <Text style={[styles.detail, { color: theme.textMuted }]}>{props.detail}</Text>
      <View style={[styles.action, { backgroundColor: theme.primary }]}>
        {props.busy ? (
          <ActivityIndicator color={theme.onPrimary} />
        ) : (
          <>
            <Text
              maxFontSizeMultiplier={1.35}
              style={[styles.actionText, { color: theme.onPrimary }]}
            >
              {action}
            </Text>
            <Ionicons name="arrow-forward" size={18} color={theme.onPrimary} />
          </>
        )}
      </View>
    </TouchableOpacity>
  );
}

export function SourceTile({
  icon,
  tone,
  stacked,
  ...props
}: SourceProps & { icon: IconName; tone: "violet" | "amber"; stacked: boolean }) {
  const theme = useOnboardingTheme();
  const colors = theme[tone];

  return (
    <TouchableOpacity
      {...buttonProps(props)}
      style={[
        styles.surface,
        styles.tile,
        !stacked && styles.tileSideBySide,
        { backgroundColor: theme.surface, borderColor: theme.border },
        props.disabled && !props.busy && styles.disabled,
      ]}
    >
      <View style={styles.featuredTop}>
        <View style={[styles.smallIcon, { backgroundColor: colors.soft }]}>
          {props.busy ? (
            <ActivityIndicator color={colors.strong} />
          ) : (
            <Ionicons name={icon} size={22} color={colors.strong} />
          )}
        </View>
        <Ionicons name="arrow-forward" size={18} color={theme.textMuted} />
      </View>
      <Text style={[styles.tileTitle, { color: theme.text }]}>{props.title}</Text>
      <Text style={[styles.tileDetail, { color: theme.textMuted }]}>{props.detail}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  surface: {
    borderWidth: 1,
    borderRadius: 24,
    shadowColor: "#1E3A8A",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 18,
    elevation: 3,
  },
  featured: { padding: 20 },
  featuredTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  largeIcon: { width: 56, height: 56, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  badge: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  badgeText: { fontSize: 13, fontWeight: "700" },
  featuredTitle: { marginTop: 16, fontSize: 22, fontWeight: "800", letterSpacing: -0.4 },
  detail: { marginTop: 4, fontSize: 15, lineHeight: 21 },
  action: {
    marginTop: 18,
    minHeight: 50,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  actionText: { fontSize: 16, fontWeight: "700" },
  tile: { padding: 16 },
  tileSideBySide: { flex: 1 },
  smallIcon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  tileTitle: { marginTop: 14, fontSize: 16, fontWeight: "700" },
  tileDetail: { marginTop: 4, fontSize: 13, lineHeight: 18 },
  disabled: { opacity: 0.45 },
});
