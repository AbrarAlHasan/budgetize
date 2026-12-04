import assert from "node:assert/strict";
import { test } from "node:test";

import {
  computeBalances,
  isMoneyInput,
  moneyText,
  parseMoney,
  positionTotals,
  splitAmount,
  suggestTransfers,
  summaryText,
} from "../../utils/split.ts";

const people = (...ids: number[]) => ids.map((memberId) => ({ memberId }));
const amounts = (result: ReturnType<typeof splitAmount>) =>
  result.ok ? result.shares.map((s) => s.amount) : result;

test("money is read into the currency's smallest unit", () => {
  assert.equal(parseMoney("12.5", "USD"), 1250);
  assert.equal(parseMoney("12,05", "EUR"), 1205);
  assert.equal(parseMoney(".5", "USD"), 50);
  assert.equal(parseMoney("0.29", "USD"), 29);
  assert.equal(parseMoney("500", "JPY"), 500);
  for (const bad of ["", ".", "-1", "1.234", "abc", "1.2.3"]) {
    assert.equal(parseMoney(bad, "USD"), null, bad);
  }
  assert.equal(parseMoney("5.5", "JPY"), null);
  assert.equal(moneyText(1205, "USD"), "12.05");
  assert.equal(moneyText(500, "JPY"), "500");
  assert.equal(isMoneyInput("12.", "USD"), true);
  assert.equal(isMoneyInput("12.", "JPY"), false);
});

test("an equal split always adds up, with leftovers in member order", () => {
  assert.deepEqual(amounts(splitAmount(1000, "equal", people(3, 1, 2))), [333, 334, 333]);
  assert.deepEqual(amounts(splitAmount(2, "equal", people(1, 2, 3))), [1, 1, 0]);
});

test("shares split in proportion and ignore people with none", () => {
  const result = splitAmount(1000, "shares", [
    { memberId: 1, weight: 2 },
    { memberId: 2, weight: 1 },
    { memberId: 3, weight: 0 },
  ]);
  assert.deepEqual(amounts(result), [667, 333]);
});

test("exact amounts must match the total", () => {
  const short = splitAmount(1000, "exact", [{ memberId: 1, amount: 400 }, { memberId: 2 }]);
  assert.deepEqual(short, { ok: false, reason: "mismatch", difference: 600 });
  const done = splitAmount(1000, "exact", [
    { memberId: 1, amount: 400 },
    { memberId: 2, amount: 600 },
  ]);
  assert.deepEqual(amounts(done), [400, 600]);
});

test("a split without an amount or people is refused", () => {
  assert.equal(splitAmount(0, "equal", people(1)).ok, false);
  assert.equal(splitAmount(100, "equal", []).ok, false);
});

test("balances sum to zero and repayments clear them", () => {
  const expenses = [
    { amount: 9000, paidByMemberId: 1, shares: [1, 2, 3].map((memberId) => ({ memberId, amount: 3000 })) },
    { amount: 3000, paidByMemberId: 2, shares: [{ memberId: 3, amount: 3000 }] },
  ];
  const before = computeBalances([1, 2, 3], expenses, []);
  assert.deepEqual([...before.values()], [6000, 0, -6000]);
  const transfers = suggestTransfers(before);
  assert.deepEqual(transfers, [{ fromMemberId: 3, toMemberId: 1, amount: 6000 }]);
  const after = computeBalances([1, 2, 3], expenses, transfers);
  assert.deepEqual(suggestTransfers(after), []);
});

test("suggested transfers settle everyone with few payments", () => {
  const balances = new Map([[1, 700], [2, -200], [3, -800], [4, 300]]);
  const transfers = suggestTransfers(balances);
  assert.ok(transfers.length <= 3);
  const left = computeBalances([1, 2, 3, 4], [], transfers);
  for (const [id, amount] of balances) {
    assert.equal(amount + left.get(id)!, 0);
  }
});

test("the summary reads as plain sentences", () => {
  const text = summaryText({
    groupName: "Goa trip",
    currency: "INR",
    total: 10000,
    members: [{ id: 1, name: "Asha" }, { id: 2, name: "Ben" }],
    balances: new Map([[1, 5000], [2, -5000]]),
  });
  assert.match(text, /Asha: gets back ₹50\.00/);
  assert.match(text, /Ben pays Asha ₹50\.00/);
});

test("totals across groups keep each currency apart, the app currency first", () => {
  const { receive, pay } = positionTotals(
    [
      { currency: "USD", mine: 500 },
      { currency: "INR", mine: 100 },
      { currency: "INR", mine: 250 },
      { currency: "EUR", mine: -75 },
      { currency: "INR", mine: 0 },
    ],
    "INR",
  );
  assert.deepEqual(receive, { totals: [{ currency: "INR", amount: 350 }, { currency: "USD", amount: 500 }], groups: 3 });
  assert.deepEqual(pay, { totals: [{ currency: "EUR", amount: 75 }], groups: 1 });
  assert.deepEqual(positionTotals([], "INR").pay, { totals: [{ currency: "INR", amount: 0 }], groups: 0 });
});
