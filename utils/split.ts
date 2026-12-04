/**
 * Group expense calculations. All money is an integer in the currency's
 * smallest unit (cents, paise, yen), so sums are exact.
 */
import { getCurrencySymbol } from "./currencies.ts";

export type SplitType = "equal" | "exact" | "shares";

export interface Participant {
  memberId: number;
  /** Used by "shares". */
  weight?: number;
  /** Used by "exact". */
  amount?: number;
}

export interface Share {
  memberId: number;
  weight: number;
  amount: number;
}

export interface LedgerExpense {
  amount: number;
  paidByMemberId: number;
  shares: { memberId: number; amount: number }[];
}

export interface LedgerSettlement {
  fromMemberId: number;
  toMemberId: number;
  amount: number;
}

export interface Transfer {
  fromMemberId: number;
  toMemberId: number;
  amount: number;
}

const ZERO_DECIMAL = new Set(["JPY", "KRW", "VND", "CLP"]);

export const currencyDecimals = (currency: string): number =>
  ZERO_DECIMAL.has(currency) ? 0 : 2;

/** Returns null for anything that is not a plain non-negative amount. */
export function parseMoney(text: string, currency: string): number | null {
  const cleaned = text.trim().replace(",", ".");
  const match = /^(\d*)(?:\.(\d*))?$/.exec(cleaned);
  if (!match || !(match[1] || match[2])) {
    return null;
  }
  const decimals = currencyDecimals(currency);
  const fraction = match[2] ?? "";
  if (fraction.length > decimals) {
    return null;
  }
  const minor = Number(`${match[1] || "0"}${fraction.padEnd(decimals, "0")}`);
  return Number.isSafeInteger(minor) ? minor : null;
}

/** Keeps a text field to digits and as many decimal places as the currency has. */
export function isMoneyInput(text: string, currency: string): boolean {
  const decimals = currencyDecimals(currency);
  const pattern = decimals ? new RegExp(`^\\d{0,10}([.,]\\d{0,${decimals}})?$`) : /^\d{0,10}$/;
  return pattern.test(text);
}

/** The editable form of an amount, without symbol or grouping. */
export function moneyText(minor: number, currency: string): string {
  const decimals = currencyDecimals(currency);
  return (minor / 10 ** decimals).toFixed(decimals);
}

export function formatMoney(minor: number, currency: string): string {
  const decimals = currencyDecimals(currency);
  const value = (Math.abs(minor) / 10 ** decimals).toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${minor < 0 ? "-" : ""}${getCurrencySymbol(currency)}${value}`;
}

/**
 * Divides `total` in proportion to the weights. Units lost to rounding go one
 * each to the largest remainders, then to the earliest member.
 */
function byWeight(total: number, people: { memberId: number; weight: number }[]): Share[] {
  const sum = people.reduce((acc, p) => acc + p.weight, 0);
  const parts = people.map((p) => {
    const exact = (total * p.weight) / sum;
    const amount = Math.floor(exact);
    return { memberId: p.memberId, weight: p.weight, amount, remainder: exact - amount };
  });
  let leftover = total - parts.reduce((acc, p) => acc + p.amount, 0);
  const order = [...parts].sort(
    (a, b) => b.remainder - a.remainder || a.memberId - b.memberId,
  );
  for (let i = 0; leftover > 0; i++, leftover--) {
    order[i % order.length].amount += 1;
  }
  return parts.map(({ memberId, weight, amount }) => ({ memberId, weight, amount }));
}

export type SplitResult =
  | { ok: true; shares: Share[] }
  /** `difference` is what is still unassigned; negative means too much. */
  | { ok: false; reason: "no_amount" | "no_one" | "mismatch"; difference: number };

export function splitAmount(
  total: number,
  type: SplitType,
  participants: Participant[],
): SplitResult {
  if (!Number.isSafeInteger(total) || total <= 0) {
    return { ok: false, reason: "no_amount", difference: 0 };
  }
  if (type === "exact") {
    const shares = participants
      .filter((p) => (p.amount ?? 0) > 0)
      .map((p) => ({ memberId: p.memberId, weight: 1, amount: p.amount! }));
    const difference = total - shares.reduce((acc, s) => acc + s.amount, 0);
    if (difference !== 0) {
      return { ok: false, reason: "mismatch", difference };
    }
    return { ok: true, shares };
  }
  const weighted = participants
    .map((p) => ({ memberId: p.memberId, weight: type === "equal" ? 1 : (p.weight ?? 0) }))
    .filter((p) => p.weight > 0);
  if (weighted.length === 0) {
    return { ok: false, reason: "no_one", difference: total };
  }
  return { ok: true, shares: byWeight(total, weighted) };
}

/** Positive means the group owes the member; negative means the member owes. */
export function computeBalances(
  memberIds: number[],
  expenses: LedgerExpense[],
  settlements: LedgerSettlement[],
): Map<number, number> {
  const balances = new Map(memberIds.map((id) => [id, 0]));
  const add = (id: number, amount: number) => balances.set(id, (balances.get(id) ?? 0) + amount);
  for (const expense of expenses) {
    add(expense.paidByMemberId, expense.amount);
    for (const share of expense.shares) {
      add(share.memberId, -share.amount);
    }
  }
  for (const settlement of settlements) {
    add(settlement.fromMemberId, settlement.amount);
    add(settlement.toMemberId, -settlement.amount);
  }
  return balances;
}

/**
 * Who should pay whom. Matching the largest debtor with the largest creditor
 * needs at most one transfer fewer than the number of people with a balance.
 */
export function suggestTransfers(balances: Map<number, number>): Transfer[] {
  const open = [...balances].filter(([, amount]) => amount !== 0).map(([id, amount]) => ({ id, amount }));
  const transfers: Transfer[] = [];
  for (;;) {
    open.sort((a, b) => a.amount - b.amount || a.id - b.id);
    const debtor = open[0];
    const creditor = open[open.length - 1];
    if (!debtor || debtor.amount >= 0 || creditor.amount <= 0) {
      return transfers;
    }
    const amount = Math.min(-debtor.amount, creditor.amount);
    transfers.push({ fromMemberId: debtor.id, toMemberId: creditor.id, amount });
    debtor.amount += amount;
    creditor.amount -= amount;
  }
}

/**
 * The payments still to make. Suggesting afresh from the balances would pair
 * people differently after each repayment, so the plan made from the expenses is
 * kept and repayments are taken off it, in the order they were recorded. One
 * that is not in the plan, or is more than it asks, makes a new plan from there.
 */
export function remainingTransfers(
  memberIds: number[],
  expenses: LedgerExpense[],
  settlements: (LedgerSettlement & { id: number })[],
): Transfer[] {
  let plan = suggestTransfers(computeBalances(memberIds, expenses, []));
  const done: LedgerSettlement[] = [];
  for (const paid of [...settlements].sort((a, b) => a.id - b.id)) {
    done.push(paid);
    const planned = plan.find(
      (t) => t.fromMemberId === paid.fromMemberId && t.toMemberId === paid.toMemberId && t.amount >= paid.amount,
    );
    plan = planned
      ? plan
          .map((t) => (t === planned ? { ...t, amount: t.amount - paid.amount } : t))
          .filter((t) => t.amount > 0)
      : suggestTransfers(computeBalances(memberIds, expenses, done));
  }
  return plan;
}

/** Plain text for a chat app. */
export function summaryText(input: {
  groupName: string;
  currency: string;
  total: number;
  members: { id: number; name: string }[];
  balances: Map<number, number>;
  /** The payments still to make, if they are already worked out. */
  transfers?: Transfer[];
}): string {
  const { groupName, currency, total, members, balances } = input;
  const name = (id: number) => members.find((m) => m.id === id)?.name ?? "Someone";
  const money = (amount: number) => formatMoney(amount, currency);
  const lines = [groupName, `Total spent: ${money(total)}`, ""];
  for (const member of members) {
    const balance = balances.get(member.id) ?? 0;
    lines.push(
      balance === 0
        ? `${member.name}: settled up`
        : `${member.name}: ${balance > 0 ? "gets back" : "owes"} ${money(Math.abs(balance))}`,
    );
  }
  const transfers = input.transfers ?? suggestTransfers(balances);
  if (transfers.length > 0) {
    lines.push("", "To settle up:");
    for (const t of transfers) {
      lines.push(`${name(t.fromMemberId)} pays ${name(t.toMemberId)} ${money(t.amount)}`);
    }
  }
  return lines.join("\n");
}
