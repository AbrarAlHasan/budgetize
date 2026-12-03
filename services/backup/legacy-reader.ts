import { Directory, File } from "expo-file-system";
import * as SQLite from "expo-sqlite";
import { unzip } from "react-native-zip-archive";

import { BackupError } from "@/services/backup/core/errors";
import { readLegacyBackup } from "@/services/backup/core/legacy";
import type { LoadedBackup } from "@/services/backup/core/types";

const DATABASE_NAME = "database.sqlite";

function readText(directory: Directory, name: string): string | null {
  const file = new File(directory, name);
  return file.exists ? file.textSync() : null;
}

function readCreatedAt(directory: Directory): string | null {
  try {
    return JSON.parse(readText(directory, "metadata.json") ?? "{}").createdAt ?? null;
  } catch {
    return null;
  }
}

/**
 * Reads an old zip backup (local or Supabase). Its database is opened as a
 * separate temporary file and never becomes the app's database. The zip's MMKV
 * folder is deliberately ignored.
 */
export async function loadLegacyZip(zip: File, workDirectory: Directory): Promise<LoadedBackup> {
  const extracted = new Directory(workDirectory, "legacy");
  extracted.create({ intermediates: true });
  try {
    await unzip(zip.uri, extracted.uri);
  } catch {
    throw new BackupError("corrupt", "This backup file is damaged or is not a Budgetize backup.");
  }
  if (!new File(extracted, DATABASE_NAME).exists) {
    throw new BackupError("not_a_backup", "This file is not a Budgetize backup.");
  }

  const database = await SQLite.openDatabaseAsync(
    DATABASE_NAME,
    { useNewConnection: true },
    extracted.uri,
  );
  try {
    return await readLegacyBackup(database, {
      keyHex: readText(extracted, "encryption_key.txt"),
      appSettings: readText(extracted, "app_settings.txt"),
      notificationPreferences: readText(extracted, "notification_preferences.txt"),
      createdAt: readCreatedAt(extracted),
    });
  } finally {
    await database.closeAsync();
  }
}
