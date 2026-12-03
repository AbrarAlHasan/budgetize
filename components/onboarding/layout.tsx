import React from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useOnboardingTheme } from "@/components/onboarding/theme";

/** One first-run page: scrollable content with the actions kept within thumb reach. */
export function OnboardingPage({
  children,
  footer,
  header,
}: {
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Draws its own safe-area spacing at the top. */
  header?: React.ReactNode;
}) {
  const theme = useOnboardingTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.page,
        { backgroundColor: theme.background },
        !header && { paddingTop: insets.top + 8 },
      ]}
    >
      {header}
      <ScrollView
        style={styles.page}
        contentContainerStyle={[styles.content, !footer && { paddingBottom: insets.bottom + 24 }]}
        alwaysBounceVertical={false}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.column, styles.grow]}>{children}</View>
      </ScrollView>
      {footer ? (
        <View style={[styles.column, styles.footer, { paddingBottom: insets.bottom + 12 }]}>
          {footer}
        </View>
      ) : null}
    </View>
  );
}

export function OnboardingButton({
  label,
  onPress,
  variant = "primary",
  busy = false,
  disabled = false,
  testID,
}: {
  label: string;
  onPress: () => void;
  /** "plain" is text only, for the quieter way out. */
  variant?: "primary" | "secondary" | "plain";
  busy?: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  const theme = useOnboardingTheme();
  const isPrimary = variant === "primary";
  const color = isPrimary ? theme.onPrimary : variant === "plain" ? theme.accent : theme.text;

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.75}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      testID={testID}
      style={[
        styles.button,
        isPrimary
          ? { backgroundColor: theme.primary, borderColor: theme.primary }
          : { backgroundColor: theme.surface, borderColor: theme.border },
        variant === "plain" && styles.plain,
        disabled && styles.disabled,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={color} />
      ) : (
        <Text maxFontSizeMultiplier={1.35} style={[styles.buttonText, { color }]}>
          {label}
        </Text>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  column: { width: "100%", maxWidth: 520, alignSelf: "center", paddingHorizontal: 24 },
  grow: { flexGrow: 1 },
  content: { flexGrow: 1, paddingBottom: 16 },
  footer: { paddingTop: 12, gap: 12 },
  button: {
    minHeight: 54,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: { fontSize: 17, fontWeight: "700", textAlign: "center" },
  plain: {
    minHeight: 48,
    paddingVertical: 10,
    backgroundColor: "transparent",
    borderColor: "transparent",
  },
  disabled: { opacity: 0.5 },
});
