/** Connects the copy logic in core/migration to the old server and Google Drive. */
import { File } from "expo-file-system";

import { migrateOldBackups, type MigrationResult } from "@/services/backup/core/migration";
import { createWorkDirectory, removeQuietly } from "@/services/backup/platform";
import { loadBackupFile } from "@/services/backup/source";
import { deleteDriveFile, listDriveFiles, uploadDriveFile } from "@/services/drive/client";
import { supabase } from "@/services/supabase/client";
import { downloadBackup, listAllBackups } from "@/services/supabase/storage";
import { serverMigrationStorage } from "@/storage/server-migration";
import { logError } from "@/utils/logger";

const CHECK_TIMEOUT_MS = 20000;

/** The old login no longer works, so the user has to sign in again. */
export class ServerSignInNeeded extends Error {
  constructor() {
    super("Your old sign-in has expired. Sign in again to move your backups.");
    this.name = "ServerSignInNeeded";
  }
}

const COULD_NOT_CHECK =
  "Could not check the old server. Check your internet connection and try again.";

function withTimeout<T>(work: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(COULD_NOT_CHECK)), CHECK_TIMEOUT_MS);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/**
 * The signed-in user, confirmed by the server. Without this an expired login
 * could look like an account with no backups.
 */
async function requireServerUser(): Promise<string> {
  const { data: stored, error: sessionError } = await withTimeout(supabase.auth.getSession());
  if (sessionError?.name === "AuthRetryableFetchError") {
    throw new Error(COULD_NOT_CHECK);
  }
  if (!stored.session) {
    throw new ServerSignInNeeded();
  }
  const { data, error } = await withTimeout(supabase.auth.getUser());
  if (error) {
    logError("Could not confirm the old login:", error);
    if (error.status === 401 || error.status === 403) {
      throw new ServerSignInNeeded();
    }
    throw new Error(COULD_NOT_CHECK);
  }
  if (!data.user) {
    throw new ServerSignInNeeded();
  }
  return data.user.id;
}

async function copyBackups(onProgress: (current: number, total: number) => void) {
  const userId = await requireServerUser();
  const work = createWorkDirectory();
  const writeTemporary = (bytes: Uint8Array) => {
    const file = new File(work, "moving-backup");
    file.create({ overwrite: true });
    file.write(bytes);
    return file;
  };
  try {
    return await migrateOldBackups(
      {
        listOldBackups: async () => {
          const { backups, error } = await listAllBackups(userId);
          if (error) {
            throw new Error(COULD_NOT_CHECK);
          }
          return backups.map((backup) => ({
            id: backup.id,
            name: backup.name,
            createdAt: backup.created_at,
            size: backup.size,
            path: backup.path,
          }));
        },
        listDriveFiles,
        download: async (backup) => {
          const file = new File(work, "server-backup");
          removeQuietly(file);
          const { error } = await downloadBackup(backup.path, file.uri);
          if (error) {
            throw new Error("Could not download a backup. Check your connection and try again.");
          }
          const bytes = await file.bytes();
          return { bytes, md5: file.md5 ?? "" };
        },
        inspect: async (bytes) => {
          const loaded = await loadBackupFile(writeTemporary(bytes).uri);
          return { transactions: loaded.tables.transactions?.length ?? 0 };
        },
        upload: uploadDriveFile,
        removeFromDrive: deleteDriveFile,
      },
      onProgress,
    );
  } finally {
    removeQuietly(work);
  }
}

/** Clears the old login from this phone only. The user's other phones stay signed in. */
async function signOutHere(): Promise<void> {
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) {
    logError("Could not sign out of the old server:", error);
    throw new Error("Your backups are moved, but sign-out did not finish. Please try again.");
  }
}

let running: Promise<MigrationResult> | null = null;

/**
 * Moves every old backup to Drive and then logs out of the old server. Until it
 * succeeds the login is kept and the move stays pending.
 */
export function runServerMigration(
  onProgress: (current: number, total: number) => void,
): Promise<MigrationResult> {
  running ??= (async () => {
    serverMigrationStorage.setPending();
    const result = await copyBackups(onProgress);
    serverMigrationStorage.setBroken(
      result.broken.map(({ path, createdAt }) => ({ path, createdAt })),
    );
    await signOutHere();
    serverMigrationStorage.complete();
    return result;
  })().finally(() => {
    running = null;
  });
  return running;
}
