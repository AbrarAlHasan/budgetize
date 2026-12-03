import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { HeroHeader } from "@/components/onboarding/hero-header";
import { OnboardingPage } from "@/components/onboarding/layout";
import { FeaturedSourceCard, SourceTile } from "@/components/onboarding/source-cards";
import { useOnboardingTheme } from "@/components/onboarding/theme";

export type RestoreSource = "drive" | "file";

export function RestoreStep({
  busy,
  onSelect,
  onBack,
}: {
  busy: RestoreSource | null;
  onSelect: (source: RestoreSource) => void;
  onBack: () => void;
}) {
  const theme = useOnboardingTheme();
  const source = (id: RestoreSource) => ({
    onPress: () => onSelect(id),
    busy: busy === id,
    disabled: busy !== null,
    testID: `onboarding-restore-${id}`,
  });

  return (
    <OnboardingPage
      header={
        <HeroHeader
          title="Restore your data"
          detail="Pick where your backup is saved."
          onBack={onBack}
        />
      }
    >
      <View style={styles.sources}>
        <FeaturedSourceCard
          title="Google Drive"
          detail="Get a backup saved in your own Google Drive."
          action="Continue with Google"
          {...source("drive")}
        />
        <SourceTile
          icon="document-text"
          tone="violet"
          stacked
          title="Backup file"
          detail="Open a .budgetize or .zip file"
          {...source("file")}
        />
      </View>
      <Text style={[styles.note, { color: theme.textMuted }]}>
        No backup? Go back and start fresh.
      </Text>
    </OnboardingPage>
  );
}

const styles = StyleSheet.create({
  sources: { paddingTop: 20, gap: 14 },
  note: { marginTop: 20, fontSize: 14, lineHeight: 20, textAlign: "center" },
});
