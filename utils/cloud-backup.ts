/**
 * The old Supabase cloud backup. No screen uses this now: backups are moved to
 * Google Drive by services/server-migration. Kept for a few releases.
 */
import { File } from "expo-file-system";

import type { LoadedBackup } from "@/services/backup/core/types";
import { createWorkDirectory, removeQuietly } from "@/services/backup/platform";
import { loadBackupFile } from "@/services/backup/source";
import { CloudBackup, deleteBackup, downloadBackup, listBackups } from "@/services/supabase/storage";

/** Get list of cloud backups */
export async function getCloudBackups(userId: string): Promise<{ backups: CloudBackup[]; error: Error | null }> {
  return listBackups(userId);
}

/** Download and validate a cloud backup. Restoring it is a separate, explicit step. */
export async function loadCloudBackup(backupPath: string): Promise<LoadedBackup> {
  const work = createWorkDirectory();
  try {
    const file = new File(work, "cloud-backup.zip");
    const { error } = await downloadBackup(backupPath, file.uri);
    if (error) {
      throw new Error("Could not download the backup. Check your connection and try again.");
    }
    return await loadBackupFile(file.uri);
  } finally {
    removeQuietly(work);
  }
}

/** Delete cloud backup */
export async function deleteCloudBackup(backupPath: string): Promise<{ error: Error | null }> {
  return deleteBackup(backupPath);
}
