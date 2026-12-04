import assert from "node:assert/strict";
import { test } from "node:test";

import { getDatabase } from "../../db/sqlite/db.ts";
import { accountRepository } from "../../repositories/account.repository.ts";
import { findAccountAdjustments, findGroupLinks, findTransactionLink, unlinkTransaction } from "../../repositories/split-link.repository.ts";
import { splitRepository, SplitRuleError } from "../../repositories/split.repository.ts";
import { transactionRepository } from "../../repositories/transaction.repository.ts";
import { hexToKey } from "../../services/backup/core/cipher.ts";
import { decodeTables, encryptTables, readTables } from "../../services/backup/core/codec.ts";
import { decodeBackup, encodeBackup } from "../../services/backup/core/format.ts";
import { replaceAllData } from "../../services/backup/core/import.ts";
import { decrypt, decryptAmount, encrypt } from "../../services/encryption.ts";
import { splitAmount } from "../../utils/split.ts";
import { sha256, type TestDatabase } from "../support/db.ts";
import { getRandomBytes } from "../support/stubs/expo-crypto.ts";
import * as SecureStore from "../support/stubs/expo-secure-store.ts";

const rule = (pattern: RegExp) => (error: Error) => pattern.test(error.message);

async function newAccount(name = "Bank") {
  return (await accountRepository.create({ name, type: "debit" })).id;
}

async function setup(currency = "USD") {
  const groupId = await splitRepository.saveGroup({
    name: "Trip",
    currency,
    members: [{ name: "Me", isMe: true }, { name: "Asha", isMe: false }],
  });
  const group = (await splitRepository.findById(groupId))!;
  const [me, asha] = group.members;
  const accountId = await newAccount();
  const choice = { accountId, baseCurrency: "INR", rate: currency === "INR" ? 1 : 80 };

  const input = (amount: number, { payer = me.id, people = [me.id, asha.id], title = "Dinner" } = {}) => {
    const split = splitAmount(amount, "equal", people.map((memberId) => ({ memberId })));
    assert.ok(split.ok);
    return { groupId, title, amount, paidByMemberId: payer, date: "2026-12-01", splitType: "equal" as const, note: null, shares: split.shares };
  };
  const expenseId = async () => (await splitRepository.findById(groupId))!.expenses[0].id;
  return { groupId, me, asha, accountId, choice, input, expenseId };
}

async function rows(accountId: number) {
  const db = await getDatabase();
  const found = await db.getAllAsync<any>("SELECT * FROM transactions WHERE account_id = ? ORDER BY id", [accountId]);
  return Promise.all(
    found.map(async (t) => ({
      id: t.id as number,
      amount: await decryptAmount(t.amount),
      note: t.note ? await decrypt(t.note) : null,
      date: t.date as string,
      deleted: !!t.deleted_at,
      categoryId: t.category_id as number | null,
    })),
  );
}
const adjustments = async (accountId: number) => (await findAccountAdjustments(accountId)).map((a) => a.amount);

const live = async (accountId: number) => (await rows(accountId)).filter((r) => !r.deleted);
const state = async (groupId: number) => (await splitRepository.findById(groupId))!.sync.state;

test("starting sync adds every entry that involves me, once", async () => {
  const t = await setup();
  await splitRepository.saveExpense(t.input(10000));
  await splitRepository.saveExpense(t.input(6000, { payer: t.asha.id, people: [t.asha.id], title: "Hers" }));
  await splitRepository.addSettlement({ groupId: t.groupId, fromMemberId: t.asha.id, toMemberId: t.me.id, amount: 5000, date: "2026-12-02" });
  assert.deepEqual(await splitRepository.startSync(t.groupId, t.choice), { added: 2, updated: 0, removed: 0 });
  assert.equal(await state(t.groupId), "on");
  assert.deepEqual((await live(t.accountId)).map((r) => r.amount), [4000]);
  assert.deepEqual((await adjustments(t.accountId)).sort(), [-4000, 4000].sort());
  assert.deepEqual(await splitRepository.startSync(t.groupId, t.choice), { added: 0, updated: 0, removed: 0 });
  assert.equal((await rows(t.accountId)).length, 1);
});

test("while stopped nothing changes, and starting again adds, updates and removes", async () => {
  const t = await setup();
  await splitRepository.startSync(t.groupId, t.choice);
  await splitRepository.saveExpense({ ...t.input(10000, { title: "Dinner" }), link: t.choice });
  await splitRepository.saveExpense({ ...t.input(2000, { title: "Taxi" }), link: t.choice });
  await splitRepository.stopSync(t.groupId);

  const expenses = (await splitRepository.findById(t.groupId))!.expenses;
  const id = (title: string) => expenses.find((e) => e.title === title)!.id;
  await splitRepository.saveExpense({ ...t.input(20000, { title: "Dinner" }), id: id("Dinner"), link: t.choice });
  await splitRepository.deleteExpense(id("Taxi"));
  await splitRepository.saveExpense({ ...t.input(5000, { title: "Snacks" }), link: t.choice });
  assert.deepEqual((await live(t.accountId)).map((r) => r.amount), [4000, 800]);
  assert.deepEqual((await adjustments(t.accountId)).sort(), [-4000, -800].sort());

  assert.deepEqual(await splitRepository.startSync(t.groupId, t.choice), { added: 1, updated: 1, removed: 1 });
  assert.deepEqual((await live(t.accountId)).map((r) => r.amount), [8000, 2000]);
  assert.deepEqual((await adjustments(t.accountId)).sort(), [-8000, -2000].sort());
});

test("a stopped record is the user's, and starting again brings it back in line", async () => {
  const t = await setup("INR");
  await splitRepository.startSync(t.groupId, t.choice);
  await splitRepository.saveExpense({ ...t.input(10000), link: t.choice });
  await splitRepository.stopSync(t.groupId);
  const [row] = await live(t.accountId);
  assert.equal((await findTransactionLink(row.id))!.paused, true);
  await transactionRepository.update({ id: row.id, amount: 7, date: "2026-12-09" });
  assert.deepEqual(await splitRepository.startSync(t.groupId, t.choice), { added: 0, updated: 1, removed: 0 });
  const [after] = await live(t.accountId);
  assert.deepEqual([after.id, after.amount, after.date], [row.id, 50, "2026-12-01"]);
});

test("starting again takes back an unlinked record and replaces a deleted one", async () => {
  for (const act of ["unlink", "delete"]) {
    const t = await setup();
    await splitRepository.startSync(t.groupId, t.choice);
    await splitRepository.saveExpense({ ...t.input(10000), link: t.choice });
    const [row] = await live(t.accountId);
    if (act === "unlink") await unlinkTransaction(row.id);
    else await transactionRepository.delete(row.id);
    await splitRepository.stopSync(t.groupId);
    await splitRepository.startSync(t.groupId, t.choice);
    const now = await live(t.accountId);
    assert.equal(now.length, 1);
    assert.equal(now[0].id === row.id, act === "unlink");
    assert.deepEqual(await adjustments(t.accountId), [-4000]);
  }
});

test("removing sync deletes what the group added and leaves the group", async () => {
  const t = await setup();
  await splitRepository.saveExpense(t.input(10000));
  await splitRepository.startSync(t.groupId, t.choice);
  await splitRepository.stopSync(t.groupId);
  await splitRepository.removeSync(t.groupId);
  assert.equal(await state(t.groupId), "off");
  assert.deepEqual(await live(t.accountId), []);
  assert.deepEqual(await adjustments(t.accountId), []);
  assert.deepEqual(await findGroupLinks(t.groupId), []);
  assert.equal((await splitRepository.findById(t.groupId))!.expenses.length, 1);
});

test("a refused start changes nothing", async () => {
  const t = await setup();
  await splitRepository.saveExpense(t.input(10000));
  for (const bad of [{ ...t.choice, rate: 0 }, { ...t.choice, accountId: 999999 }]) {
    await assert.rejects(splitRepository.startSync(t.groupId, bad), (e) => e instanceof SplitRuleError);
  }
  assert.equal(await state(t.groupId), "off");
  assert.deepEqual(await rows(t.accountId), []);
});

test("a closed group is read-only until reopened, and keeps its records", async () => {
  const t = await setup();
  await splitRepository.saveExpense(t.input(10000));
  await splitRepository.startSync(t.groupId, t.choice);
  const expenseId = await t.expenseId();
  const [record] = await live(t.accountId);

  await splitRepository.setClosed(t.groupId, true);
  const closed = (await splitRepository.findById(t.groupId))!;
  assert.ok(closed.closedAt);
  assert.equal(closed.sync.state, "on");
  assert.equal((await findTransactionLink(record.id))!.closed, true);
  const refused = rule(/closed/i);
  await assert.rejects(splitRepository.saveExpense(t.input(6000)), refused);
  await assert.rejects(splitRepository.saveExpense({ ...t.input(6000), id: expenseId }), refused);
  await assert.rejects(splitRepository.deleteExpense(expenseId), refused);
  await assert.rejects(splitRepository.addSettlement({ groupId: t.groupId, fromMemberId: t.asha.id, toMemberId: t.me.id, amount: 5000, date: "2026-12-02" }), refused);
  await assert.rejects(splitRepository.startSync(t.groupId, t.choice), refused);
  await assert.rejects(splitRepository.stopSync(t.groupId), refused);
  await assert.rejects(splitRepository.removeSync(t.groupId), refused);
  assert.deepEqual((await live(t.accountId)).map((r) => r.amount), [4000]);

  await splitRepository.setClosed(t.groupId, false);
  assert.equal((await splitRepository.findById(t.groupId))!.closedAt, null);
  await splitRepository.saveExpense({ ...t.input(6000), id: expenseId });
  assert.deepEqual((await live(t.accountId)).map((r) => r.amount), [2400]);
});

test("a backup carries Split Orb to a phone with another key, sync and closing included", async () => {
  const t = await setup();
  await splitRepository.startSync(t.groupId, t.choice);
  await splitRepository.saveExpense({ ...t.input(10000), link: t.choice });
  await splitRepository.addSettlement({ groupId: t.groupId, fromMemberId: t.asha.id, toMemberId: t.me.id, amount: 5000, date: "2026-12-02", link: t.choice });
  const stopped = await setup("INR");
  await splitRepository.startSync(stopped.groupId, stopped.choice);
  await splitRepository.stopSync(stopped.groupId);
  const closed = await setup("EUR");
  await splitRepository.saveExpense(closed.input(900));
  await splitRepository.setClosed(closed.groupId, true);

  const db = (await getDatabase()) as never as TestDatabase;
  await encrypt("make sure the device key exists");
  const key = hexToKey((await SecureStore.getItemAsync("budgetize_encryption_key"))!)!;
  const decoded = decodeTables(await readTables(db), { kind: "encrypted", key });
  const { bytes } = await encodeBackup(
    { ...decoded, settings: { appSettings: null, notificationPreferences: null }, appVersion: "test", platform: "test", createdAt: "2026-12-04" },
    sha256,
  );
  const loaded = await decodeBackup(bytes, sha256);
  const before = await splitRepository.findAll();
  const links = await findGroupLinks(t.groupId);

  // Restore over this database, as a new phone would, and read it all back.
  const rows = encryptTables(loaded.tables, key, getRandomBytes);
  await db.transaction(() => replaceAllData(db, rows, loaded.tables, decrypt));
  assert.deepEqual(await splitRepository.findAll(), before);
  assert.deepEqual(await findGroupLinks(t.groupId), links);

  // Another key, to prove every protected column is re-encrypted.
  const other = hexToKey("ab".repeat(32))!;
  const moved = encryptTables(loaded.tables, other, getRandomBytes);
  assert.deepEqual(decodeTables(moved, { kind: "encrypted", key: other }).tables, loaded.tables);
  assert.equal(JSON.stringify(moved.split_groups).includes("Trip"), false);

  // The restored group still works.
  await splitRepository.saveExpense({ ...t.input(20000), id: await t.expenseId(), link: t.choice });
  assert.deepEqual((await live(t.accountId)).map((r) => r.amount), [8000]);
  await assert.rejects(splitRepository.saveExpense(closed.input(100)), rule(/closed/));
});
