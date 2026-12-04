import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router/react-navigation";
import { useCallback, useState } from "react";
import { Switch, Text, TouchableOpacity, View } from "react-native";

import { DriveBackupList } from "@/components/cloud-backup/drive-backup-list";
import { describeBackupStatus } from "@/components/cloud-backup/drive-format";
import { DriveStatusPanel } from "@/components/cloud-backup/drive-status-panel";
import { OldBackupsHelp } from "@/components/cloud-backup/old-backups-help";
import { useDriveBackups } from "@/components/cloud-backup/use-drive-backups";
import { Card } from "@/components/ui/card";
import { isMigratedBackup } from "@/services/backup/core/migration";
import { getCloudBackupBackgroundAvailability } from "@/services/cloud-backup-background-availability";
import { useDriveStore } from "@/store/drive-store";
import { useServerMigrationStore } from "@/store/server-migration-store";
import { logError } from "@/utils/logger";
import { confirm } from "@/store/confirm-store";
import { toast } from "@/store/toast-store";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Please try again.";
}

export function GoogleDriveSection() {
  const { email, refresh, connect, backUpNow } = useDriveStore();
  const [isConnecting, setIsConnecting] = useState(false);
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [backupCount, setBackupCount] = useState(0);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  const handleBackUp = async () => {
    setIsBackingUp(true);
    try {
      await backUpNow();
      setBackupCount((count) => count + 1);
      toast.success("Backup Complete", "Your data is now saved in your Google Drive.");
    } catch (error) {
      logError("Drive backup failed:", error);
      toast.error("Backup Failed", messageOf(error));
    } finally {
      setIsBackingUp(false);
    }
  };

  const handleConnect = async () => {
    setIsConnecting(true);
    try {
      if (await connect()) {
        const migration = useServerMigrationStore.getState();
        // Old backups come first: connecting Drive is what they were waiting for.
        if (migration.isPending) {
          migration.open();
          migration.move();
          return;
        }
        confirm({
          title: "Google Drive Connected",
          message: "Would you like to back up now?",
          cancelLabel: "Later",
          confirmLabel: "Back Up Now",
          onConfirm: handleBackUp,
        });
      }
    } catch (error) {
      logError("Could not connect Google Drive:", error);
      toast.error("Could Not Connect", messageOf(error));
    } finally {
      setIsConnecting(false);
    }
  };

  return (
    <Card className="mb-4 p-0">
      {email ? (
        <ConnectedDrive
          key={email}
          email={email}
          isBackingUp={isBackingUp}
          backupCount={backupCount}
          onBackUp={handleBackUp}
        />
      ) : (
        <DriveStatusPanel
          icon="cloud-upload-outline"
          badge="Recommended"
          title="Keep a copy in your Drive"
          detail="Saved in a private app folder in your own Google Drive, not in our database. Budgetize cannot see your other files."
          actionLabel="Connect Google Drive"
          actionIcon="logo-google"
          busyLabel="Connecting…"
          busy={isConnecting}
          onAction={handleConnect}
        />
      )}
    </Card>
  );
}

interface ConnectedDriveProps {
  email: string;
  isBackingUp: boolean;
  /** Goes up after each manual backup, so the list is read again. */
  backupCount: number;
  onBackUp: () => void;
}

function ConnectedDrive({ email, isBackingUp, backupCount, onBackUp }: ConnectedDriveProps) {
  const { autoEnabled, lastBackupDate, disconnect, setAutoEnabled } = useDriveStore();
  const completedMoves = useServerMigrationStore((state) => state.completedRuns);
  const { backups, isLoading, loadError, busy, reload, restore, remove } = useDriveBackups(
    `${lastBackupDate}:${backupCount}:${completedMoves}`,
  );
  const [warning, setWarning] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      // Only relevant once automatic backup to Drive is switched on.
      if (!autoEnabled) {
        return;
      }
      getCloudBackupBackgroundAvailability()
        .then((result) => setWarning(result.available ? null : (result.message ?? null)))
        .catch(() => setWarning(null));
    }, [autoEnabled]),
  );

  const handleDisconnect = () => {
    confirm({
      title: "Disconnect Google Drive",
      message: "Automatic backup will stop. Backups already in your Drive are kept.",
      confirmLabel: "Disconnect",
      destructive: true,
      onConfirm: () => disconnect().catch((error) => toast.error(messageOf(error))),
    });
  };

  // A failed read must not look like an empty Drive. The status is about backups
  // made since the move, so copies from the old server do not count.
  const latest =
    loadError || backups === null
      ? undefined
      : (backups.find((file) => !isMigratedBackup(file)) ?? null);
  const status = describeBackupStatus(latest, lastBackupDate, isLoading);

  return (
    <View>
      <DriveStatusPanel
        icon={status.tone === "safe" ? "cloud-done-outline" : "cloud-offline-outline"}
        title={status.title}
        detail={status.detail}
        actionLabel="Back up now"
        actionIcon="cloud-upload-outline"
        busyLabel="Backing up…"
        busy={isBackingUp}
        disabled={busy !== null}
        onAction={onBackUp}
      />

      <View className="px-5">
        <View className="flex-row items-center gap-3 py-4">
          <View className="flex-1">
            <Text className="text-base font-medium text-gray-900 dark:text-gray-100">
              Automatic daily backup
            </Text>
            <Text className="mt-0.5 text-[13px] leading-[18px] text-gray-500 dark:text-gray-400">
              After 10 PM, or the next time you open the app.
            </Text>
          </View>
          <Switch
            accessibilityLabel="Automatic daily backup"
            value={autoEnabled}
            onValueChange={async (enabled) => {
              const limited = await setAutoEnabled(enabled);
              setWarning(limited);
            }}
            trackColor={{ false: "#D1D5DB", true: "#2563EB" }}
            thumbColor="#FFFFFF"
          />
        </View>

        {autoEnabled && warning ? (
          <View className="mb-3 flex-row gap-2 rounded-xl bg-amber-50 dark:bg-amber-950 p-3">
            <Ionicons name="warning" size={16} color="#D97706" />
            <Text className="flex-1 text-[13px] leading-[18px] text-amber-800 dark:text-amber-200">
              {warning}
            </Text>
          </View>
        ) : null}

        <View className="flex-row items-center gap-3 border-t border-gray-100 dark:border-gray-800 py-3">
          <View className="h-10 w-10 items-center justify-center rounded-full bg-blue-50 dark:bg-blue-950">
            <Ionicons name="logo-google" size={18} color="#3B82F6" />
          </View>
          <View className="flex-1">
            <Text
              numberOfLines={1}
              ellipsizeMode="middle"
              className="text-sm font-medium text-gray-900 dark:text-gray-100"
            >
              {email}
            </Text>
            <Text className="text-[13px] text-gray-500 dark:text-gray-400">Connected</Text>
          </View>
          <TouchableOpacity
            onPress={handleDisconnect}
            accessibilityRole="button"
            className="min-h-11 justify-center pl-2"
          >
            <Text className="text-sm font-semibold text-red-600 dark:text-red-400">Disconnect</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View className="border-t border-gray-100 dark:border-gray-800" />

      <DriveBackupList
        backups={backups}
        isLoading={isLoading}
        loadError={loadError}
        busy={busy}
        onReload={reload}
        onRestore={restore}
        onDelete={remove}
      />

      <OldBackupsHelp />
    </View>
  );
}
