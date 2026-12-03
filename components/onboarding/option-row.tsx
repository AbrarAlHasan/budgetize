import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { useOnboardingTheme } from "@/components/onboarding/theme";

export function OptionGroup({ children }: { children: React.ReactNode }) {
  const theme = useOnboardingTheme();
  return (
    <View style={[styles.group, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      {React.Children.toArray(children).map((child, index) => (
        <View
          key={index}
          style={index > 0 && { borderTopWidth: 1, borderTopColor: theme.border }}
        >
          {child}
        </View>
      ))}
    </View>
  );
}

export function OptionRow({
  icon,
  title,
  detail,
  onPress,
  busy = false,
  disabled = false,
  testID,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  title: string;
  detail: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  const theme = useOnboardingTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.6}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${detail}`}
      accessibilityState={{ disabled: disabled || busy, busy }}
      testID={testID}
      style={[styles.row, disabled && !busy && styles.disabled]}
    >
      <View style={[styles.icon, { backgroundColor: theme.accentSoft }]}>
        <Ionicons name={icon} size={22} color={theme.accent} />
      </View>
      <View style={styles.text}>
        <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.detail, { color: theme.textMuted }]}>{detail}</Text>
      </View>
      {busy ? (
        <ActivityIndicator color={theme.accent} />
      ) : (
        <Ionicons name="chevron-forward" size={20} color={theme.textMuted} />
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  group: { borderRadius: 20, borderWidth: 1, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16, minHeight: 80 },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  text: { flex: 1, gap: 3 },
  title: { fontSize: 17, fontWeight: "600" },
  detail: { fontSize: 14, lineHeight: 19 },
  disabled: { opacity: 0.45 },
});
