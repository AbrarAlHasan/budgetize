import * as DocumentPicker from "expo-document-picker";
import { Directory, File } from "expo-file-system";
import * as LegacyFileSystem from "expo-file-system/legacy";

import { BackupError } from "@/services/backup/core/errors";
import { decodeBackup, hasBackupHeader } from "@/services/backup/core/format";
import type { LoadedBackup } from "@/services/backup/core/types";
import { loadLegacyZip } from "@/services/backup/legacy-reader";
import { createWorkDirectory, removeQuietly, sha256 } from "@/services/backup/platform";

/** Zip files start with "PK". */
function isZip(bytes: Uint8Array): boolean {
  return bytes[0] === 0x50 && bytes[1] === 0x4b;
}

async function copyIntoDirectory(sourceUri: string, directory: Directory): Promise<File> {
  const destination = new File(directory, "incoming-backup");
  try {
    await new File(sourceUri).copy(destination);
  } catch {
    // content:// sources on some Android devices only work with the legacy API.
    await LegacyFileSystem.copyAsync({ from: sourceUri, to: destination.uri });
  }
  return destination;
}

/**
 * Loads and validates a backup of either kind. The file's contents decide the
 * reader, not its name.
 */
export async function loadBackupFile(uri: string): Promise<LoadedBackup> {
  const work = createWorkDirectory();
  try {
    const file = await copyIntoDirectory(uri, work);
    const bytes = await file.bytes();
    if (hasBackupHeader(bytes)) {
      return await decodeBackup(bytes, sha256);
    }
    if (isZip(bytes)) {
      return await loadLegacyZip(file, work);
    }
    throw new BackupError("not_a_backup", "This file is not a Budgetize backup.");
  } finally {
    removeQuietly(work);
  }
}

/** Returns null if the user cancels. All types are allowed: .budgetize has no system type. */
export async function pickBackupUri(): Promise<string | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: "*/*",
    copyToCacheDirectory: true,
  });
  return result.canceled ? null : (result.assets?.[0]?.uri ?? null);
}
