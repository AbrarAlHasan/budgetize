import { format } from "date-fns";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { MIGRATED_NOTE } from "@/components/cloud-backup/drive-format";

import { HeroHeader } from "@/components/onboarding/hero-header";
import { OnboardingButton, OnboardingPage } from "@/components/onboarding/layout";
import { OptionGroup, OptionRow } from "@/components/onboarding/option-row";
import { useOnboardingTheme } from "@/components/onboarding/theme";
import { backupDate, isMigratedBackup } from "@/services/backup/core/migration";
import { listDriveBackups, loadDriveBackup, type DriveFile } from "@/services/drive/backups";
import { useDriveStore } from "@/store/drive-store";
import { useServerMigrationStore } from "@/store/server-migration-store";
import { logError } from "@/utils/logger";
import { RESTORE_WARNING, restoreWithPrompts } from "@/utils/restore-flow";
import { confirm } from "@/store/confirm-store";
import { toast } from "@/store/toast-store";

function describe(file: DriveFile, isLatest: boolean): string {
  const count = file.appProperties?.transactions;
  const kilobytes = Math.max(1, Math.round(Number(file.size ?? 0) / 1024));
  const contents = count === undefined ? "" : `${count} ${count === "1" ? "transaction" : "transactions"}, `;
  const note = isMigratedBackup(file) ? `. ${MIGRATED_NOTE}` : "";
  return `${isLatest ? "Latest. " : ""}${contents}${kilobytes} KB${note}`;
}

export function DriveRestoreStep({
  onRestored,
  onSkip,
  isSkipping,
  onBack,
}: {
  onRestored: () => void;
  /** Leaves onboarding as a new user would, without restoring anything. */
  onSkip: () => void;
  isSkipping: boolean;
  onBack: () => void;
}) {
  const theme = useOnboardingTheme();
  const email = useDriveStore((state) => state.email);
  const completedMoves = useServerMigrationStore((state) => state.completedRuns);
  const openMove = useServerMigrationStore((state) => state.open);
  const [backups, setBackups] = useState<DriveFile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [isSwitching, setIsSwitching] = useState(false);

  const load = useCallback(
    () =>
      listDriveBackups()
        .then((files) => {
          setBackups([...files].sort((a, b) => backupDate(b).localeCompare(backupDate(a))));
          setError(null);
        })
        .catch((caught) => {
          logError("Could not list Drive backups:", caught);
          setError(caught instanceof Error ? caught.message : "Could not load your backups.");
        }),
    [],
  );

  useEffect(() => {
    load();
  }, [load, completedMoves]);

  const reload = () => {
    setBackups(null);
    setError(null);
    load();
  };

  const switchAccount = async () => {
    setIsSwitching(true);
    try {
      await useDriveStore.getState().disconnect();
      if (await useDriveStore.getState().connect()) {
        reload();
      } else {
        onBack();
      }
    } catch (caught) {
      logError("Could not switch Google account:", caught);
      setError(caught instanceof Error ? caught.message : "Could not switch accounts.");
    } finally {
      setIsSwitching(false);
    }
  };

  const restore = async (file: DriveFile) => {
    setRestoringId(file.id);
    const restored = await restoreWithPrompts(() => loadDriveBackup(file));
    setRestoringId(null);
    if (restored) {
      toast.success("Restore Complete", "Your data has been restored.");
      onRestored();
    }
  };

  const confirmRestore = (file: DriveFile) => {
    confirm({
      title: "Restore Backup",
      message: RESTORE_WARNING,
      confirmLabel: "Restore",
      destructive: true,
      onConfirm: () => restore(file),
    });
  };

  const isBusy = restoringId !== null || isSwitching || isSkipping;
  const hasList = !error && backups !== null && backups.length > 0;

  return (
    <OnboardingPage
      header={
        <HeroHeader
          title="Choose a backup"
          detail={email ? `From ${email}` : "From your Google Drive"}
          onBack={onBack}
        />
      }
      footer={
        <>
          {error ? <OnboardingButton label="Try again" onPress={reload} disabled={isBusy} /> : null}
          <OnboardingButton
            label="Continue without restoring"
            variant={!error && backups?.length === 0 ? "primary" : "secondary"}
            onPress={onSkip}
            busy={isSkipping}
            disabled={isBusy}
            testID="onboarding-skip-restore"
          />
          {error || backups !== null ? (
            <OnboardingButton
              label="Use another Google account"
              variant="plain"
              onPress={switchAccount}
              busy={isSwitching}
              disabled={isBusy}
            />
          ) : null}
        </>
      }
    >
      <View style={styles.top} />

      {error ? (
        <Text accessibilityLiveRegion="polite" style={[styles.message, { color: theme.danger }]}>
          {error}
        </Text>
      ) : backups === null ? (
        <View style={styles.loading}>
          <ActivityIndicator color={theme.accent} />
          <Text style={[styles.message, { color: theme.textMuted }]}>Looking for backups…</Text>
        </View>
      ) : backups.length === 0 ? (
        <Text style={[styles.message, { color: theme.textMuted }]}>
          There are no Budgetize backups in this Google account.
        </Text>
      ) : null}

      {hasList ? (
        <OptionGroup>
          {backups.map((file, index) => (
            <OptionRow
              key={file.id}
              icon="time-outline"
              title={format(new Date(backupDate(file)), "d MMM yyyy, h:mm a")}
              detail={describe(file, index === 0)}
              onPress={() => confirmRestore(file)}
              busy={restoringId === file.id}
              disabled={isBusy}
            />
          ))}
        </OptionGroup>
      ) : null}

      {!error && backups !== null ? (
        <TouchableOpacity
          onPress={openMove}
          disabled={isBusy}
          accessibilityRole="button"
          testID="onboarding-find-backups"
          style={styles.help}
        >
          <Text style={[styles.helpText, { color: theme.textMuted }]}>
            Can&apos;t find your backups?{" "}
            <Text style={[styles.helpLink, { color: theme.accent }]}>Tap here</Text>
          </Text>
        </TouchableOpacity>
      ) : null}
    </OnboardingPage>
  );
}

const styles = StyleSheet.create({
  top: { height: 20 },
  help: { minHeight: 48, marginTop: 12, alignItems: "center", justifyContent: "center" },
  helpText: { fontSize: 15, lineHeight: 22, textAlign: "center" },
  helpLink: { fontWeight: "700", textDecorationLine: "underline" },
  loading: { alignItems: "center", gap: 12, paddingTop: 24 },
  message: { fontSize: 16, lineHeight: 23, textAlign: "center" },
});
