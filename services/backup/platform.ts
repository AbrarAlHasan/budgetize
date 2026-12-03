import * as Crypto from "expo-crypto";
import { Directory, Paths } from "expo-file-system";

import { hexToKey } from "@/services/backup/core/cipher";
import { BackupError } from "@/services/backup/core/errors";
import { getDeviceKeyHex } from "@/services/encryption";
import { logWarn } from "@/utils/logger";

const WORK_DIRECTORY = "budgetize-work";
/** Work folders older than this are leftovers from a share or an interrupted run. */
const STALE_AFTER_MS = 60 * 60 * 1000;

export function sha256(text: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, text);
}

export function randomBytes(length: number): Uint8Array {
  return Crypto.getRandomBytes(length);
}

export async function getDeviceKey(): Promise<Uint8Array> {
  const key = hexToKey(await getDeviceKeyHex());
  if (!key) {
    throw new BackupError("unreadable_data", "This phone's encryption key is not usable.");
  }
  return key;
}

export function timestampForFileName(date: Date = new Date()): string {
  return date.toISOString().replace("T", "-").replace(/:/g, "-").replace(/\.\d{3}Z$/, "");
}

export function removeQuietly(entry: { exists: boolean; delete(): void } | null): void {
  try {
    if (entry?.exists) {
      entry.delete();
    }
  } catch (error) {
    logWarn("Could not remove temporary backup files:", error);
  }
}

function removeStaleWork(root: Directory): void {
  try {
    for (const entry of root.list()) {
      const startedAt = Number(entry.name.split("-")[0]);
      if (!Number.isFinite(startedAt) || Date.now() - startedAt > STALE_AFTER_MS) {
        removeQuietly(entry);
      }
    }
  } catch (error) {
    logWarn("Could not clean old backup work folders:", error);
  }
}

/** A new empty folder in the cache for one backup or restore. */
export function createWorkDirectory(): Directory {
  const root = new Directory(Paths.cache, WORK_DIRECTORY);
  root.create({ intermediates: true, idempotent: true });
  removeStaleWork(root);
  const directory = new Directory(
    root,
    `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );
  directory.create({ intermediates: true });
  return directory;
}
