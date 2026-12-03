import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import type { ComponentProps } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";

type IconName = ComponentProps<typeof Ionicons>["name"];

interface DriveStatusPanelProps {
  icon: IconName;
  title: string;
  detail: string;
  actionLabel: string;
  actionIcon: IconName;
  busyLabel: string;
  busy: boolean;
  disabled?: boolean;
  badge?: string;
  onAction: () => void;
}

/** The one coloured area of the Drive card: where the data stands, and what to do. */
export function DriveStatusPanel({
  icon,
  title,
  detail,
  actionLabel,
  actionIcon,
  busyLabel,
  busy,
  disabled,
  badge,
  onAction,
}: DriveStatusPanelProps) {
  const isDisabled = busy || disabled;
  return (
    <LinearGradient
      colors={["#1E40AF", "#2563EB"]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.panel}
    >
      <View style={styles.eyebrowRow}>
        <Text style={styles.eyebrow}>Google Drive backup</Text>
        {badge ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.statusRow} accessible accessibilityLiveRegion="polite">
        <View style={styles.iconCircle}>
          <Ionicons name={icon} size={26} color="#FFFFFF" />
        </View>
        <View style={styles.statusText}>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <Text style={styles.detail}>{detail}</Text>
        </View>
      </View>

      <TouchableOpacity
        onPress={onAction}
        disabled={isDisabled}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityState={{ disabled: isDisabled, busy }}
        style={[styles.button, isDisabled ? styles.buttonDisabled : null]}
      >
        {busy ? (
          <ActivityIndicator size="small" color="#1D4ED8" />
        ) : (
          <Ionicons name={actionIcon} size={20} color="#1D4ED8" />
        )}
        <Text style={styles.buttonText}>{busy ? busyLabel : actionLabel}</Text>
      </TouchableOpacity>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  panel: { padding: 20, gap: 16 },
  eyebrowRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  eyebrow: { color: "#EFF6FF", fontSize: 14, fontWeight: "600" },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: "#FFFFFF",
  },
  badgeText: { color: "#1D4ED8", fontSize: 12, fontWeight: "700" },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  statusText: { flex: 1, gap: 4 },
  title: { color: "#FFFFFF", fontSize: 22, fontWeight: "700", letterSpacing: -0.3 },
  detail: { color: "#EFF6FF", fontSize: 14, lineHeight: 20 },
  button: {
    minHeight: 50,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#FFFFFF",
  },
  buttonDisabled: { opacity: 0.7 },
  buttonText: { color: "#1D4ED8", fontSize: 16, fontWeight: "700" },
});
