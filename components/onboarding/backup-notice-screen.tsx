import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { OnboardingButton, OnboardingPage } from "@/components/onboarding/layout";
import { useOnboardingTheme } from "@/components/onboarding/theme";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

/**
 * Shown once, after an update or on a new install. Both the old and the new
 * backup involve signing in with Google, so it spells out where each one is saved.
 */
export function BackupNoticeScreen({
  isExistingUser,
  onSetUpDrive,
  onClose,
}: {
  isExistingUser: boolean;
  onSetUpDrive: () => void;
  onClose: () => void;
}) {
  const theme = useOnboardingTheme();

  return (
    <OnboardingPage
      footer={
        isExistingUser ? (
          <>
            <OnboardingButton
              label="Set up Google Drive backup"
              onPress={onSetUpDrive}
              testID="backup-notice-set-up"
            />
            <OnboardingButton
              label="Do it later"
              variant="secondary"
              onPress={onClose}
              testID="backup-notice-later"
            />
          </>
        ) : (
          <OnboardingButton label="Continue" onPress={onClose} testID="backup-notice-continue" />
        )
      }
    >
      <StatusBar style={theme.isDark ? "light" : "dark"} />
      <View style={styles.heading}>
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={1.4}
          style={[styles.title, { color: theme.text }]}
        >
          Cloud backup has changed
        </Text>
        <Text style={[styles.intro, { color: theme.textMuted }]}>
          Both use a Google sign-in, but they save your data in different places.
        </Text>
      </View>

      <BackupCard
        icon="server-outline"
        title="Budgetize server backup"
        badge="Old and deprecated"
        tone="old"
        detail="You signed in with Google, but the backup was uploaded to our database. It was not saved in your Google Drive."
        points={[
          "No new backups are made here",
          "Made backups there? Connect Google Drive, then tap “Can't find your backups?”",
        ]}
      />

      <View style={styles.arrow} accessibilityElementsHidden importantForAccessibility="no">
        <Ionicons name="arrow-down" size={22} color={theme.textMuted} />
      </View>

      <BackupCard
        icon="logo-google"
        title="Your Google Drive backup"
        badge="New"
        tone="new"
        detail="Saved in a private app folder in your own Google Drive. It is not uploaded to our database."
        points={[
          isExistingUser
            ? "Nothing new is backed up until you connect it"
            : "Connect it from Settings",
          "Back up any time, or turn on daily backup",
        ]}
      />
    </OnboardingPage>
  );
}

function BackupCard({
  icon,
  title,
  badge,
  tone,
  detail,
  points,
}: {
  icon: IconName;
  title: string;
  badge: string;
  tone: "old" | "new";
  detail: string;
  points: string[];
}) {
  const theme = useOnboardingTheme();
  const isOld = tone === "old";
  const strong = isOld ? theme.amber.strong : theme.accent;
  const soft = isOld ? theme.amber.soft : theme.accentSoft;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surface, borderColor: strong },
        isOld && styles.cardOld,
      ]}
    >
      <View style={styles.cardTop}>
        <View style={[styles.icon, { backgroundColor: soft }]}>
          <Ionicons name={icon} size={22} color={strong} />
        </View>
        <View style={styles.cardHeading}>
          <View style={[styles.badge, { backgroundColor: soft }]}>
            <Text maxFontSizeMultiplier={1.4} style={[styles.badgeText, { color: strong }]}>
              {badge}
            </Text>
          </View>
          <Text style={[styles.cardTitle, { color: theme.text }]}>{title}</Text>
        </View>
      </View>
      <Text style={[styles.detail, { color: theme.textMuted }]}>{detail}</Text>
      {points.map((point) => (
        <View key={point} style={styles.point}>
          <Ionicons
            name={isOld ? "information-circle" : "checkmark-circle"}
            size={18}
            color={strong}
          />
          <Text style={[styles.pointText, { color: theme.text }]}>{point}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { paddingTop: 4, paddingBottom: 14, gap: 6 },
  title: { fontSize: 26, lineHeight: 32, fontWeight: "800", letterSpacing: -0.6 },
  intro: { fontSize: 15, lineHeight: 21 },
  arrow: { alignItems: "center", paddingVertical: 4 },
  card: { borderWidth: 1.5, borderRadius: 20, padding: 14 },
  cardOld: { borderStyle: "dashed" },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  cardHeading: { flex: 1, gap: 4 },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  badge: { alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  badgeText: { fontSize: 12, fontWeight: "700" },
  cardTitle: { fontSize: 17, fontWeight: "800", letterSpacing: -0.3 },
  detail: { marginTop: 10, fontSize: 14, lineHeight: 19 },
  point: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginTop: 6 },
  pointText: { flex: 1, fontSize: 13, lineHeight: 18 },
});
