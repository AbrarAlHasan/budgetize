/**
 * Keeps the user's accounts in step with group entries. Functions taking `db`
 * run inside the caller's database transaction, so a group change and its
 * records are saved together or not at all.
 *
 * A link counts while it is live, even after its group is deleted and the user
 * chose to keep the records.
 */
import type { SplitGroup, SplitLink, SplitLinkChoice, SplitSyncResult, UpdateTransactionInput } from "@/db/schema/types";
import { getDatabase } from "@/db/sqlite/db";
import { decrypt, decryptAmount, encrypt, encryptAmount } from "@/services/encryption";
import {
  adjustmentFor,
  expenseFigures,
  followedNote,
  linkNote,
  lockedChange,
  rateFrom,
  referenceAmount,
  settlementAdjustment,
} from "@/utils/split-link";
import { randomUUID } from "expo-crypto";

type Db = Awaited<ReturnType<typeof getDatabase>>;
type Row = Record<string, any>;

/** A rule the user can act on; the message is safe to show. */
export class SplitRuleError extends Error {}

export interface LinkedExpense {
  id: number;
  title: string;
  date: string;
  amount: number;
  paidByMemberId: number;
  shares: { memberId: number; amount: number }[];
}

export interface BudgetChange {
  /** The recorded share before and after, in `currency`. */
  before: number;
  after: number;
  currency: string;
}

export interface TransactionLink {
  linkId: number;
  groupId: number;
  groupName: string;
  expenseId: number;
  /** The group's sync is stopped, so the transaction is left alone for now. */
  paused: boolean;
  closed: boolean;
  /** False while paused, and once the group or the expense is deleted: the transaction is then the user's. */
  following: boolean;
  sameCurrency: boolean;
  adjustment: number;
  baseCurrency: string;
}

export interface AccountAdjustment {
  id: number;
  label: string;
  date: string;
  amount: number;
}

const toLink = async (row: Row): Promise<SplitLink> => ({
  id: row.id,
  expenseId: row.expense_id,
  settlementId: row.settlement_id,
  transactionId: row.transaction_id,
  hasTransaction: row.transaction_deleted === null && !!row.transaction_id,
  accountId: row.account_id,
  baseCurrency: row.base_currency,
  rate: row.rate,
  adjustment: await decryptAmount(row.adjustment),
  note: row.note ? await decrypt(row.note) : null,
});

const rowsOf = (db: Db, sql: string, params: (string | number)[] = []) => db.getAllAsync<Row>(sql, params);

async function insertRow(db: Db, table: string, values: Record<string, string | number | null>) {
  const names = Object.keys(values);
  const result = await db.runAsync(
    `INSERT INTO ${table} (${names.join(",")}) VALUES (${names.map(() => "?").join(",")})`,
    Object.values(values),
  );
  return result.lastInsertRowId;
}

async function updateRow(db: Db, table: string, id: number, values: Record<string, string | number | null>) {
  const names = Object.keys(values);
  await db.runAsync(
    `UPDATE ${table} SET ${names.map((n) => `${n} = ?`).join(", ")} WHERE id = ?`,
    [...Object.values(values), id],
  );
}

const removeLink = (db: Db, id: number, now: string) =>
  updateRow(db, "split_links", id, { deleted_at: now, updated_at: now });

const removeTransaction = (db: Db, id: number, now: string) =>
  db.runAsync(
    "UPDATE transactions SET deleted_at = ?, updated_at = ?, is_synced = 0 WHERE id = ? AND deleted_at IS NULL",
    [now, now, id],
  );

/** Removes what a link recorded, along with the link. */
async function discard(db: Db, row: Row, now: string) {
  if (row.transaction_id) await removeTransaction(db, row.transaction_id, now);
  await removeLink(db, row.id, now);
}

async function saveLink(db: Db, now: string, existing: Row | undefined, values: Record<string, string | number | null>) {
  if (existing) {
    await updateRow(db, "split_links", existing.id, { ...values, updated_at: now });
  } else {
    await insertRow(db, "split_links", { ...values, uid: randomUUID(), created_at: now, updated_at: now });
  }
}

function checkChoice(choice: SplitLinkChoice) {
  if (choice && !(Number.isFinite(choice.rate) && choice.rate > 0)) {
    throw new SplitRuleError("Enter the amount in your currency.");
  }
}

/**
 * Brings the records of one expense up to date. Account, category, tags and
 * payment mode belong to the user and are only set when the user chooses them.
 */
export async function syncExpenseLink(
  db: Db,
  now: string,
  expense: LinkedExpense,
  groupCurrency: string,
  meId: number | undefined,
  choice: SplitLinkChoice,
): Promise<BudgetChange | null> {
  checkChoice(choice);
  const [row] = await rowsOf(db, "SELECT * FROM split_links WHERE expense_id = ? AND deleted_at IS NULL", [expense.id]);
  if (choice === null) {
    if (row) await discard(db, row, now);
    return null;
  }
  if (!row && !choice) return null;

  const link = row ? await toLink(row) : null;
  const [transaction] = link?.transactionId
    ? await rowsOf(db, "SELECT * FROM transactions WHERE id = ?", [link.transactionId])
    : [];
  const accountId = choice?.accountId ?? (transaction?.account_id as number | undefined) ?? link!.accountId;
  const currencies = {
    groupCurrency,
    baseCurrency: choice?.baseCurrency ?? link!.baseCurrency,
    rate: choice?.rate ?? link!.rate,
  };
  const myShare = expense.shares.find((s) => s.memberId === meId)?.amount ?? 0;
  const paid = expense.paidByMemberId === meId ? expense.amount : 0;
  // Nothing of this expense involves the user, and there is nothing to remember.
  if (!link && !referenceAmount(myShare, paid)) return null;

  const { amount, adjustment } = expenseFigures(myShare, paid, currencies);
  const before = transaction && !transaction.deleted_at ? await decryptAmount(transaction.amount) : 0;
  const note = linkNote(expense.title, myShare, currencies);
  let transactionId: number | null = transaction?.id ?? null;

  if (amount > 0) {
    const values = {
      account_id: accountId,
      amount: await encryptAmount(amount),
      type: "expense",
      date: expense.date,
      updated_at: now,
      deleted_at: null,
      is_synced: 0,
    };
    if (transaction) {
      const current: string | null = transaction.note ? await decrypt(transaction.note) : null;
      const next = followedNote(current, link!.note, note);
      await updateRow(db, "transactions", transaction.id, {
        ...values,
        note: next ? await encrypt(next) : null,
      });
    } else {
      transactionId = await insertRow(db, "transactions", { ...values, note: await encrypt(note), created_at: now });
    }
  } else if (transactionId) {
    await removeTransaction(db, transactionId, now);
  }

  await saveLink(db, now, row, {
    expense_id: expense.id,
    transaction_id: transactionId,
    account_id: accountId,
    base_currency: currencies.baseCurrency,
    rate: currencies.rate,
    adjustment: await encryptAmount(adjustment),
    // Only a note that reached the transaction counts as written
    note: await encrypt(amount > 0 ? note : (link?.note ?? note)),
  });
  return link ? { before, after: amount, currency: currencies.baseCurrency } : null;
}

export async function removeExpenseLink(db: Db, now: string, expenseId: number) {
  const rows = await rowsOf(db, "SELECT * FROM split_links WHERE expense_id = ? AND deleted_at IS NULL", [expenseId]);
  for (const row of rows) await discard(db, row, now);
}

export async function addSettlementLink(
  db: Db,
  now: string,
  settlement: { id: number; amount: number; iPaid: boolean; iReceived: boolean },
  groupCurrency: string,
  choice: SplitLinkChoice,
) {
  checkChoice(choice);
  if (!choice) return;
  if (!settlement.iPaid && !settlement.iReceived) {
    throw new SplitRuleError("Only your own repayments can go into your accounts.");
  }
  const adjustment = settlementAdjustment(settlement.amount, settlement.iReceived, { groupCurrency, ...choice });
  await saveLink(db, now, undefined, {
    settlement_id: settlement.id,
    account_id: choice.accountId,
    base_currency: choice.baseCurrency,
    rate: choice.rate,
    adjustment: await encryptAmount(adjustment),
  });
}

export async function removeSettlementLink(db: Db, now: string, settlementId: number) {
  const rows = await rowsOf(db, "SELECT * FROM split_links WHERE settlement_id = ? AND deleted_at IS NULL", [settlementId]);
  for (const row of rows) await discard(db, row, now);
}

const GROUP_LINKS = `SELECT l.*, t.account_id AS transaction_account_id,
    t.deleted_at AS transaction_deleted, COALESCE(e.deleted_at, s.deleted_at) AS entry_deleted
  FROM split_links l
  LEFT JOIN split_expenses e ON e.id = l.expense_id
  LEFT JOIN split_settlements s ON s.id = l.settlement_id
  LEFT JOIN transactions t ON t.id = l.transaction_id
  WHERE l.deleted_at IS NULL AND COALESCE(e.group_id, s.group_id) = ?
  ORDER BY l.updated_at DESC, l.id DESC`;

/** What a link currently records, to tell whether a sync changed anything. */
async function recorded(db: Db, expenseId: number) {
  const [row] = await rowsOf(
    db,
    `SELECT l.adjustment, t.amount, t.note, t.date, t.account_id, t.deleted_at
     FROM split_links l LEFT JOIN transactions t ON t.id = l.transaction_id
     WHERE l.expense_id = ? AND l.deleted_at IS NULL`,
    [expenseId],
  );
  if (!row) return null;
  const hasTransaction = !!row.amount && !row.deleted_at;
  return {
    hasTransaction,
    values: JSON.stringify([
      await decryptAmount(row.adjustment),
      hasTransaction ? [await decryptAmount(row.amount), row.note ? await decrypt(row.note) : null, row.date, row.account_id] : null,
    ]),
  };
}

/**
 * Brings back the link of a transaction that was unlinked but is still there, so
 * syncing again updates it instead of adding a second one.
 */
async function reviveLink(db: Db, now: string, expenseId: number): Promise<boolean> {
  const [row] = await rowsOf(
    db,
    `SELECT l.id FROM split_links l
     JOIN transactions t ON t.id = l.transaction_id AND t.deleted_at IS NULL
     JOIN accounts a ON a.id = t.account_id AND a.deleted_at IS NULL
     WHERE l.expense_id = ? AND l.deleted_at IS NOT NULL
     ORDER BY l.updated_at DESC, l.id DESC LIMIT 1`,
    [expenseId],
  );
  if (row) await updateRow(db, "split_links", row.id, { deleted_at: null, updated_at: now });
  return !!row;
}

/**
 * Makes the user's expenses match the whole group: missing records are added,
 * different ones updated, and those of deleted entries removed. Records already
 * there keep their account and rate; `choice` is for new ones.
 */
export async function reconcileGroup(
  db: Db,
  now: string,
  group: SplitGroup,
  choice: NonNullable<SplitLinkChoice>,
): Promise<SplitSyncResult> {
  checkChoice(choice);
  const result = { added: 0, updated: 0, removed: 0 };
  const meId = group.members.find((m) => m.isMe)?.id;
  const links = await rowsOf(db, GROUP_LINKS, [group.id]);
  for (const row of links) {
    if (row.entry_deleted) {
      await discard(db, row, now);
      result.removed++;
    }
  }

  for (const expense of group.expenses) {
    const myShare = expense.shares.find((s) => s.memberId === meId)?.amount ?? 0;
    const paid = expense.paidByMemberId === meId ? expense.amount : 0;
    const linked = links.some((l) => l.expense_id === expense.id) || (await reviveLink(db, now, expense.id));
    if (!linked && !referenceAmount(myShare, paid)) continue;
    const before = await recorded(db, expense.id);
    await syncExpenseLink(db, now, expense, group.currency, meId, linked ? undefined : choice);
    const after = await recorded(db, expense.id);
    if (!before) result.added++;
    else if (before.hasTransaction && !after?.hasTransaction) result.removed++;
    else if (before.values !== after?.values) result.updated++;
  }

  // Repayments cannot be edited, so only missing ones need anything
  for (const s of group.settlements) {
    const iPaid = s.fromMemberId === meId;
    const iReceived = s.toMemberId === meId;
    if ((iPaid || iReceived) && !links.some((l) => l.settlement_id === s.id)) {
      await addSettlementLink(db, now, { id: s.id, amount: s.amount, iPaid, iReceived }, group.currency, choice);
      result.added++;
    }
  }
  return result;
}

export async function removeGroupLinks(db: Db, now: string, groupId: number) {
  for (const row of await rowsOf(db, GROUP_LINKS, [groupId])) await discard(db, row, now);
}

/** Newest first, so the first match is the last rate and account used. */
export async function findGroupLinks(groupId: number): Promise<SplitLink[]> {
  const db = await getDatabase();
  const rows = await rowsOf(db, GROUP_LINKS, [groupId]);
  return Promise.all(rows.map((row) => toLink({ ...row, account_id: row.transaction_account_id ?? row.account_id })));
}

async function readTransactionLink(db: Db, transactionId: number) {
  const [row] = await rowsOf(
    db,
    `SELECT l.*, g.id AS group_id, g.name AS group_name, g.currency AS group_currency,
            g.deleted_at AS group_deleted, g.closed_at AS group_closed, g.sync_state, e.deleted_at AS expense_deleted,
            e.paid_by_member_id, e.amount AS expense_amount, s.amount AS share_amount,
            m.id AS me_id
     FROM split_links l
     JOIN split_expenses e ON e.id = l.expense_id
     JOIN split_groups g ON g.id = e.group_id
     LEFT JOIN split_members m ON m.group_id = g.id AND m.is_me = 1 AND m.deleted_at IS NULL
     LEFT JOIN split_shares s ON s.expense_id = e.id AND s.member_id = m.id AND s.deleted_at IS NULL
     WHERE l.transaction_id = ? AND l.deleted_at IS NULL`,
    [transactionId],
  );
  return row;
}

export async function findTransactionLink(transactionId: number): Promise<TransactionLink | null> {
  const row = await readTransactionLink(await getDatabase(), transactionId);
  if (!row) return null;
  return {
    linkId: row.id,
    groupId: row.group_id,
    groupName: await decrypt(row.group_name),
    expenseId: row.expense_id,
    closed: !row.group_deleted && !!row.group_closed,
    paused: !row.group_deleted && !row.expense_deleted && row.sync_state === "paused",
    following: !row.group_deleted && !row.expense_deleted && row.sync_state !== "paused",
    sameCurrency: row.base_currency === row.group_currency,
    adjustment: await decryptAmount(row.adjustment),
    baseCurrency: row.base_currency,
  };
}

/**
 * Applies the user's own edit of a linked transaction to its link, or refuses it.
 * A corrected amount in another currency also corrects the rate.
 */
export async function onTransactionEdited(
  db: Db,
  now: string,
  before: { id: number; amount: string; date: string; type: string },
  input: UpdateTransactionInput,
) {
  const row = await readTransactionLink(db, before.id);
  if (!row) return;
  const values: Record<string, string | number> = {};
  if (input.account_id !== undefined) values.account_id = input.account_id;

  if (!row.group_deleted && !row.expense_deleted && row.sync_state !== "paused") {
    const oldAmount = await decryptAmount(before.amount);
    const changed = {
      amount: input.amount !== undefined && input.amount !== oldAmount,
      date: input.date !== undefined && input.date !== before.date,
      type: input.type !== undefined && input.type !== before.type,
    };
    const reason = lockedChange(changed, row.base_currency === row.group_currency);
    if (reason) throw new SplitRuleError(reason);
    if (changed.amount) {
      const myShare = await decryptAmount(row.share_amount);
      const paid = row.paid_by_member_id === row.me_id ? await decryptAmount(row.expense_amount) : 0;
      const rate = rateFrom(input.amount!, myShare, row.group_currency);
      const currencies = { groupCurrency: row.group_currency, baseCurrency: row.base_currency, rate };
      values.rate = rate;
      values.adjustment = await encryptAmount(adjustmentFor(input.amount!, paid, currencies));
    }
  }
  if (Object.keys(values).length > 0) {
    await updateRow(db, "split_links", row.id, { ...values, updated_at: now });
  }
}

/** Unlinking and deleting a transaction both end its link and its balance change. */
export async function removeTransactionLinks(db: Db, now: string, transactionId: number) {
  await db.runAsync(
    "UPDATE split_links SET deleted_at = ?, updated_at = ? WHERE transaction_id = ? AND deleted_at IS NULL",
    [now, now, transactionId],
  );
}

export async function unlinkTransaction(transactionId: number) {
  await removeTransactionLinks(await getDatabase(), new Date().toISOString(), transactionId);
}

export async function removeAccountLinks(db: Db, now: string, accountId: number) {
  await db.runAsync(
    "UPDATE split_links SET deleted_at = ?, updated_at = ? WHERE account_id = ? AND deleted_at IS NULL",
    [now, now, accountId],
  );
}

export async function findAccountAdjustments(accountId: number): Promise<AccountAdjustment[]> {
  const db = await getDatabase();
  const rows = await rowsOf(
    db,
    `SELECT l.id, l.adjustment, l.settlement_id, e.title, g.name AS group_name,
            COALESCE(e.date, s.date) AS date
     FROM split_links l
     LEFT JOIN split_expenses e ON e.id = l.expense_id
     LEFT JOIN split_settlements s ON s.id = l.settlement_id
     JOIN split_groups g ON g.id = COALESCE(e.group_id, s.group_id)
     WHERE l.account_id = ? AND l.deleted_at IS NULL
     ORDER BY date DESC, l.id DESC`,
    [accountId],
  );
  const all = await Promise.all(
    rows.map(async (row) => ({
      id: row.id as number,
      label: `${row.settlement_id ? "Repayment" : await decrypt(row.title)} · ${await decrypt(row.group_name)}`,
      date: row.date as string,
      amount: await decryptAmount(row.adjustment),
    })),
  );
  return all.filter((a) => a.amount !== 0);
}
