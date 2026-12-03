import { IV_SIZE, encryptValue, tryDecryptValue } from "./cipher.ts";
import { BackupError } from "./errors.ts";
import { IGNORED_TABLES, TABLES, type EncryptedKind } from "./registry.ts";
import type {
  PortableTables,
  PortableValue,
  RandomBytes,
  RawTables,
  RawValue,
  Row,
  SqlReader,
  SqlValue,
} from "./types.ts";

/** Above this share of unreadable live values, the key is assumed to be wrong. */
const MAX_UNREADABLE_SHARE = 0.01;

export type ValueSource =
  | { kind: "encrypted"; key: Uint8Array }
  /** Backups made before migration 003, whose values were never encrypted. */
  | { kind: "plain" };

export interface DecodeResult {
  tables: PortableTables;
  rawValues: number;
}

export function isRawValue(value: unknown): value is RawValue {
  return typeof value === "object" && value !== null && "$raw" in value;
}

export async function listTables(db: SqlReader): Promise<string[]> {
  const rows = await db.getAllAsync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table'",
    [],
  );
  return rows.map((row) => row.name).filter((name) => !name.startsWith("sqlite_"));
}

/** Refuses to continue if the database holds data a backup would silently leave out. */
export async function assertAllTablesKnown(db: SqlReader): Promise<void> {
  const known = new Set([...TABLES.map((t) => t.name), ...IGNORED_TABLES]);
  const unknown = (await listTables(db)).filter((name) => !known.has(name));
  if (unknown.length > 0) {
    throw new BackupError(
      "unknown_table",
      `Backup does not know about these tables: ${unknown.join(", ")}`,
    );
  }
}

/** Reads every registered table that exists. Missing tables come back empty. */
export async function readTables(db: SqlReader): Promise<RawTables> {
  const present = new Set(await listTables(db));
  const tables: RawTables = {};
  for (const { name } of TABLES) {
    tables[name] = present.has(name)
      ? await db.getAllAsync<Row>(`SELECT * FROM ${name} ORDER BY rowid`, [])
      : [];
  }
  return tables;
}

function decodeValue(
  value: SqlValue,
  kind: EncryptedKind,
  source: ValueSource,
): { value: PortableValue; readable: boolean } {
  if (value === null || value === "") {
    return { value, readable: true };
  }
  if (source.kind === "plain") {
    return { value: String(value), readable: true };
  }
  if (typeof value === "string") {
    const text = tryDecryptValue(value, source.key);
    const valid =
      text !== null &&
      (kind === "text" || (text.trim() !== "" && Number.isFinite(Number(text))));
    if (valid) {
      return { value: text, readable: true };
    }
  }
  return { value: { $raw: value }, readable: false };
}

export function decodeTables(raw: RawTables, source: ValueSource): DecodeResult {
  const tables: PortableTables = {};
  let rawValues = 0;
  let liveValues = 0;
  let liveUnreadable = 0;

  for (const spec of TABLES) {
    const columns = Object.entries(spec.encrypted);
    tables[spec.name] = (raw[spec.name] ?? []).map((row) => {
      const decoded: Record<string, PortableValue> = { ...row };
      const isLive = !row.deleted_at;
      for (const [column, kind] of columns) {
        if (!(column in row)) {
          continue;
        }
        const result = decodeValue(row[column], kind, source);
        decoded[column] = result.value;
        if (!result.readable) {
          rawValues++;
        }
        if (isLive && row[column] !== null && row[column] !== "") {
          liveValues++;
          if (!result.readable) {
            liveUnreadable++;
          }
        }
      }
      return decoded;
    });
  }

  if (liveUnreadable > liveValues * MAX_UNREADABLE_SHARE) {
    throw new BackupError(
      "unreadable_data",
      `${liveUnreadable} of ${liveValues} protected values could not be read. Nothing was changed.`,
    );
  }

  return { tables, rawValues };
}

/** Turns portable rows back into database rows, encrypted with the given key. */
export function encryptTables(
  tables: PortableTables,
  key: Uint8Array,
  randomBytes: RandomBytes,
): RawTables {
  const result: RawTables = {};
  for (const spec of TABLES) {
    result[spec.name] = (tables[spec.name] ?? []).map((row) => {
      const out: Row = {};
      for (const [column, value] of Object.entries(row)) {
        if (isRawValue(value)) {
          out[column] = value.$raw;
        } else if (column in spec.encrypted && typeof value === "string" && value !== "") {
          out[column] = encryptValue(value, key, randomBytes(IV_SIZE));
        } else {
          out[column] = value;
        }
      }
      return out;
    });
  }
  return result;
}
