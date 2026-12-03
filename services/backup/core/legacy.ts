import { hexToKey } from "./cipher.ts";
import { decodeTables, listTables, readTables, type ValueSource } from "./codec.ts";
import { BackupError } from "./errors.ts";
import { SCHEMA_VERSION } from "./registry.ts";
import type { BackupSettings, LoadedBackup, SqlReader } from "./types.ts";

/** Migration that encrypted existing values. */
const ENCRYPTION_MIGRATION = 3;

export interface LegacyFiles {
  keyHex: string | null;
  appSettings: string | null;
  notificationPreferences: string | null;
  createdAt: string | null;
}

/**
 * Old backups stored the persisted store ({ state: { settings } }) or, earlier,
 * just the object itself.
 */
function parseStored(text: string | null, field: string): Record<string, unknown> | null {
  if (!text) {
    return null;
  }
  try {
    const parsed = JSON.parse(text);
    const value = parsed?.state ? parsed.state[field] : parsed;
    return typeof value === "object" && value !== null && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

export function parseLegacySettings(files: LegacyFiles): BackupSettings {
  return {
    appSettings: parseStored(files.appSettings, "settings"),
    notificationPreferences: parseStored(files.notificationPreferences, "preferences"),
  };
}

/** Reads rows out of the database inside an old zip backup. Never writes to it. */
export async function readLegacyBackup(
  db: SqlReader,
  files: LegacyFiles,
): Promise<LoadedBackup> {
  const damaged = new BackupError("corrupt", "The database inside this backup is damaged.");
  let versions: number[];
  try {
    const check = await db.getAllAsync<{ integrity_check: string }>("PRAGMA integrity_check", []);
    if (check[0]?.integrity_check !== "ok") {
      throw damaged;
    }
    const tables = await listTables(db);
    if (!["accounts", "transactions", "schema_migrations"].every((t) => tables.includes(t))) {
      throw damaged;
    }
    const rows = await db.getAllAsync<{ version: number }>(
      "SELECT version FROM schema_migrations",
      [],
    );
    versions = rows.map((row) => Number(row.version));
  } catch {
    throw damaged;
  }

  const schemaVersion = Math.max(0, ...versions);
  if (schemaVersion > SCHEMA_VERSION) {
    throw new BackupError(
      "newer_version",
      "This backup was made by a newer version of Budgetize. Please update the app.",
    );
  }

  let source: ValueSource = { kind: "plain" };
  if (versions.includes(ENCRYPTION_MIGRATION)) {
    const key = files.keyHex ? hexToKey(files.keyHex) : null;
    if (!key) {
      throw new BackupError(
        "unreadable_data",
        "This backup has no usable encryption key, so its data cannot be read.",
      );
    }
    source = { kind: "encrypted", key };
  }

  const { tables } = decodeTables(await readTables(db), source);
  return {
    schemaVersion,
    createdAt: files.createdAt,
    tables,
    settings: parseLegacySettings(files),
  };
}
