import { useCallback, useEffect, useState } from "react";
import { Alert } from "react-native";

import { formatBackupMoment } from "@/components/cloud-backup/drive-format";
import { backupDate } from "@/services/backup/core/migration";
import {
  deleteDriveBackup,
  listDriveBackups,
  loadDriveBackup,
  type DriveFile,
} from "@/services/drive/backups";
import { logError } from "@/utils/logger";
import { RESTORE_WARNING, restoreWithPrompts } from "@/utils/restore-flow";

export interface BusyBackup {
  id: string;
  action: "restore" | "delete";
}

function confirm(title: string, message: string, label: string, onConfirm: () => void) {
  Alert.alert(title, message, [
    { text: "Cancel", style: "cancel" },
    { text: label, style: "destructive", onPress: onConfirm },
  ]);
}

/**
 * The backups in Drive, newest first, with restore and delete. The list is read
 * again whenever `version` changes.
 */
export function useDriveBackups(version: string) {
  /** Null until Drive has been read successfully. */
  const [backups, setBackups] = useState<DriveFile[] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<BusyBackup | null>(null);

  const load = useCallback(
    () =>
      listDriveBackups()
        .then((files) => {
          setBackups([...files].sort((a, b) => backupDate(b).localeCompare(backupDate(a))));
          setLoadError(null);
        })
        .catch((error) => {
          logError("Could not list Drive backups:", error);
          setLoadError(error instanceof Error ? error.message : "Could not load backups.");
        })
        .finally(() => setIsLoading(false)),
    [],
  );

  const reload = useCallback(() => {
    setIsLoading(true);
    return load();
  }, [load]);

  useEffect(() => {
    load();
  }, [load, version]);

  const runRestore = async (file: DriveFile) => {
    setBusy({ id: file.id, action: "restore" });
    const restored = await restoreWithPrompts(() => loadDriveBackup(file));
    setBusy(null);
    if (restored) {
      Alert.alert("Restore Complete", "Your data has been restored.");
    }
  };

  const runDelete = async (file: DriveFile) => {
    setBusy({ id: file.id, action: "delete" });
    try {
      await deleteDriveBackup(file.id);
      await load();
    } catch (error) {
      logError("Could not delete Drive backup:", error);
      Alert.alert("Delete Failed", error instanceof Error ? error.message : "Please try again.");
    } finally {
      setBusy(null);
    }
  };

  return {
    backups,
    isLoading,
    loadError,
    busy,
    reload,
    restore: (file: DriveFile) =>
      confirm(
        "Restore Backup",
        `${formatBackupMoment(backupDate(file))}\n\n${RESTORE_WARNING}`,
        "Restore",
        () => runRestore(file),
      ),
    remove: (file: DriveFile) =>
      confirm(
        "Delete Backup",
        `Delete the backup from ${formatBackupMoment(backupDate(file))} from Google Drive? This cannot be undone.`,
        "Delete",
        () => runDelete(file),
      ),
  };
}
