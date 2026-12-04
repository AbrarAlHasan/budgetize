import type { AccountType } from "@/db/schema/types";

/** Rounds away floating point leftovers such as -0.0000001 */
const roundMoney = (value: number) => Math.round(value * 100) / 100 || 0;

export function accountBalance(
  openingBalance: number | null,
  income: number,
  expenses: number,
  /** Money moved for other people, which is neither income nor spending. */
  adjustments = 0,
): number {
  return roundMoney((openingBalance ?? 0) + income - expenses + adjustments);
}

/**
 * Credit cards ask for the amount already owed, which is stored as a negative
 * opening balance. The conversion is its own inverse.
 */
const sign = (type: AccountType) => (type === "credit" ? -1 : 1);

/** Returns null for an empty or incomplete entry such as "-" */
export function parseOpeningBalance(text: string, type: AccountType): number | null {
  const value = Number.parseFloat(text);
  return Number.isFinite(value) ? value * sign(type) || 0 : null;
}

export function openingBalanceText(value: number | null, type: AccountType): string {
  return value === null ? "" : String(value * sign(type) || 0);
}
