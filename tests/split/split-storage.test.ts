import assert from "node:assert/strict";
import { test } from "node:test";
import { gunzipSync, gzipSync, strFromU8, strToU8 } from "fflate";

import { getDatabase } from "../../db/sqlite/db.ts";
import { splitRepository, SplitRuleError } from "../../repositories/split.repository.ts";
import { hexToKey } from "../../services/backup/core/cipher.ts";
import { assertAllTablesKnown, decodeTables, encryptTables, readTables } from "../../services/backup/core/codec.ts";
import { decodeBackup, encodeBackup } from "../../services/backup/core/format.ts";
import { replaceAllData } from "../../services/backup/core/import.ts";
import { TABLES } from "../../services/backup/core/registry.ts";
import { decrypt } from "../../services/encryption.ts";
import { splitAmount } from "../../utils/split.ts";
import { TestDatabase, sha256 } from "../support/db.ts";
import { getRandomBytes } from "../support/stubs/expo-crypto.ts";
import * as SecureStore from "../support/stubs/expo-secure-store.ts";
import { runMigrations } from "../../db/migrations/runner.ts";

async function newGroup() {
  const id = await splitRepository.saveGroup({
    name: "Goa trip",
    currency: "USD",
    members: [
      { name: "Me", isMe: true },
      { name: "Asha", isMe: false },
      { name: "Ben", isMe: false },
    ],
  });
  return (await splitRepository.findById(id))!;
}

async function addDinner(group: Awaited<ReturnType<typeof newGroup>>, amount = 1000) {
  const split = splitAmount(amount, "equal", group.members.slice(0, 2).map((m) => ({ memberId: m.id })));
  assert.ok(split.ok);
  await splitRepository.saveExpense({
    groupId: group.id,
    title: "Dinner",
    amount,
    paidByMemberId: group.members[0].id,
    date: "2026-12-01",
    splitType: "equal",
    note: null,
    shares: split.shares,
  });
}

const rule = (error: unknown) => error instanceof SplitRuleError;

test("a group, its expenses and repayments are stored encrypted and read back", async () => {
  const group = await newGroup();
  await addDinner(group);
  const [me, asha] = group.members;
  await splitRepository.addSettlement({
    groupId: group.id, fromMemberId: asha.id, toMemberId: me.id, amount: 500, date: "2026-12-02",
  });

  const saved = (await splitRepository.findById(group.id))!;
  assert.equal(saved.name, "Goa trip");
  assert.deepEqual(saved.expenses[0].shares.map((s) => s.amount), [500, 500]);
  assert.equal(saved.settlements[0].amount, 500);
  const db = await getDatabase();
  const [raw] = await db.getAllAsync<{ title: string; amount: string }>("SELECT title, amount FROM split_expenses");
  assert.notEqual(raw.title, "Dinner");
  assert.notEqual(raw.amount, "1000");
});

test("editing replaces the shares and keeps the old ones marked as deleted", async () => {
  const group = await newGroup();
  await addDinner(group);
  const expense = (await splitRepository.findById(group.id))!.expenses[0];
  await splitRepository.saveExpense({
    ...expense,
    groupId: group.id,
    amount: 900,
    shares: [{ memberId: group.members[2].id, weight: 1, amount: 900 }],
  });
  const after = (await splitRepository.findById(group.id))!;
  assert.equal(after.expenses.length, 1);
  assert.deepEqual(after.expenses[0].shares.map((s) => s.amount), [900]);
  const db = await getDatabase();
  const rows = await db.getAllAsync("SELECT 1 FROM split_shares WHERE expense_id = ? AND deleted_at IS NOT NULL", [expense.id]);
  assert.equal(rows.length, 2);
});

test("rules protect the totals, the currency and people with entries", async () => {
  const group = await newGroup();
  await addDinner(group);
  const [me, asha, ben] = group.members;
  const save = (members: typeof group.members, currency = "USD") =>
    splitRepository.saveGroup({ id: group.id, name: group.name, currency, members });

  await assert.rejects(save([me, ben]), rule);
  await assert.rejects(save(group.members, "EUR"), rule);
  await assert.rejects(save([me, { ...asha, name: "me" }]), rule);
  await assert.rejects(
    splitRepository.saveExpense({
      groupId: group.id, title: "x", amount: 100, paidByMemberId: me.id, date: "2026-12-01",
      splitType: "exact", note: null, shares: [{ memberId: me.id, weight: 1, amount: 90 }],
    }),
    rule,
  );
  // Nothing was half saved, and someone without entries can leave.
  assert.equal((await splitRepository.findById(group.id))!.members.length, 3);
  await save([me, asha]);
  assert.equal((await splitRepository.findById(group.id))!.members.length, 2);
  // Once the expense is gone its people are free again.
  await splitRepository.deleteExpense((await splitRepository.findById(group.id))!.expenses[0].id);
  await save([me, { name: "Chen", isMe: false } as never], "EUR");
});

test("a deleted group disappears", async () => {
  const group = await newGroup();
  await splitRepository.deleteGroup(group.id);
  assert.equal(await splitRepository.findById(group.id), null);
});

async function backupOf(db: TestDatabase) {
  const key = hexToKey((await SecureStore.getItemAsync("budgetize_encryption_key"))!)!;
  const decoded = decodeTables(await readTables(db), { kind: "encrypted", key });
  const file = await encodeBackup(
    { ...decoded, settings: {} as never, appVersion: "t", platform: "t", createdAt: "2026-12-04" },
    sha256,
  );
  return { key, decoded, file };
}

test("group data survives backup and restore", async () => {
  await addDinner(await newGroup());
  const db = (await getDatabase()) as unknown as TestDatabase;
  await assertAllTablesKnown(db);
  const { key, decoded, file } = await backupOf(db);

  const target = new TestDatabase();
  await runMigrations(target as never);
  const loaded = await decodeBackup(file.bytes, sha256);
  await target.transaction(() =>
    replaceAllData(target, encryptTables(loaded.tables, key, getRandomBytes), loaded.tables, decrypt),
  );
  assert.deepEqual(decodeTables(await readTables(target), { kind: "encrypted", key }).tables, decoded.tables);
});

test("a backup made before group expenses still restores", async () => {
  const db = (await getDatabase()) as unknown as TestDatabase;
  const { file } = await backupOf(db);
  // Rewrites the file the way version 11 produced it: no group tables.
  const body = JSON.parse(strFromU8(gunzipSync(file.bytes.subarray(6))));
  const payload = JSON.parse(body.payload);
  for (const { name, since } of TABLES) {
    if (since) {
      delete payload.tables[name];
      delete body.manifest.counts[name];
    }
  }
  body.payload = JSON.stringify(payload);
  body.manifest.schemaVersion = 11;
  body.manifest.payloadSha256 = await sha256(body.payload);
  const zipped = gzipSync(strToU8(JSON.stringify(body)));
  const old = new Uint8Array([...file.bytes.subarray(0, 6), ...zipped]);

  const loaded = await decodeBackup(old, sha256);
  assert.deepEqual(loaded.tables.split_groups, []);
});
