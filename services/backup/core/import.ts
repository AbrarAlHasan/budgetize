import { isRawValue } from "./codec.ts";
import { BackupError } from "./errors.ts";
import { TABLES } from "./registry.ts";
import type {
  PortableTables,
  RawTables,
  Row,
  SqlStatement,
  SqlValue,
  SqlWriter,
} from "./types.ts";

/** How many rows per table are read back and decrypted before committing. */
const SAMPLE_SIZE = 25;

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

async function columnsOf(db: SqlWriter, table: string): Promise<Set<string>> {
  const info = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`, []);
  return new Set(info.map((column) => column.name));
}

async function insertRows(db: SqlWriter, table: string, rows: Row[]): Promise<void> {
  const columns = await columnsOf(db, table);
  const statements = new Map<string, SqlStatement>();
  try {
    for (const row of rows) {
      const names: string[] = [];
      const values: SqlValue[] = [];
      for (const [name, value] of Object.entries(row)) {
        if (!columns.has(name) || !IDENTIFIER.test(name)) {
          if (value === null) {
            continue;
          }
          throw new BackupError(
            "unknown_column",
            `The backup has data this version cannot store (${table}). Please update the app.`,
          );
        }
        names.push(name);
        // Notification ids belong to the phone that scheduled them.
        values.push(table === "exchange_reminders" && name === "notification_id" ? null : value);
      }
      // Columns the backup does not have are left out so they take their defaults.
      const signature = names.join(",");
      let statement = statements.get(signature);
      if (!statement) {
        statement = await db.prepareAsync(
          `INSERT INTO ${table} (${signature}) VALUES (${names.map(() => "?").join(",")})`,
        );
        statements.set(signature, statement);
      }
      await statement.executeAsync(values);
    }
  } finally {
    for (const statement of statements.values()) {
      await statement.finalizeAsync();
    }
  }
}

function verificationFailed(table: string): BackupError {
  return new BackupError(
    "verification_failed",
    `The restored data did not match the backup (${table}). Nothing was changed.`,
  );
}

async function verifyTable(
  db: SqlWriter,
  table: string,
  encryptedColumns: string[],
  expected: PortableTables[string],
  decrypt: (value: string) => Promise<string>,
): Promise<void> {
  const [{ total }] = await db.getAllAsync<{ total: number }>(
    `SELECT COUNT(*) AS total FROM ${table}`,
    [],
  );
  if (total !== expected.length) {
    throw verificationFailed(table);
  }
  if (encryptedColumns.length === 0) {
    return;
  }
  const step = Math.max(1, Math.floor(expected.length / SAMPLE_SIZE));
  for (let index = 0; index < expected.length; index += step) {
    const row = expected[index];
    const [stored] = await db.getAllAsync<Row>(`SELECT * FROM ${table} WHERE id = ?`, [
      row.id as number,
    ]);
    if (!stored) {
      throw verificationFailed(table);
    }
    for (const column of encryptedColumns) {
      const want = row[column];
      if (typeof want !== "string" || want === "") {
        continue;
      }
      if (isRawValue(want) || (await decrypt(String(stored[column]))) !== want) {
        throw verificationFailed(table);
      }
    }
  }
}

/**
 * Replaces all user data. MUST run inside a transaction: any throw leaves the
 * caller to roll back, which keeps the previous data intact.
 */
export async function replaceAllData(
  db: SqlWriter,
  rows: RawTables,
  expected: PortableTables,
  decrypt: (value: string) => Promise<string>,
): Promise<void> {
  for (const { name } of [...TABLES].reverse()) {
    await db.runAsync(`DELETE FROM ${name}`, []);
  }
  for (const { name } of TABLES) {
    await insertRows(db, name, rows[name] ?? []);
  }
  for (const spec of TABLES) {
    await verifyTable(db, spec.name, Object.keys(spec.encrypted), expected[spec.name] ?? [], decrypt);
  }
}
