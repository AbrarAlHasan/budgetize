/**
 * Rules for recording a group entry in the user's own accounts.
 *
 * Group money is an integer in the group currency's smallest unit. Account money
 * is a decimal in the app currency, like every other transaction. `rate` is the
 * number of app currency units for one group currency unit.
 */
import { currencyDecimals, formatMoney } from "./split.ts";

export interface LinkCurrencies {
  groupCurrency: string;
  baseCurrency: string;
  rate: number;
}

const round = (value: number, currency: string) => {
  const factor = 10 ** currencyDecimals(currency);
  return Math.round(value * factor) / factor || 0;
};

const major = (minor: number, currency: string) => minor / 10 ** currencyDecimals(currency);

export const toBase = (minor: number, { groupCurrency, baseCurrency, rate }: LinkCurrencies): number =>
  round(major(minor, groupCurrency) * rate, baseCurrency);

export const rateFrom = (baseAmount: number, groupMinor: number, groupCurrency: string): number =>
  baseAmount / major(groupMinor, groupCurrency);

/** What the user is asked to convert: their share, or what they paid if none of it is theirs. */
export const referenceAmount = (myShare: number, paid: number): number => myShare || paid;

/**
 * `amount` is the user's share, recorded as an expense. `adjustment` changes the
 * account balance only, so that the two together equal the money that actually
 * left the account: -paid.
 */
export function expenseFigures(myShare: number, paid: number, currencies: LinkCurrencies) {
  const amount = toBase(myShare, currencies);
  return { amount, adjustment: adjustmentFor(amount, paid, currencies) };
}

export const adjustmentFor = (amount: number, paid: number, currencies: LinkCurrencies): number =>
  round(amount - toBase(paid, currencies), currencies.baseCurrency);

/** A repayment moves money between people, so it is never income or spending. */
export const settlementAdjustment = (
  value: number,
  iReceived: boolean,
  currencies: LinkCurrencies,
): number => (iReceived ? 1 : -1) * toBase(value, currencies);

export const linkNote = (
  title: string,
  myShare: number,
  { groupCurrency, baseCurrency }: LinkCurrencies,
): string =>
  groupCurrency === baseCurrency ? title : `${title} (${formatMoney(myShare, groupCurrency)})`;

/** The note keeps following the expense title until the user writes their own. */
export const followedNote = (current: string | null, written: string | null, next: string) =>
  current === written ? next : current;

/** Why a change to a linked transaction is refused, or null when it is allowed. */
export function lockedChange(
  changed: { amount: boolean; date: boolean; type: boolean },
  sameCurrency: boolean,
): string | null {
  if (changed.type) return "A group expense stays an expense.";
  if (changed.date) return "Change the date in the group.";
  if (changed.amount && sameCurrency) return "Change the amount in the group.";
  return null;
}
