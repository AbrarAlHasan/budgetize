import { log } from "@/utils/logger";
import * as SQLite from "expo-sqlite";

/**
 * Migration 012: Group expenses.
 *
 * `uid` identifies a row across devices and deletions are marked rather than
 * removed, so the data can be synced later without reshaping it.
 * Money is encrypted text holding an integer in the currency's smallest unit.
 */
const common = `
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT`;

export async function addSplitGroups(db: SQLite.SQLiteDatabase): Promise<void> {
  log("Running migration: 012_add_split_groups");

  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS split_groups (${common},
      name TEXT NOT NULL,
      currency TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS split_members (${common},
      group_id INTEGER NOT NULL REFERENCES split_groups(id),
      name TEXT NOT NULL,
      is_me INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS split_expenses (${common},
      group_id INTEGER NOT NULL REFERENCES split_groups(id),
      title TEXT NOT NULL,
      amount TEXT NOT NULL,
      paid_by_member_id INTEGER NOT NULL REFERENCES split_members(id),
      date TEXT NOT NULL,
      split_type TEXT NOT NULL CHECK (split_type IN ('equal', 'exact', 'shares')),
      note TEXT
    );
    CREATE TABLE IF NOT EXISTS split_shares (${common},
      expense_id INTEGER NOT NULL REFERENCES split_expenses(id),
      member_id INTEGER NOT NULL REFERENCES split_members(id),
      weight REAL NOT NULL DEFAULT 1,
      amount TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS split_settlements (${common},
      group_id INTEGER NOT NULL REFERENCES split_groups(id),
      from_member_id INTEGER NOT NULL REFERENCES split_members(id),
      to_member_id INTEGER NOT NULL REFERENCES split_members(id),
      amount TEXT NOT NULL,
      date TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_split_members_group ON split_members(group_id);
    CREATE INDEX IF NOT EXISTS idx_split_expenses_group ON split_expenses(group_id);
    CREATE INDEX IF NOT EXISTS idx_split_shares_expense ON split_shares(expense_id);
    CREATE INDEX IF NOT EXISTS idx_split_settlements_group ON split_settlements(group_id);
  `);
}
