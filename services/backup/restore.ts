import { queryClient } from "@/hooks/use-query-client";
import { getDatabase } from "@/db/sqlite/db";
import { releaseAutoCloudBackupLock, tryAcquireAutoCloudBackupLock } from "@/services/auto-cloud-backup-lock";
import { encryptTables } from "@/services/backup/core/codec";
import { replaceAllData } from "@/services/backup/core/import";
import type { LoadedBackup, RawTables } from "@/services/backup/core/types";
import { getDeviceKey, randomBytes } from "@/services/backup/platform";
import { finishRestore } from "@/services/backup/post-restore";
import { clearEncryptionKeyCache, decrypt } from "@/services/encryption";
import { useRestoreStore } from "@/store/restore-store";
import { log, logWarn } from "@/utils/logger";

const ATTEMPTS = 3;
const RETRY_DELAY_MS = 700;

export class BackupBusyError extends Error {
  constructor() {
    super("A backup or restore is already running. Please try again in a moment.");
    this.name = "BackupBusyError";
  }
}

function isDatabaseBusy(error: unknown): boolean {
  return /locked|busy/i.test(error instanceof Error ? error.message : String(error));
}

/**
 * One transaction on its own connection: either every table is replaced or
 * nothing changes. The database file itself is never touched.
 */
async function writeRows(rows: RawTables, backup: LoadedBackup): Promise<void> {
  const db = await getDatabase();
  for (let attempt = 1; ; attempt++) {
    try {
      await db.withExclusiveTransactionAsync(async (transaction) => {
        await replaceAllData(transaction, rows, backup.tables, decrypt);
      });
      return;
    } catch (error) {
      if (attempt >= ATTEMPTS || !isDatabaseBusy(error)) {
        throw error;
      }
      logWarn("Database busy, retrying restore");
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS * attempt));
    }
  }
}

/** The only way backup data enters the app, whatever file it came from. */
export async function restoreBackup(backup: LoadedBackup): Promise<void> {
  if (!tryAcquireAutoCloudBackupLock()) {
    throw new BackupBusyError();
  }
  const { setRestoring } = useRestoreStore.getState();
  setRestoring(true);
  try {
    // Make sure reads after the restore use the key that is stored now.
    clearEncryptionKeyCache();
    const rows = encryptTables(backup.tables, await getDeviceKey(), randomBytes);

    await queryClient.cancelQueries();
    await writeRows(rows, backup);
    log("Restore committed");
    await finishRestore(backup.settings);
  } finally {
    setRestoring(false);
    releaseAutoCloudBackupLock();
  }
}
