import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { runMigrations } from "../../db/migrations/runner.ts";
import { decrypt, encrypt } from "../../services/encryption.ts";
import { accountBalance, openingBalanceText, parseOpeningBalance } from "../../utils/account-balance.ts";
import { encryptValue, hexToKey, tryDecryptValue } from "../../services/backup/core/cipher.ts";
import {
  assertAllTablesKnown,
  decodeTables,
  encryptTables,
  readTables,
} from "../../services/backup/core/codec.ts";
import { BackupError } from "../../services/backup/core/errors.ts";
import { decodeBackup, encodeBackup, sumTransactions } from "../../services/backup/core/format.ts";
import { replaceAllData } from "../../services/backup/core/import.ts";
import { readLegacyBackup, type LegacyFiles } from "../../services/backup/core/legacy.ts";
import { SCHEMA_VERSION, TABLES } from "../../services/backup/core/registry.ts";
import { selectBackupsToDelete } from "../../services/backup/core/retention.ts";
import type { LoadedBackup, PortableTables } from "../../services/backup/core/types.ts";
import { getRandomBytes } from "../support/stubs/expo-crypto.ts";
import * as SecureStore from "../support/stubs/expo-secure-store.ts";
import { TestDatabase, sha256 } from "../support/db.ts";

const SETTINGS = {
  appSettings: { currency: "INR", defaultTagIds: [1] },
  notificationPreferences: { reminder: { enabled: true, frequency: 2 } },
};

async function deviceKeyHex(): Promise<string> {
  await encrypt("make sure the device key exists");
  return (await SecureStore.getItemAsync("budgetize_encryption_key"))!;
}

async function deviceKey(): Promise<Uint8Array> {
  return hexToKey(await deviceKeyHex())!;
}

async function newDatabase(): Promise<TestDatabase> {
  const db = new TestDatabase();
  await runMigrations(db as never);
  return db;
}

/** Realistic data, including the awkward cases found in the app's history. */
async function seed(db: TestDatabase, transactions = 40): Promise<void> {
  const now = "2026-01-02T03:04:05.000Z";
  await db.runAsync(
    "INSERT INTO accounts (id, name, type, bank_name, credit_limit, currency, created_at, updated_at) VALUES (?, ?, 'credit', ?, ?, 'INR', ?, ?)",
    [1, await encrypt("HDFC ₹ Card"), await encrypt("HDFC"), await encrypt("150000"), now, now],
  );
  await db.runAsync("UPDATE accounts SET opening_balance = ? WHERE id = 1", [await encrypt("-2500.5")]);
  // Soft-deleted rows that migration 003 skipped and so stayed plain.
  await db.runAsync(
    "INSERT INTO accounts (id, name, type, credit_limit, created_at, updated_at, deleted_at) VALUES (2, 'Food', 'debit', 2500.5, ?, ?, ?)",
    [now, now, now],
  );
  await db.runAsync("INSERT INTO tags (id, name) VALUES (1, ?)", [await encrypt("Work")]);
  await db.runAsync("INSERT INTO tags (id, name, deleted_at) VALUES (2, 'Entertainment', ?)", [now]);
  // The same plain name twice is allowed because the ciphertext differs.
  await db.runAsync("INSERT INTO categories (id, name) VALUES (100, ?)", [await encrypt("Travel")]);
  await db.runAsync("INSERT INTO categories (id, name) VALUES (101, ?)", [await encrypt("Travel")]);
  for (let i = 1; i <= transactions; i++) {
    await db.runAsync(
      "INSERT INTO transactions (id, account_id, category_id, amount, type, date, note, payment_mode) VALUES (?, 1, 100, ?, ?, '2026-01-02', ?, ?)",
      [
        i,
        await encrypt(String(i + 0.25)),
        i % 3 === 0 ? "income" : "expense",
        i % 2 === 0 ? await encrypt(`चाय ☕ ${"long ".repeat(i % 7)}`) : null,
        i % 5 === 0 ? "" : null,
      ],
    );
  }
  await db.runAsync("INSERT INTO transaction_tags VALUES (1, 1)");
  // An orphan, which must survive rather than be dropped.
  await db.runAsync("INSERT INTO transaction_tags VALUES (99999, 1)");
  await db.runAsync(
    "INSERT INTO exchanges (id, person_name, amount, type, date) VALUES (1, ?, ?, 'lent', '2026-01-02')",
    [await encrypt("Asha"), await encrypt("500")],
  );
  await db.runAsync(
    "INSERT INTO exchange_installments (id, exchange_id, amount, payment_date) VALUES (1, 1, ?, '2026-01-03')",
    [await encrypt("100")],
  );
  await db.runAsync(
    "INSERT INTO exchange_reminders (id, exchange_id, reminder_type, reminder_date, notification_id) VALUES (1, 1, 'overdue', '2027-01-01', 'old-phone')",
  );
  await db.runAsync(
    "INSERT INTO upi_preferences (id, upi_id, category_id, note, tag_ids) VALUES (1, 'a@upi', 100, 'plain note', '[1]')",
  );
}

async function snapshot(db: TestDatabase, key: Uint8Array): Promise<PortableTables> {
  return decodeTables(await readTables(db), { kind: "encrypted", key }).tables;
}

async function makeFile(db: TestDatabase) {
  const decoded = decodeTables(await readTables(db), { kind: "encrypted", key: await deviceKey() });
  return encodeBackup(
    { ...decoded, settings: SETTINGS, appVersion: "test", platform: "test", createdAt: "2026-01-02" },
    sha256,
  );
}

async function restore(db: TestDatabase, backup: LoadedBackup, key: Uint8Array): Promise<void> {
  const rows = encryptTables(backup.tables, key, getRandomBytes);
  await db.transaction(() => replaceAllData(db, rows, backup.tables, decrypt));
}

function withoutNotificationIds(tables: PortableTables): PortableTables {
  return {
    ...tables,
    exchange_reminders: tables.exchange_reminders.map((r) => ({ ...r, notification_id: null })),
  };
}

const hasCode = (code: string) => (error: unknown) =>
  error instanceof BackupError && error.code === code;

test("registry matches the schema the real migrations create", async () => {
  await assertAllTablesKnown(await newDatabase());
  const runner = readFileSync(new URL("../../db/migrations/runner.ts", import.meta.url), "utf8");
  const versions = [...runner.matchAll(/(?:version: |VALUES \(\?, \?\)",\s*\[)(\d+)/g)].map((m) => Number(m[1]));
  assert.equal(Math.max(...versions), SCHEMA_VERSION);
});

test("upgrading adds the opening balance without touching existing accounts", async () => {
  const db = await newDatabase();
  await db.execAsync("ALTER TABLE accounts DROP COLUMN opening_balance");
  await db.execAsync("DELETE FROM schema_migrations WHERE version = 11");
  await db.runAsync("INSERT INTO accounts (id, name, type, credit_limit) VALUES (1, 'x', 'debit', 'y')");
  const before = await db.getAllAsync<object>("SELECT * FROM accounts");

  await runMigrations(db as never);
  await runMigrations(db as never);

  assert.deepEqual(
    await db.getAllAsync("SELECT * FROM accounts"),
    before.map((row) => ({ ...row, opening_balance: null })),
  );
});

test("opening balance is part of the account balance", () => {
  assert.equal(accountBalance(50000, 30000, 45000), 35000);
  assert.equal(accountBalance(null, 30000, 45000), -15000);
  assert.equal(accountBalance(0.1, 0.2, 0.3), 0);
  // A credit card asks for the amount owed and stores it as negative.
  assert.equal(parseOpeningBalance("1500.5", "credit"), -1500.5);
  assert.equal(openingBalanceText(-1500.5, "credit"), "1500.5");
  assert.equal(parseOpeningBalance("-200", "debit"), -200);
  assert.equal(parseOpeningBalance("0", "credit"), 0);
  for (const empty of ["", "-", "."]) {
    assert.equal(parseOpeningBalance(empty, "debit"), null);
  }
});

test("an unregistered table blocks the backup", async () => {
  const db = await newDatabase();
  await db.execAsync("CREATE TABLE budgets (id INTEGER)");
  await assert.rejects(assertAllTablesKnown(db), hasCode("unknown_table"));
});

test("backup cipher agrees with the app's encryption service", async () => {
  const key = await deviceKey();
  for (const text of ["12.5", "चाय ☕", "x".repeat(5000), "﻿bom"]) {
    assert.equal(tryDecryptValue(await encrypt(text), key), text);
    assert.equal(await decrypt(encryptValue(text, key, getRandomBytes(16))), text.replace(/^﻿/, ""));
  }
  for (const plain of ["Food", "Entertainment", "Medicine", "1500", "TransportTransportTransport!"]) {
    assert.equal(tryDecryptValue(plain, key), null, plain);
  }
});

test("export, restore into another phone, export again gives the same data", async () => {
  const source = await newDatabase();
  await seed(source);
  const { bytes, manifest } = await makeFile(source);
  const before = await snapshot(source, await deviceKey());

  const target = await newDatabase();
  const otherKey = await deviceKey();
  await restore(target, await decodeBackup(bytes, sha256), otherKey);
  const after = await snapshot(target, otherKey);

  assert.deepEqual(after, withoutNotificationIds(before));
  assert.deepEqual(sumTransactions(after), manifest.totals);
  assert.equal(manifest.counts.transactions, 40);
  // Plain soft-deleted values are written back exactly as they were.
  const rows = await target.getAllAsync("SELECT name, credit_limit FROM accounts WHERE id = 2");
  assert.deepEqual(rows, [{ name: "Food", credit_limit: 2500.5 }]);
});

test("restore re-encrypts with a different key", async () => {
  const source = await newDatabase();
  await seed(source, 5);
  const loaded = await decodeBackup((await makeFile(source)).bytes, sha256);
  const otherKey = hexToKey("ab".repeat(32))!;
  const rows = encryptTables(loaded.tables, otherKey, getRandomBytes);
  assert.equal(tryDecryptValue(String(rows.transactions[0].amount), otherKey), "1.25");
});

test("damaged, foreign and newer files are rejected", async () => {
  const db = await newDatabase();
  await seed(db, 5);
  const { bytes } = await makeFile(db);

  await assert.rejects(decodeBackup(new TextEncoder().encode("PK not ours"), sha256), hasCode("not_a_backup"));
  await assert.rejects(decodeBackup(bytes.subarray(0, bytes.length - 20), sha256), hasCode("corrupt"));
  const flipped = bytes.slice();
  flipped[Math.floor(bytes.length / 2)] ^= 0xff;
  await assert.rejects(decodeBackup(flipped, sha256), hasCode("corrupt"));
  await assert.rejects(decodeBackup(bytes, async () => "different"), hasCode("corrupt"));
  const newer = bytes.slice();
  newer[5] = 9;
  await assert.rejects(decodeBackup(newer, sha256), hasCode("newer_version"));
});

test("a wrong key stops the backup instead of producing garbage", async () => {
  const db = await newDatabase();
  await seed(db);
  const raw = await readTables(db);
  assert.throws(
    () => decodeTables(raw, { kind: "encrypted", key: hexToKey("cd".repeat(32))! }),
    hasCode("unreadable_data"),
  );
});

test("a failure part way through leaves current data untouched", async () => {
  const key = await deviceKey();
  const target = await newDatabase();
  await seed(target, 7);
  const before = await snapshot(target, key);

  const source = await newDatabase();
  await seed(source, 20);
  const loaded = await decodeBackup((await makeFile(source)).bytes, sha256);
  const broken: LoadedBackup = structuredClone(loaded);
  broken.tables.upi_preferences.push({ ...broken.tables.upi_preferences[0] });
  await assert.rejects(restore(target, broken, key));
  assert.deepEqual(await snapshot(target, key), before);

  const unknown: LoadedBackup = structuredClone(loaded);
  unknown.tables.transactions[3].mystery = "value";
  await assert.rejects(restore(target, unknown, key), hasCode("unknown_column"));
  assert.deepEqual(await snapshot(target, key), before);

  // Verification catches data that would not read back, before commit.
  const rows = encryptTables(loaded.tables, hexToKey("ef".repeat(32))!, getRandomBytes);
  await assert.rejects(
    target.transaction(() => replaceAllData(target, rows, loaded.tables, decrypt)),
  );
  assert.deepEqual(await snapshot(target, key), before);
});

async function legacyFiles(overrides: Partial<LegacyFiles> = {}): Promise<LegacyFiles> {
  return {
    keyHex: await deviceKeyHex(),
    appSettings: JSON.stringify({ state: { settings: SETTINGS.appSettings }, version: 0 }),
    notificationPreferences: JSON.stringify(SETTINGS.notificationPreferences),
    createdAt: "2025-12-31",
    ...overrides,
  };
}

test("an old zip database restores, in both stored settings shapes", async () => {
  const old = await newDatabase();
  await seed(old);
  const loaded = await readLegacyBackup(old, await legacyFiles());
  assert.deepEqual(loaded.settings, SETTINGS);

  const target = await newDatabase();
  const key = await deviceKey();
  await restore(target, loaded, key);
  assert.deepEqual(await snapshot(target, key), withoutNotificationIds(await snapshot(old, key)));
});

test("an early backup, before encryption, currency and exchanges, restores", async () => {
  const old = new TestDatabase();
  await old.execAsync(`
    CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT);
    INSERT INTO schema_migrations VALUES (1, 'a'), (2, 'b');
    CREATE TABLE accounts (id INTEGER PRIMARY KEY, name TEXT, type TEXT, credit_limit REAL, deleted_at TEXT);
    CREATE TABLE categories (id INTEGER PRIMARY KEY, name TEXT);
    CREATE TABLE tags (id INTEGER PRIMARY KEY, name TEXT);
    CREATE TABLE transactions (id INTEGER PRIMARY KEY, account_id INTEGER, amount TEXT, type TEXT, date TEXT, note TEXT, payment_mode TEXT);
    CREATE TABLE transaction_tags (transaction_id INTEGER, tag_id INTEGER);
    INSERT INTO accounts VALUES (1, 'Cash', 'debit', 100, NULL);
    INSERT INTO categories VALUES (1, 'Food');
    INSERT INTO transactions VALUES (1, 1, '42.5', 'expense', '2025-01-01', 'lunch', 'cash');
  `);
  const loaded = await readLegacyBackup(old, await legacyFiles({ keyHex: null }));
  const target = await newDatabase();
  await seed(target, 3);
  const key = await deviceKey();
  await restore(target, loaded, key);

  const after = await snapshot(target, key);
  assert.equal(after.accounts[0].name, "Cash");
  assert.equal(after.accounts[0].currency, "INR");
  assert.equal(after.accounts[0].credit_limit, "100");
  assert.equal(after.accounts[0].opening_balance, null);
  assert.equal(after.transactions[0].amount, "42.5");
  assert.equal(after.transactions[0].note, "lunch");
  assert.equal(after.exchanges.length, 0);
});

test("damaged, empty, keyless and newer old backups are refused", async () => {
  const files = await legacyFiles();
  await assert.rejects(readLegacyBackup(new TestDatabase(), files), hasCode("corrupt"));
  const db = await newDatabase();
  await seed(db, 5);
  await assert.rejects(readLegacyBackup(db, { ...files, keyHex: null }), hasCode("unreadable_data"));
  await assert.rejects(readLegacyBackup(db, { ...files, keyHex: "12".repeat(32) }), hasCode("unreadable_data"));
  await db.runAsync("INSERT INTO schema_migrations (version, name) VALUES (99, 'future')");
  await assert.rejects(readLegacyBackup(db, files), hasCode("newer_version"));
});

test("20,000 transactions survive a round trip", async () => {
  const source = await newDatabase();
  await seed(source, 20_000);
  const { bytes } = await makeFile(source);
  const target = await newDatabase();
  const key = await deviceKey();
  const loaded = await decodeBackup(bytes, sha256);
  await restore(target, loaded, key);
  assert.equal((await snapshot(target, key)).transactions.length, 20_000);
  assert.equal(TABLES.length, 15);
});

test("retention keeps the newest five and the fullest backup", () => {
  const make = (day: number, transactions: number) => ({
    id: `d${day}`,
    createdAt: `2026-01-${String(day).padStart(2, "0")}`,
    transactions,
  });
  const normal = [1, 2, 3, 4, 5, 6, 7].map((day) => make(day, day * 10));
  assert.deepEqual(selectBackupsToDelete(normal, "d7"), ["d2", "d1"]);
  // A fresh install uploading small backups never removes the full one.
  const fresh = [make(1, 900), ...[2, 3, 4, 5, 6, 7].map((day) => make(day, 1))];
  assert.deepEqual(selectBackupsToDelete(fresh, "d7"), ["d2"]);
  assert.deepEqual(selectBackupsToDelete(normal.slice(0, 5), "d5"), []);
});
