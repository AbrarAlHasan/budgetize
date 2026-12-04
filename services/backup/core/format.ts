import { gunzipSync, gzipSync, strFromU8, strToU8 } from "fflate";
import { isRawValue } from "./codec.ts";
import { BackupError } from "./errors.ts";
import { SCHEMA_VERSION, TABLES } from "./registry.ts";
import type {
  BackupManifest,
  BackupSettings,
  BackupTotals,
  LoadedBackup,
  PortableTables,
  Sha256,
} from "./types.ts";

export const FILE_EXTENSION = ".budgetize";
export const FORMAT_VERSION = 2;

const MAGIC = "BDGTZ";
const HEADER_SIZE = MAGIC.length + 1;

export function hasBackupHeader(bytes: Uint8Array): boolean {
  if (bytes.length < HEADER_SIZE) {
    return false;
  }
  return [...MAGIC].every((char, index) => bytes[index] === char.charCodeAt(0));
}

export function countRows(tables: PortableTables): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const { name } of TABLES) {
    counts[name] = tables[name]?.length ?? 0;
  }
  return counts;
}

export function sumTransactions(tables: PortableTables): BackupTotals {
  const totals: BackupTotals = { income: 0, expense: 0 };
  for (const row of tables.transactions ?? []) {
    if (row.deleted_at || isRawValue(row.amount)) {
      continue;
    }
    const amount = Number(row.amount);
    if (!Number.isFinite(amount)) {
      continue;
    }
    if (row.type === "income") {
      totals.income += amount;
    } else if (row.type === "expense") {
      totals.expense += amount;
    }
  }
  return totals;
}

export interface EncodeInput {
  tables: PortableTables;
  settings: BackupSettings;
  rawValues: number;
  appVersion: string;
  platform: string;
  createdAt: string;
}

export async function encodeBackup(
  input: EncodeInput,
  sha256: Sha256,
): Promise<{ bytes: Uint8Array; manifest: BackupManifest }> {
  const payload = JSON.stringify({ tables: input.tables, settings: input.settings });
  const manifest: BackupManifest = {
    format: "budgetize-json",
    formatVersion: FORMAT_VERSION,
    schemaVersion: SCHEMA_VERSION,
    appVersion: input.appVersion,
    platform: input.platform,
    createdAt: input.createdAt,
    counts: countRows(input.tables),
    totals: sumTransactions(input.tables),
    rawValues: input.rawValues,
    payloadSha256: await sha256(payload),
  };
  const body = gzipSync(strToU8(JSON.stringify({ manifest, payload })));
  const bytes = new Uint8Array(HEADER_SIZE + body.length);
  bytes.set(strToU8(MAGIC), 0);
  bytes[MAGIC.length] = FORMAT_VERSION;
  bytes.set(body, HEADER_SIZE);
  return { bytes, manifest };
}

function corrupt(): BackupError {
  return new BackupError("corrupt", "This backup file is damaged or incomplete.");
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Reads and fully validates a .budgetize file. Throws before returning anything doubtful. */
export async function decodeBackup(
  bytes: Uint8Array,
  sha256: Sha256,
): Promise<LoadedBackup & { manifest: BackupManifest }> {
  if (!hasBackupHeader(bytes)) {
    throw new BackupError("not_a_backup", "This is not a Budgetize backup file.");
  }
  const version = bytes[MAGIC.length];
  if (version > FORMAT_VERSION) {
    throw new BackupError(
      "newer_version",
      "This backup was made by a newer version of Budgetize. Please update the app.",
    );
  }
  if (version !== FORMAT_VERSION) {
    throw corrupt();
  }

  let manifest: BackupManifest;
  let payload: string;
  try {
    const parsed = JSON.parse(strFromU8(gunzipSync(bytes.subarray(HEADER_SIZE))));
    manifest = parsed.manifest;
    payload = parsed.payload;
  } catch {
    throw corrupt();
  }
  if (!isObject(manifest) || manifest.format !== "budgetize-json" || typeof payload !== "string") {
    throw corrupt();
  }
  if (!Number.isInteger(manifest.schemaVersion)) {
    throw corrupt();
  }
  if (manifest.schemaVersion > SCHEMA_VERSION) {
    throw new BackupError(
      "newer_version",
      "This backup was made by a newer version of Budgetize. Please update the app.",
    );
  }
  if ((await sha256(payload)) !== manifest.payloadSha256) {
    throw corrupt();
  }

  let tables: PortableTables;
  let settings: BackupSettings;
  try {
    ({ tables, settings } = JSON.parse(payload));
  } catch {
    throw corrupt();
  }
  if (!isObject(tables) || !isObject(settings)) {
    throw corrupt();
  }
  for (const { name, since } of TABLES) {
    if (since && manifest.schemaVersion < since && tables[name] === undefined) {
      tables[name] = [];
      continue;
    }
    const rows = tables[name];
    if (!Array.isArray(rows) || !rows.every(isObject) || rows.length !== manifest.counts?.[name]) {
      throw corrupt();
    }
  }
  const totals = sumTransactions(tables);
  if (totals.income !== manifest.totals?.income || totals.expense !== manifest.totals?.expense) {
    throw corrupt();
  }

  return {
    manifest,
    schemaVersion: manifest.schemaVersion,
    createdAt: manifest.createdAt,
    tables,
    settings,
  };
}
