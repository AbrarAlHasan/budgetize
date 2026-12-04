import assert from "node:assert/strict";
import { test } from "node:test";

import { getDatabase } from "../../db/sqlite/db.ts";
import { accountRepository } from "../../repositories/account.repository.ts";
import { findAccountAdjustments, findGroupLinks, findTransactionLink, unlinkTransaction } from "../../repositories/split-link.repository.ts";
import { splitRepository, SplitRuleError } from "../../repositories/split.repository.ts";
import { transactionRepository } from "../../repositories/transaction.repository.ts";
import { decrypt, decryptAmount, encrypt } from "../../services/encryption.ts";
import { splitAmount } from "../../utils/split.ts";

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

test("recording an expense I paid adds my share and moves the rest on the balance", async () => {
  const t = await setup();
  await splitRepository.saveExpense({ ...t.input(10000), link: t.choice });
  const [row] = await rows(t.accountId);
  assert.equal(row.amount, 4000);
  assert.equal(row.note, "Dinner ($50.00)");
  assert.deepEqual(await adjustments(t.accountId), [-4000]);
});

test("group edits update the record but never the user's own fields", async () => {
  const t = await setup();
  await splitRepository.saveExpense({ ...t.input(10000), link: t.choice });
  const id = await t.expenseId();
  const [row] = await rows(t.accountId);
  await transactionRepository.update({ id: row.id, category_id: 7 });

  const change = await splitRepository.saveExpense({ ...t.input(20000, { title: "Supper" }), id });
  assert.deepEqual(change, { before: 4000, after: 8000, currency: "INR" });
  let [after] = await rows(t.accountId);
  assert.deepEqual([after.amount, after.note, after.categoryId], [8000, "Supper ($100.00)", 7]);

  await transactionRepository.update({ id: row.id, note: "Mine" });
  await splitRepository.saveExpense({ ...t.input(10000, { title: "Lunch" }), id });
  [after] = await rows(t.accountId);
  assert.deepEqual([after.amount, after.note], [4000, "Mine"]);
});

test("leaving the split removes the record and returning brings the same one back", async () => {
  const t = await setup();
  await splitRepository.saveExpense({ ...t.input(10000), link: t.choice });
  const id = await t.expenseId();
  const [first] = await rows(t.accountId);
  await transactionRepository.update({ id: first.id, category_id: 3 });

  await splitRepository.saveExpense({ ...t.input(10000, { people: [t.asha.id] }), id });
  assert.equal((await rows(t.accountId))[0].deleted, true);
  assert.deepEqual(await adjustments(t.accountId), [-8000]);

  await splitRepository.saveExpense({ ...t.input(10000, { title: "Supper" }), id });
  const all = await rows(t.accountId);
  assert.equal(all.length, 1);
  assert.deepEqual([all[0].id, all[0].deleted, all[0].categoryId, all[0].note], [first.id, false, 3, "Supper ($50.00)"]);
});

test("turning the record off, or deleting the expense, removes both parts", async () => {
  for (const act of ["off", "delete"]) {
    const t = await setup();
    await splitRepository.saveExpense({ ...t.input(10000), link: t.choice });
    const id = await t.expenseId();
    if (act === "off") await splitRepository.saveExpense({ ...t.input(10000), id, link: null });
    else await splitRepository.deleteExpense(id);
    assert.equal((await rows(t.accountId))[0].deleted, true);
    assert.deepEqual(await adjustments(t.accountId), []);
  }
});

test("in the same currency amount and date are changed in the group only", async () => {
  const t = await setup("INR");
  await splitRepository.saveExpense({ ...t.input(10000), link: t.choice });
  const [row] = await rows(t.accountId);
  await assert.rejects(transactionRepository.update({ id: row.id, amount: 60 }), rule(/amount/));
  await assert.rejects(transactionRepository.update({ id: row.id, date: "2026-12-09" }), rule(/date/));
  // The form sends every field, changed or not.
  await transactionRepository.update({ id: row.id, amount: 50, date: "2026-12-01", type: "expense", note: "x" });
});

test("correcting a converted amount corrects the rate and the balance", async () => {
  const t = await setup();
  await splitRepository.saveExpense({ ...t.input(10000), link: t.choice });
  const [row] = await rows(t.accountId);
  await transactionRepository.update({ id: row.id, amount: 4100 });
  assert.deepEqual(await adjustments(t.accountId), [-4100]);
  await splitRepository.saveExpense({ ...t.input(20000), id: await t.expenseId() });
  assert.equal((await rows(t.accountId))[0].amount, 8200);
});

test("moving the transaction moves the balance change", async () => {
  const t = await setup();
  await splitRepository.saveExpense({ ...t.input(10000), link: t.choice });
  const other = await newAccount("Card");
  await transactionRepository.update({ id: (await rows(t.accountId))[0].id, account_id: other });
  assert.deepEqual(await adjustments(t.accountId), []);
  assert.deepEqual(await adjustments(other), [-4000]);
  await splitRepository.saveExpense({ ...t.input(20000), id: await t.expenseId() });
  assert.equal((await rows(other))[0].amount, 8000);
});

test("deleting or unlinking the transaction ends the link for good", async () => {
  for (const act of ["delete", "unlink"]) {
    const t = await setup();
    await splitRepository.saveExpense({ ...t.input(10000), link: t.choice });
    const [row] = await rows(t.accountId);
    if (act === "delete") await transactionRepository.delete(row.id);
    else await unlinkTransaction(row.id);
    await splitRepository.saveExpense({ ...t.input(20000), id: await t.expenseId() });
    const all = await rows(t.accountId);
    assert.equal(all.length, 1);
    assert.deepEqual([all[0].amount, all[0].deleted], [4000, act === "delete"]);
    assert.deepEqual(await adjustments(t.accountId), []);
  }
});

test("repayments change the balance only and are undone with the repayment", async () => {
  const t = await setup();
  await splitRepository.addSettlement({ groupId: t.groupId, fromMemberId: t.asha.id, toMemberId: t.me.id, amount: 5000, date: "2026-12-02", link: t.choice });
  assert.deepEqual(await adjustments(t.accountId), [4000]);
  assert.equal((await rows(t.accountId)).length, 0);
  await splitRepository.deleteSettlement((await splitRepository.findById(t.groupId))!.settlements[0].id);
  assert.deepEqual(await adjustments(t.accountId), []);
});

test("deleting a group keeps the records unless asked to remove them", async () => {
  for (const removeRecords of [false, true]) {
    const t = await setup();
    await splitRepository.saveExpense({ ...t.input(10000), link: t.choice });
    await splitRepository.deleteGroup(t.groupId, { removeRecords });
    const [row] = await rows(t.accountId);
    assert.equal(row.deleted, removeRecords);
    assert.deepEqual(await adjustments(t.accountId), removeRecords ? [] : [-4000]);
    if (!removeRecords) {
      assert.equal((await findTransactionLink(row.id))!.following, false);
      await transactionRepository.update({ id: row.id, amount: 1, date: "2026-12-09" });
    }
  }
});

test("removing an account forgets its links and leaves the group", async () => {
  const t = await setup();
  await splitRepository.saveExpense({ ...t.input(10000), link: t.choice });
  await accountRepository.delete(t.accountId);
  assert.deepEqual(await findGroupLinks(t.groupId), []);
  assert.equal((await splitRepository.findById(t.groupId))!.expenses.length, 1);
});

test("a refused link saves nothing", async () => {
  const t = await setup();
  await assert.rejects(splitRepository.saveExpense({ ...t.input(10000), link: { ...t.choice, rate: 0 } }), (e) => e instanceof SplitRuleError);
  assert.equal((await splitRepository.findById(t.groupId))!.expenses.length, 0);
  assert.equal((await rows(t.accountId)).length, 0);
  assert.ok(await encrypt("still working"));
});
