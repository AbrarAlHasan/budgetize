import type {
  SaveSplitExpenseInput,
  SaveSplitGroupInput,
  SaveSplitSettlementInput,
  SplitGroup,
  SplitLinkChoice,
  SplitSyncResult,
} from "@/db/schema/types";
import { getDatabase } from "@/db/sqlite/db";
import { decrypt, decryptAmount, encrypt, encryptAmount } from "@/services/encryption";
import { randomUUID } from "expo-crypto";
import {
  addSettlementLink,
  reconcileGroup,
  removeExpenseLink,
  removeGroupLinks,
  removeSettlementLink,
  SplitRuleError,
  syncExpenseLink,
  type BudgetChange,
} from "./split-link.repository";

type Db = Awaited<ReturnType<typeof getDatabase>>;
type Row = Record<string, any>;

export { SplitRuleError };

async function inTransaction<T>(task: (db: Db, now: string) => Promise<T>): Promise<T> {
  const db = await getDatabase();
  await db.execAsync("BEGIN TRANSACTION");
  try {
    const result = await task(db, new Date().toISOString());
    await db.execAsync("COMMIT");
    return result;
  } catch (error) {
    await db.execAsync("ROLLBACK");
    throw error;
  }
}

async function insert(db: Db, table: string, now: string, values: Record<string, string | number | null>) {
  const row = { ...values, uid: randomUUID(), created_at: now, updated_at: now };
  const names = Object.keys(row);
  const result = await db.runAsync(
    `INSERT INTO ${table} (${names.join(",")}) VALUES (${names.map(() => "?").join(",")})`,
    Object.values(row),
  );
  return result.lastInsertRowId;
}

async function update(db: Db, table: string, id: number, now: string, values: Record<string, string | number | null>) {
  const names = Object.keys(values);
  await db.runAsync(
    `UPDATE ${table} SET ${names.map((n) => `${n} = ?`).join(", ")}, updated_at = ? WHERE id = ?`,
    [...Object.values(values), now, id],
  );
}

const softDelete = (db: Db, table: string, id: number, now: string) =>
  update(db, table, id, now, { deleted_at: now });

const live = (db: Db, sql: string, params: number[] = []) => db.getAllAsync<Row>(sql, params);

async function loadGroup(db: Db, row: Row): Promise<SplitGroup> {
  const id = row.id as number;
  const [members, expenses, shares, settlements] = await Promise.all([
    live(db, "SELECT * FROM split_members WHERE group_id = ? AND deleted_at IS NULL ORDER BY id", [id]),
    live(db, "SELECT * FROM split_expenses WHERE group_id = ? AND deleted_at IS NULL ORDER BY date DESC, id DESC", [id]),
    live(
      db,
      `SELECT s.* FROM split_shares s JOIN split_expenses e ON e.id = s.expense_id
       WHERE e.group_id = ? AND e.deleted_at IS NULL AND s.deleted_at IS NULL ORDER BY s.member_id`,
      [id],
    ),
    live(db, "SELECT * FROM split_settlements WHERE group_id = ? AND deleted_at IS NULL ORDER BY date DESC, id DESC", [id]),
  ]);

  const decryptedShares = await Promise.all(
    shares.map(async (s) => ({
      expenseId: s.expense_id as number,
      memberId: s.member_id as number,
      weight: s.weight as number,
      amount: await decryptAmount(s.amount),
    })),
  );

  return {
    id,
    name: await decrypt(row.name),
    currency: row.currency,
    closedAt: row.closed_at ?? null,
    sync: {
      state: row.sync_state,
      accountId: row.sync_account_id,
      baseCurrency: row.sync_base_currency,
      rate: row.sync_rate,
    },
    members: await Promise.all(
      members.map(async (m) => ({ id: m.id as number, name: await decrypt(m.name), isMe: m.is_me === 1 })),
    ),
    expenses: await Promise.all(
      expenses.map(async (e) => ({
        id: e.id as number,
        title: await decrypt(e.title),
        amount: await decryptAmount(e.amount),
        paidByMemberId: e.paid_by_member_id as number,
        date: e.date,
        splitType: e.split_type,
        note: e.note ? await decrypt(e.note) : null,
        shares: decryptedShares
          .filter((s) => s.expenseId === e.id)
          .map(({ memberId, weight, amount }) => ({ memberId, weight, amount })),
      })),
    ),
    settlements: await Promise.all(
      settlements.map(async (s) => ({
        id: s.id as number,
        fromMemberId: s.from_member_id as number,
        toMemberId: s.to_member_id as number,
        amount: await decryptAmount(s.amount),
        date: s.date,
      })),
    ),
  };
}

async function assertMembers(db: Db, groupId: number, memberIds: number[]) {
  const rows = await live(db, "SELECT id FROM split_members WHERE group_id = ? AND deleted_at IS NULL", [groupId]);
  const known = new Set(rows.map((r) => r.id));
  if (!memberIds.every((id) => known.has(id))) {
    throw new SplitRuleError("Someone in this entry is no longer in the group.");
  }
}

async function isMemberUsed(db: Db, memberId: number): Promise<boolean> {
  const rows = await live(
    db,
    `SELECT 1 FROM split_expenses WHERE paid_by_member_id = ? AND deleted_at IS NULL
     UNION ALL SELECT 1 FROM split_shares s JOIN split_expenses e ON e.id = s.expense_id
       WHERE s.member_id = ? AND s.deleted_at IS NULL AND e.deleted_at IS NULL
     UNION ALL SELECT 1 FROM split_settlements
       WHERE (from_member_id = ? OR to_member_id = ?) AND deleted_at IS NULL
     LIMIT 1`,
    [memberId, memberId, memberId, memberId],
  );
  return rows.length > 0;
}

async function groupContext(db: Db, groupId: number) {
  const [group] = await live(db, "SELECT currency, sync_state FROM split_groups WHERE id = ?", [groupId]);
  const [me] = await live(db, "SELECT id FROM split_members WHERE group_id = ? AND is_me = 1 AND deleted_at IS NULL", [groupId]);
  return {
    currency: group.currency as string,
    meId: me?.id as number | undefined,
    syncState: group.sync_state as SplitGroup["sync"]["state"],
  };
}

const CLOSED = "This group is closed. Reopen it to make changes.";

async function assertOpen(db: Db, groupId: number) {
  const rows = await live(db, "SELECT 1 FROM split_groups WHERE id = ? AND closed_at IS NOT NULL", [groupId]);
  if (rows.length > 0) throw new SplitRuleError(CLOSED);
}

/** The group an expense or repayment belongs to. */
async function groupOf(db: Db, table: "split_expenses" | "split_settlements", id: number) {
  const [row] = await live(db, `SELECT group_id FROM ${table} WHERE id = ?`, [id]);
  return row.group_id as number;
}

/** The rate typed last is the one offered for the next new record. */
async function rememberRate(db: Db, groupId: number, now: string, state: string, choice: SplitLinkChoice) {
  if (state === "on" && choice) {
    await update(db, "split_groups", groupId, now, { sync_base_currency: choice.baseCurrency, sync_rate: choice.rate });
  }
}

/** Whether the group of an entry has its sync stopped. */
async function isPaused(db: Db, table: "split_expenses" | "split_settlements", id: number) {
  const rows = await live(
    db,
    `SELECT 1 FROM ${table} x JOIN split_groups g ON g.id = x.group_id WHERE x.id = ? AND g.sync_state = 'paused'`,
    [id],
  );
  return rows.length > 0;
}

export const splitRepository = {
  async findAll(): Promise<SplitGroup[]> {
    const db = await getDatabase();
    const rows = await live(db, "SELECT * FROM split_groups WHERE deleted_at IS NULL ORDER BY created_at DESC, id DESC");
    return Promise.all(rows.map((row) => loadGroup(db, row)));
  },

  async findById(id: number): Promise<SplitGroup | null> {
    const db = await getDatabase();
    const [row] = await live(db, "SELECT * FROM split_groups WHERE id = ? AND deleted_at IS NULL", [id]);
    return row ? loadGroup(db, row) : null;
  },

  /** Creates or updates a group and its members. Returns the group id. */
  async saveGroup(input: SaveSplitGroupInput): Promise<number> {
    const name = input.name.trim();
    const members = input.members.map((m) => ({ ...m, name: m.name.trim() }));
    if (!name) {
      throw new SplitRuleError("Give the group a name.");
    }
    if (members.length < 2 || members.some((m) => !m.name)) {
      throw new SplitRuleError("A group needs at least two named people.");
    }
    if (new Set(members.map((m) => m.name.toLowerCase())).size !== members.length) {
      throw new SplitRuleError("Two people have the same name.");
    }
    if (members.filter((m) => m.isMe).length !== 1) {
      throw new SplitRuleError("Exactly one person in the group has to be you.");
    }
    // Encryption is done first so the transaction stays short
    const encryptedName = await encrypt(name);
    const encrypted = await Promise.all(members.map(async (m) => ({ ...m, secret: await encrypt(m.name) })));

    return inTransaction(async (db, now) => {
      let groupId = input.id;
      if (groupId) {
        await assertOpen(db, groupId);
        const [current] = await live(db, "SELECT currency FROM split_groups WHERE id = ?", [groupId]);
        if (current.currency !== input.currency) {
          const used = await live(
            db,
            `SELECT 1 FROM split_expenses WHERE group_id = ? AND deleted_at IS NULL
             UNION ALL SELECT 1 FROM split_settlements WHERE group_id = ? AND deleted_at IS NULL LIMIT 1`,
            [groupId, groupId],
          );
          if (used.length > 0) {
            throw new SplitRuleError("The currency cannot change once the group has entries.");
          }
        }
        await update(db, "split_groups", groupId, now, {
          name: encryptedName,
          currency: input.currency,
          // A rate for the old currency means nothing in the new one
          ...(current.currency !== input.currency ? { sync_state: "off", sync_rate: null } : {}),
        });
      } else {
        groupId = await insert(db, "split_groups", now, { name: encryptedName, currency: input.currency });
      }

      const existing = await live(db, "SELECT id FROM split_members WHERE group_id = ? AND deleted_at IS NULL", [groupId]);
      const kept = new Set(members.map((m) => m.id));
      for (const { id } of existing) {
        if (!kept.has(id)) {
          if (await isMemberUsed(db, id)) {
            throw new SplitRuleError("Someone with expenses or repayments cannot be removed.");
          }
          await softDelete(db, "split_members", id, now);
        }
      }
      for (const member of encrypted) {
        const values = { name: member.secret, is_me: member.isMe ? 1 : 0 };
        if (member.id) {
          await update(db, "split_members", member.id, now, values);
        } else {
          await insert(db, "split_members", now, { ...values, group_id: groupId });
        }
      }
      return groupId;
    });
  },

  /** Records in the user's accounts stay unless `removeRecords` is set. */
  async deleteGroup(id: number, { removeRecords = false } = {}): Promise<void> {
    await inTransaction(async (db, now) => {
      if (removeRecords) await removeGroupLinks(db, now, id);
      await softDelete(db, "split_groups", id, now);
    });
  },

  /** Closing keeps entries, sync and records as they are; reopening carries on from there. */
  async setClosed(id: number, closed: boolean): Promise<void> {
    const db = await getDatabase();
    const now = new Date().toISOString();
    await update(db, "split_groups", id, now, { closed_at: closed ? now : null });
  },

  async saveExpense(input: SaveSplitExpenseInput): Promise<BudgetChange | null> {
    const total = input.shares.reduce((sum, s) => sum + s.amount, 0);
    if (!input.title.trim()) {
      throw new SplitRuleError("Add a title.");
    }
    if (input.amount <= 0 || total !== input.amount) {
      throw new SplitRuleError("The split has to add up to the amount.");
    }
    const values = {
      title: await encrypt(input.title.trim()),
      amount: await encryptAmount(input.amount),
      paid_by_member_id: input.paidByMemberId,
      date: input.date,
      split_type: input.splitType,
      note: input.note?.trim() ? await encrypt(input.note.trim()) : null,
    };
    const shares = await Promise.all(
      input.shares.map(async (s) => ({ member_id: s.memberId, weight: s.weight, amount: await encryptAmount(s.amount) })),
    );

    return inTransaction(async (db, now) => {
      await assertOpen(db, input.groupId);
      await assertMembers(db, input.groupId, [input.paidByMemberId, ...input.shares.map((s) => s.memberId)]);
      let expenseId = input.id;
      if (expenseId) {
        await update(db, "split_expenses", expenseId, now, values);
        await db.runAsync(
          "UPDATE split_shares SET deleted_at = ?, updated_at = ? WHERE expense_id = ? AND deleted_at IS NULL",
          [now, now, expenseId],
        );
      } else {
        expenseId = await insert(db, "split_expenses", now, { ...values, group_id: input.groupId });
      }
      for (const share of shares) {
        await insert(db, "split_shares", now, { ...share, expense_id: expenseId });
      }
      const { currency, meId, syncState } = await groupContext(db, input.groupId);
      if (syncState === "paused") return null;
      await rememberRate(db, input.groupId, now, syncState, input.link);
      const expense = { ...input, id: expenseId!, title: input.title.trim() };
      return syncExpenseLink(db, now, expense, currency, meId, input.link);
    });
  },

  async deleteExpense(id: number): Promise<void> {
    await inTransaction(async (db, now) => {
      await assertOpen(db, await groupOf(db, "split_expenses", id));
      if (!(await isPaused(db, "split_expenses", id))) await removeExpenseLink(db, now, id);
      await softDelete(db, "split_expenses", id, now);
    });
  },

  async addSettlement(input: SaveSplitSettlementInput): Promise<void> {
    if (input.amount <= 0 || input.fromMemberId === input.toMemberId) {
      throw new SplitRuleError("Choose two different people and an amount.");
    }
    const amount = await encryptAmount(input.amount);
    await inTransaction(async (db, now) => {
      await assertOpen(db, input.groupId);
      await assertMembers(db, input.groupId, [input.fromMemberId, input.toMemberId]);
      const id = await insert(db, "split_settlements", now, {
        group_id: input.groupId,
        from_member_id: input.fromMemberId,
        to_member_id: input.toMemberId,
        amount,
        date: input.date,
      });
      const { currency, meId, syncState } = await groupContext(db, input.groupId);
      if (syncState === "paused") return;
      await rememberRate(db, input.groupId, now, syncState, input.link);
      await addSettlementLink(
        db,
        now,
        { id, amount: input.amount, iPaid: input.fromMemberId === meId, iReceived: input.toMemberId === meId },
        currency,
        input.link,
      );
    });
  },

  async deleteSettlement(id: number): Promise<void> {
    await inTransaction(async (db, now) => {
      await assertOpen(db, await groupOf(db, "split_settlements", id));
      if (!(await isPaused(db, "split_settlements", id))) await removeSettlementLink(db, now, id);
      await softDelete(db, "split_settlements", id, now);
    });
  },

  /** Starts, or starts again, the sync of a whole group with the user's expenses. */
  async startSync(groupId: number, choice: NonNullable<SplitLinkChoice>): Promise<SplitSyncResult> {
    return inTransaction(async (db, now) => {
      const [row] = await live(db, "SELECT * FROM split_groups WHERE id = ? AND deleted_at IS NULL", [groupId]);
      if (!row) throw new SplitRuleError("This group is no longer here.");
      await assertOpen(db, groupId);
      const account = await live(db, "SELECT 1 FROM accounts WHERE id = ? AND deleted_at IS NULL", [choice.accountId]);
      if (account.length === 0) throw new SplitRuleError("Choose an account.");
      await update(db, "split_groups", groupId, now, {
        sync_state: "on",
        sync_account_id: choice.accountId,
        sync_base_currency: choice.baseCurrency,
        sync_rate: choice.rate,
      });
      return reconcileGroup(db, now, await loadGroup(db, row), choice);
    });
  },

  async stopSync(groupId: number): Promise<void> {
    const db = await getDatabase();
    await assertOpen(db, groupId);
    await update(db, "split_groups", groupId, new Date().toISOString(), { sync_state: "paused" });
  },

  /** Deletes everything the group put into the user's expenses and turns sync off. */
  async removeSync(groupId: number): Promise<void> {
    await inTransaction(async (db, now) => {
      await assertOpen(db, groupId);
      await removeGroupLinks(db, now, groupId);
      await update(db, "split_groups", groupId, now, {
        sync_state: "off",
        sync_account_id: null,
        sync_base_currency: null,
        sync_rate: null,
      });
    });
  },
};
