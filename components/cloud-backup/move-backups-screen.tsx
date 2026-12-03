import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import React from "react";
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MoveRoute, type FileState, type RouteStatus } from "@/components/cloud-backup/move-route";
import { OnboardingButton } from "@/components/onboarding/layout";
import { useOnboardingTheme } from "@/components/onboarding/theme";
import { BACKUPS_TO_MOVE } from "@/services/backup/core/migration";
import { useDriveStore } from "@/store/drive-store";
import { useServerMigrationStore } from "@/store/server-migration-store";
import { emailAboutBrokenBackups } from "@/utils/broken-backup-email";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

interface Action {
  label: string;
  onPress: () => void;
  testID: string;
}

interface Row {
  icon: IconName;
  title: string;
  detail?: string;
  tone?: "done" | "active" | "waiting";
}

const HERO_TOP = "#1E40AF";

function count(number: number): string {
  return `${number} ${number === 1 ? "backup" : "backups"}`;
}

function files(total: number, stateAt: (index: number) => FileState): FileState[] {
  return Array.from({ length: total }, (_, index) => stateAt(index));
}

/** One row per backup while they are copied, so progress reads without the picture. */
function progressRows(current: number, total: number): Row[] {
  return Array.from({ length: total }, (_, index): Row => {
    const title = `Backup ${index + 1}`;
    if (index + 1 < current) {
      return { icon: "checkmark", title, detail: "Done", tone: "done" };
    }
    if (index + 1 === current) {
      return { icon: "arrow-up", title, detail: "Copying to your Drive…", tone: "active" };
    }
    return { icon: "time-outline", title, detail: "Waiting", tone: "waiting" };
  });
}

/**
 * Moves backups from the old server into the user's Google Drive. Shown at launch
 * to people still signed in to the server, in place of the "what changed" notice,
 * and from "Can't find your backups?".
 */
export function MoveBackupsScreen({ onClose }: { onClose: () => void }) {
  const theme = useOnboardingTheme();
  const insets = useSafeAreaInsets();
  const { height, fontScale } = useWindowDimensions();
  const email = useDriveStore((state) => state.email);
  const {
    isPending,
    phase,
    progress,
    result,
    error,
    broken,
    connectDriveAndMove,
    signInToServerAndMove,
    move,
  } = useServerMigrationStore();

  const isWorking = phase === "connecting" || phase === "signing_in" || phase === "moving";
  const isDone = phase === "done" && result !== null;
  const connect: Action = {
    label: "Continue with Google Drive",
    onPress: connectDriveAndMove,
    testID: "move-backups-connect",
  };
  const signIn: Action = {
    label: "Sign in with the old Google sign-in",
    onPress: signInToServerAndMove,
    testID: "move-backups-sign-in",
  };

  let title = "Backups now go to your own Google Drive";
  let detail =
    "Before, you signed in with Google but your backups were saved on Budgetize's server.";
  let rows: Row[] = [
    {
      icon: "copy-outline",
      title: `We copy your newest ${BACKUPS_TO_MOVE} backups`,
      detail: "Into a private app folder in your Drive. Older ones stay on the server.",
    },
    {
      icon: "shield-checkmark-outline",
      title: "Your data stays as it is",
      detail: "Nothing on this phone changes, and nothing is deleted from the server.",
    },
    {
      icon: "log-out-outline",
      title: "Then the old sign-in ends",
      detail: "You are signed out of the old server once the backups have moved.",
    },
  ];
  let route: RouteStatus = "ready";
  let tiles = files(BACKUPS_TO_MOVE, () => "waiting");
  let primary: Action | null = email
    ? { label: "Move my backups", onPress: move, testID: "move-backups-start" }
    : connect;
  let closeLabel = "Later";

  if (phase === "done" && result) {
    primary = null;
    closeLabel = "Continue";
    // Nothing arrived, so no success mark.
    route = result.found === 0 ? "ready" : "done";
    tiles = files(result.found, (index) => (index < result.moved ? "copied" : "broken"));
    if (result.found === 0) {
      title = "No old backups found";
      detail = "That account has no backups on the old server.";
      rows = [{ icon: "log-out-outline", title: "Signed out of the old server" }];
    } else {
      title = broken.length ? "Move finished" : "Your backups are moved";
      const copied =
        result.moved === result.found
          ? `${count(result.found)} ${result.found === 1 ? "is" : "are"}`
          : `${result.moved} of ${count(result.found)} ${result.moved === 1 ? "is" : "are"}`;
      detail = `${copied} now in your Google Drive.`;
      rows = [
        { icon: "log-out-outline", title: "Signed out of the old server" },
        {
          icon: "settings-outline",
          title: "New backups go to your Drive",
          detail: "Back up any time from Settings, or turn on daily backup there.",
        },
      ];
    }
  } else if (phase === "failed" && error) {
    title = "Not moved yet";
    detail = error.message;
    route = "stopped";
    rows = [
      { icon: "shield-checkmark-outline", title: "Your old backups are safe on the server" },
      { icon: "copy-outline", title: "Backups already copied are not copied twice" },
    ];
    primary =
      error.fix === "server_sign_in"
        ? signIn
        : error.fix === "drive_sign_in"
          ? { ...connect, label: "Reconnect Google Drive" }
          : { label: "Try again", onPress: move, testID: "move-backups-retry" };
  } else if (!isPending && !isWorking) {
    title = "Find your old backups";
    detail =
      "Backups made in earlier versions were saved on Budgetize's server, not in your Google Drive.";
    rows = [
      {
        icon: "logo-google",
        title: "Sign in once more",
        detail: "This is the old Google sign-in, used only to reach the server.",
      },
      {
        icon: "person-outline",
        title: "Use the same account",
        detail: "Pick the one you backed up with.",
      },
      {
        icon: "copy-outline",
        title: `Your newest ${BACKUPS_TO_MOVE} backups are copied`,
        detail: "They go to your Drive, then you are signed out of the server.",
      },
    ];
    primary = signIn;
    closeLabel = "Not now";
  }

  if (isWorking) {
    primary = null;
    route = "working";
    if (phase === "moving") {
      title = "Moving your backups";
      detail = progress ? "Please keep the app open." : "Looking for your old backups…";
      rows = progress ? progressRows(progress.current, progress.total) : [];
      if (progress) {
        tiles = files(progress.total, (index) =>
          index + 1 < progress.current
            ? "copied"
            : index + 1 === progress.current
              ? "copying"
              : "waiting",
        );
      }
      closeLabel = "Use the app while this runs";
    } else {
      title = "Waiting for Google";
      detail = "Finish signing in to continue.";
      rows = [];
      closeLabel = "Close";
    }
  }

  // The picture gives way to the text on very short screens and with the largest text.
  const showRoute = height >= 600 && fontScale <= 1.6;

  return (
    <View style={[styles.page, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />
      {/* Stays put, so the status bar keeps its blue behind it while scrolling. */}
      <View style={{ height: insets.top, backgroundColor: HERO_TOP }} />
      <ScrollView
        style={styles.page}
        contentContainerStyle={styles.content}
        alwaysBounceVertical={false}
        bounces={false}
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient colors={[HERO_TOP, "#2563EB", "#4F46E5"]} style={styles.hero}>
          <View style={styles.column}>
            {showRoute ? <MoveRoute files={tiles} status={route} /> : null}
            <View
              accessibilityLiveRegion="polite"
              style={[styles.heading, showRoute && styles.below]}
            >
              <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={styles.title}>
                {title}
              </Text>
              <Text maxFontSizeMultiplier={1.6} style={styles.detail}>
                {detail}
              </Text>
            </View>
          </View>
        </LinearGradient>

        <View style={[styles.column, styles.rows]} accessibilityLiveRegion="polite">
          {isDone && broken.length ? (
            <View
              style={[
                styles.broken,
                { backgroundColor: theme.amber.soft, borderColor: theme.amber.strong },
              ]}
            >
              <Ionicons name="alert-circle" size={22} color={theme.amber.strong} />
              <Text style={[styles.brokenText, { color: theme.text }]}>
                {count(broken.length)} could not be moved because the file is broken. If you really
                need it, email the developer, who will try to retrieve it for you.
              </Text>
            </View>
          ) : null}

          {rows.map((row) => (
            <InfoRow key={row.title} {...row} />
          ))}
        </View>
      </ScrollView>

      <View style={[styles.column, styles.footer, { paddingBottom: insets.bottom + 8 }]}>
        {email && !isDone ? (
          <Text style={[styles.account, { color: theme.textMuted }]}>Google Drive: {email}</Text>
        ) : null}
        {primary ? (
          <OnboardingButton
            label={primary.label}
            onPress={primary.onPress}
            testID={primary.testID}
          />
        ) : null}
        {isDone && broken.length ? (
          <OnboardingButton
            label="Email the developer"
            variant="secondary"
            onPress={() => emailAboutBrokenBackups(broken)}
            testID="move-backups-email"
          />
        ) : null}
        <OnboardingButton
          label={closeLabel}
          variant={isDone ? "primary" : primary ? "plain" : "secondary"}
          onPress={onClose}
          testID="move-backups-close"
        />
      </View>
    </View>
  );
}

function InfoRow({ icon, title, detail, tone }: Row) {
  const theme = useOnboardingTheme();
  const isFinished = tone === "done";
  const isWaiting = tone === "waiting";
  const background = isFinished ? theme.successSoft : isWaiting ? theme.border : theme.accentSoft;
  const color = isFinished ? theme.success : isWaiting ? theme.textMuted : theme.accent;

  return (
    <View accessible style={styles.row}>
      <View style={[styles.rowIcon, { backgroundColor: background }]}>
        <Ionicons name={icon} size={20} color={color} />
      </View>
      <View style={[styles.rowText, !detail && styles.rowSingle]}>
        <Text style={[styles.rowTitle, { color: theme.text }]}>{title}</Text>
        {detail ? (
          <Text style={[styles.rowDetail, { color: theme.textMuted }]}>{detail}</Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  content: { flexGrow: 1, paddingBottom: 12 },
  column: { width: "100%", maxWidth: 520, alignSelf: "center", paddingHorizontal: 24 },
  hero: {
    paddingTop: 20,
    paddingBottom: 24,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  heading: { gap: 8 },
  below: { marginTop: 20 },
  title: { color: "#FFFFFF", fontSize: 27, lineHeight: 33, fontWeight: "800", letterSpacing: -0.6 },
  detail: { color: "#FFFFFF", fontSize: 16, lineHeight: 23 },
  rows: { paddingTop: 20, gap: 16 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 14 },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  rowText: { flex: 1, gap: 2 },
  rowSingle: { minHeight: 40, justifyContent: "center" },
  rowTitle: { fontSize: 16, lineHeight: 21, fontWeight: "700" },
  rowDetail: { fontSize: 14, lineHeight: 19 },
  broken: { flexDirection: "row", gap: 12, borderWidth: 1, borderRadius: 18, padding: 14 },
  brokenText: { flex: 1, fontSize: 14, lineHeight: 20 },
  footer: { paddingTop: 10, gap: 6 },
  account: { fontSize: 13, textAlign: "center", marginBottom: 4 },
});
