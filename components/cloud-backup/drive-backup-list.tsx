import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";

import { BackupRow } from "@/components/cloud-backup/backup-row";
import {
  formatBackupDetail,
  formatBackupMoment,
  MIGRATED_NOTE,
} from "@/components/cloud-backup/drive-format";
import type { BusyBackup } from "@/components/cloud-backup/use-drive-backups";
import { backupDate, isMigratedBackup } from "@/services/backup/core/migration";
import { BACKUPS_TO_KEEP } from "@/services/backup/core/retention";
import type { DriveFile } from "@/services/drive/backups";

interface DriveBackupListProps {
  backups: DriveFile[] | null;
  isLoading: boolean;
  loadError: string | null;
  busy: BusyBackup | null;
  onReload: () => void;
  onRestore: (file: DriveFile) => void;
  onDelete: (file: DriveFile) => void;
}

export function DriveBackupList({
  backups,
  isLoading,
  loadError,
  busy,
  onReload,
  onRestore,
  onDelete,
}: DriveBackupListProps) {
  return (
    <View className="px-5 pb-4">
      <View className="flex-row items-center justify-between pt-2">
        <Text
          accessibilityRole="header"
          className="flex-1 text-base font-semibold text-gray-900 dark:text-gray-100"
        >
          Saved backups
        </Text>
        <TouchableOpacity
          onPress={onReload}
          disabled={isLoading}
          accessibilityRole="button"
          accessibilityLabel="Refresh backups"
          accessibilityState={{ busy: isLoading }}
          className="h-11 w-11 items-end justify-center"
        >
          {isLoading ? (
            <ActivityIndicator size="small" color="#3B82F6" />
          ) : (
            <Ionicons name="refresh" size={20} color="#3B82F6" />
          )}
        </TouchableOpacity>
      </View>

      {loadError ? (
        <View className="rounded-xl bg-red-50 dark:bg-red-950 p-3">
          <Text className="text-sm text-red-700 dark:text-red-300">{loadError}</Text>
          <TouchableOpacity
            onPress={onReload}
            accessibilityRole="button"
            className="min-h-11 justify-center self-start"
          >
            <Text className="text-sm font-semibold text-red-700 dark:text-red-300">Try again</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {!loadError && backups?.length === 0 ? (
        <Text className="py-3 text-sm text-gray-500 dark:text-gray-400">
          No backups in your Drive yet.
        </Text>
      ) : null}

      {backups?.map((file, index) => (
        <BackupRow
          key={file.id}
          moment={formatBackupMoment(backupDate(file))}
          detail={formatBackupDetail(file)}
          note={isMigratedBackup(file) ? MIGRATED_NOTE : undefined}
          isLatest={index === 0}
          showDivider={index > 0}
          action={busy?.id === file.id ? busy.action : null}
          disabled={busy !== null}
          onRestore={() => onRestore(file)}
          onDelete={() => onDelete(file)}
        />
      ))}

      {backups && backups.length > 0 ? (
        <Text className="pt-2 text-xs leading-4 text-gray-500 dark:text-gray-400">
          Keeps your {BACKUPS_TO_KEEP} newest backups, plus the one with the most transactions.
          {backups.some(isMigratedBackup) ? " Moved backups are not removed automatically." : ""}
        </Text>
      ) : null}
    </View>
  );
}
