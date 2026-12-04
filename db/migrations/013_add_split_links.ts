import { log } from "@/utils/logger";
import * as SQLite from "expo-sqlite";

/**
 * Migration 013: records of a group entry in the user's own accounts.
 *
 * A link belongs to an expense or a repayment. `adjustment` (encrypted) changes
 * the account balance without counting as income or spending. `rate` converts the
 * group currency into `base_currency`, the app currency when the link was made.
 * `note` (encrypted) is the note last written to the transaction.
 */
export async function addSplitLinks(db: SQLite.SQLiteDatabase): Promise<void> {
  log("Running migration: 013_add_split_links");

  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS split_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uid TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      expense_id INTEGER REFERENCES split_expenses(id),
      settlement_id INTEGER REFERENCES split_settlements(id),
      transaction_id INTEGER REFERENCES transactions(id),
      account_id INTEGER NOT NULL REFERENCES accounts(id),
      base_currency TEXT NOT NULL,
      rate REAL NOT NULL,
      adjustment TEXT NOT NULL,
      note TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_split_links_account ON split_links(account_id);
    CREATE INDEX IF NOT EXISTS idx_split_links_transaction ON split_links(transaction_id);
    CREATE INDEX IF NOT EXISTS idx_split_links_expense ON split_links(expense_id);
  `);
}
