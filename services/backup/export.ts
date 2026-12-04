import Constants from "expo-constants";
import { Directory, File } from "expo-file-system";
import * as SQLite from "expo-sqlite";
import { Platform } from "react-native";

import { getDatabase } from "@/db/sqlite/db";
import { assertAllTablesKnown, decodeTables, readTables } from "@/services/backup/core/codec";
import { decodeBackup, encodeBackup, FILE_EXTENSION } from "@/services/backup/core/format";
import type { BackupManifest, RawTables } from "@/services/backup/core/types";
import {
  getDeviceKey,
  removeQuietly,
  sha256,
  timestampForFileName,
} from "@/services/backup/platform";
import { useNotificationStore } from "@/store/notification-store";
import { useSettingsStore } from "@/store/settings-store";

export interface CreatedBackup {
  file: File;
  manifest: BackupManifest;
}

/**
 * Copies the database into memory in one native step and reads the copy, so the
 * snapshot is consistent and the app can keep writing while it is read.
 */
async function snapshotTables(): Promise<RawTables> {
  const source = await getDatabase();
  const copy = await SQLite.openDatabaseAsync(":memory:", { useNewConnection: true });
  try {
    await SQLite.backupDatabaseAsync({ sourceDatabase: source, destDatabase: copy });
    await assertAllTablesKnown(copy);
    return await readTables(copy);
  } finally {
    await copy.closeAsync();
  }
}

/** True when there is nothing worth backing up, as on a fresh install. */
export async function isDatabaseEmpty(): Promise<boolean> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ total: number }>(
    `SELECT (SELECT COUNT(*) FROM accounts)
          + (SELECT COUNT(*) FROM transactions)
          + (SELECT COUNT(*) FROM exchanges)
          + (SELECT COUNT(*) FROM split_groups) AS total`,
  );
  return !row || row.total === 0;
}

/** Writes a .budgetize file into the folder and reads it back to prove it is good. */
export async function createBackupInDirectory(directory: Directory): Promise<CreatedBackup> {
  const decoded = decodeTables(await snapshotTables(), {
    kind: "encrypted",
    key: await getDeviceKey(),
  });
  const createdAt = new Date();
  const { bytes, manifest } = await encodeBackup(
    {
      ...decoded,
      settings: {
        appSettings: { ...useSettingsStore.getState().settings },
        notificationPreferences: { ...useNotificationStore.getState().preferences },
      },
      appVersion: Constants.expoConfig?.version ?? "unknown",
      platform: Platform.OS,
      createdAt: createdAt.toISOString(),
    },
    sha256,
  );

  const file = new File(directory, `budgetize-${timestampForFileName(createdAt)}${FILE_EXTENSION}`);
  try {
    file.create({ overwrite: true });
    file.write(bytes);
    await decodeBackup(await file.bytes(), sha256);
  } catch (error) {
    removeQuietly(file);
    throw error;
  }
  return { file, manifest };
}
