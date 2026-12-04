import assert from "node:assert/strict";
import { test } from "node:test";

import {
  adjustmentFor,
  expenseFigures,
  followedNote,
  linkNote,
  lockedChange,
  rateFrom,
  referenceAmount,
  settlementAdjustment,
  toBase,
} from "../../utils/split-link.ts";

const inr = { groupCurrency: "USD", baseCurrency: "INR", rate: 84 };
const same = { groupCurrency: "INR", baseCurrency: "INR", rate: 1 };

test("amounts convert into the app currency", () => {
  assert.equal(toBase(2500, inr), 2100);
  assert.equal(toBase(1000, { groupCurrency: "USD", baseCurrency: "JPY", rate: 150.55 }), 1506);
  assert.equal(toBase(500, { groupCurrency: "JPY", baseCurrency: "USD", rate: 0.0066 }), 3.3);
});

test("a typed amount gives a rate that reproduces it", () => {
  for (const [typed, share] of [[2140, 2500], [1000, 3333], [0.07, 100]]) {
    assert.equal(toBase(share, { ...inr, rate: rateFrom(typed, share, "USD") }), typed);
  }
});

test("share and adjustment together equal the money that left the account", () => {
  // I paid 100 for four: my share is an expense, the rest only moves the balance.
  assert.deepEqual(expenseFigures(2500, 10000, inr), { amount: 2100, adjustment: -6300 });
  // Someone else paid: the expense is cancelled on the balance until I repay.
  assert.deepEqual(expenseFigures(2500, 0, inr), { amount: 2100, adjustment: 2100 });
  // Not my cost, but my money.
  assert.deepEqual(expenseFigures(0, 10000, inr), { amount: 0, adjustment: -8400 });
  // My own cost entirely.
  assert.deepEqual(expenseFigures(500, 500, same), { amount: 5, adjustment: 0 });
  assert.equal(adjustmentFor(0.3, 90, same), -0.6);
});

test("repayments only move the balance", () => {
  assert.equal(settlementAdjustment(2500, true, inr), 2100);
  assert.equal(settlementAdjustment(2500, false, inr), -2100);
});

test("the question is about my share, or what I paid when none is mine", () => {
  assert.equal(referenceAmount(25, 100), 25);
  assert.equal(referenceAmount(0, 100), 100);
  assert.equal(referenceAmount(0, 0), 0);
});

test("notes keep the original amount and follow the title until edited", () => {
  assert.equal(linkNote("Dinner", 2500, inr), "Dinner ($25.00)");
  assert.equal(linkNote("Dinner", 2500, same), "Dinner");
  assert.equal(followedNote("Dinner", "Dinner", "Supper"), "Supper");
  assert.equal(followedNote("With Asha", "Dinner", "Supper"), "With Asha");
  assert.equal(followedNote(null, "Dinner", "Supper"), null);
});

test("only a converted amount may be corrected outside the group", () => {
  const none = { amount: false, date: false, type: false };
  assert.equal(lockedChange(none, true), null);
  assert.ok(lockedChange({ ...none, amount: true }, true));
  assert.equal(lockedChange({ ...none, amount: true }, false), null);
  assert.ok(lockedChange({ ...none, date: true }, false));
  assert.ok(lockedChange({ ...none, type: true }, false));
});
