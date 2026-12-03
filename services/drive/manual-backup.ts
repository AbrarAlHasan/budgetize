import { releaseAutoCloudBackupLock, tryAcquireAutoCloudBackupLock } from "@/services/auto-cloud-backup-lock";
import { BackupBusyError } from "@/services/backup/restore";
import { uploadBackupToDrive } from "@/services/drive/backups";
import { cloudBackupScheduleStorage } from "@/storage/cloud-backup-schedule";
import { formatLocalDateKey } from "@/utils/cloud-backup-schedule";

/** "Back up now": never runs alongside another backup or a restore. */
export async function backUpToDriveNow(): Promise<void> {
  if (!tryAcquireAutoCloudBackupLock()) {
    throw new BackupBusyError();
  }
  try {
    await uploadBackupToDrive();
    cloudBackupScheduleStorage.setLastBackupDate(formatLocalDateKey());
  } finally {
    releaseAutoCloudBackupLock();
  }
}
