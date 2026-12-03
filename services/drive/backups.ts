import { File } from "expo-file-system";

import { FILE_EXTENSION } from "@/services/backup/core/format";
import { isMigratedBackup } from "@/services/backup/core/migration";
import { selectBackupsToDelete } from "@/services/backup/core/retention";
import type { LoadedBackup } from "@/services/backup/core/types";
import { createBackupInDirectory } from "@/services/backup/export";
import { createWorkDirectory, removeQuietly } from "@/services/backup/platform";
import { loadBackupFile } from "@/services/backup/source";
import {
  deleteDriveFile,
  downloadDriveFile,
  listDriveFiles,
  uploadDriveFile,
  type DriveFile,
} from "@/services/drive/client";
import { DriveError } from "@/services/drive/errors";
import { logWarn } from "@/utils/logger";

export type { DriveFile };

export async function listDriveBackups(): Promise<DriveFile[]> {
  // Backups moved from the old server keep their original zip format.
  return (await listDriveFiles()).filter(
    (file) => file.name.endsWith(FILE_EXTENSION) || isMigratedBackup(file),
  );
}

async function removeOldBackups(uploadedId: string): Promise<void> {
  const backups = (await listDriveBackups()).map((file) => ({
    id: file.id,
    createdAt: file.createdTime,
    transactions: file.appProperties ? Number(file.appProperties.transactions) : null,
    migrated: isMigratedBackup(file),
  }));
  for (const id of selectBackupsToDelete(backups, uploadedId)) {
    await deleteDriveFile(id);
  }
}

/** Creates, uploads and verifies a backup. Older ones are only removed after that. */
export async function uploadBackupToDrive(): Promise<void> {
  const work = createWorkDirectory();
  try {
    const { file, manifest } = await createBackupInDirectory(work);
    const bytes = await file.bytes();
    const uploaded = await uploadDriveFile(file.name, bytes, {
      transactions: String(manifest.counts.transactions),
    });
    if (Number(uploaded.size) !== bytes.length || uploaded.md5Checksum !== file.md5) {
      await deleteDriveFile(uploaded.id);
      throw new DriveError("verification");
    }
    try {
      await removeOldBackups(uploaded.id);
    } catch (error) {
      logWarn("Backup uploaded, but older backups could not be removed:", error);
    }
  } finally {
    removeQuietly(work);
  }
}

/** Download and validate a backup. Restoring it is a separate, explicit step. */
export async function loadDriveBackup(backup: DriveFile): Promise<LoadedBackup> {
  const work = createWorkDirectory();
  try {
    const bytes = await downloadDriveFile(backup.id);
    const file = new File(work, "drive-backup");
    file.create({ overwrite: true });
    file.write(bytes);
    if (backup.md5Checksum && file.md5 !== backup.md5Checksum) {
      throw new DriveError("verification");
    }
    return await loadBackupFile(file.uri);
  } finally {
    removeQuietly(work);
  }
}

export async function deleteDriveBackup(id: string): Promise<void> {
  await deleteDriveFile(id);
}
