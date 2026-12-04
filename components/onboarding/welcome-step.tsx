import { Image } from "expo-image";
import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { OnboardingButton, OnboardingPage } from "@/components/onboarding/layout";
import { Showcase } from "@/components/onboarding/showcase";
import { useOnboardingTheme } from "@/components/onboarding/theme";

export function WelcomeStep({
  isStarting,
  onStartFresh,
  onRestore,
}: {
  isStarting: boolean;
  onStartFresh: () => void;
  onRestore: () => void;
}) {
  const theme = useOnboardingTheme();

  return (
    <OnboardingPage
      footer={
        <>
          <OnboardingButton
            label="Start fresh"
            onPress={onStartFresh}
            busy={isStarting}
            testID="onboarding-start-fresh"
          />
          <OnboardingButton
            label="Restore a backup"
            variant="secondary"
            onPress={onRestore}
            disabled={isStarting}
            testID="onboarding-restore"
          />
          <Text maxFontSizeMultiplier={1.3} style={[styles.caption, { color: theme.textMuted }]}>
            Saved on this phone. No sign-in needed to start.
          </Text>
        </>
      }
    >
      <View style={styles.brand} accessible accessibilityLabel="Budgetize">
        <Image
          source={require("@/assets/app-icons/logo-mark.png")}
          style={styles.mark}
          contentFit="contain"
        />
        <Text maxFontSizeMultiplier={1.2} style={[styles.wordmark, { color: theme.text }]}>
          budgetize
        </Text>
      </View>

      <Showcase />
    </OnboardingPage>
  );
}

const styles = StyleSheet.create({
  brand: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  mark: { width: 38, height: 34 },
  wordmark: { fontSize: 24, fontWeight: "800", letterSpacing: -0.6 },
  caption: { fontSize: 13, textAlign: "center" },
});
