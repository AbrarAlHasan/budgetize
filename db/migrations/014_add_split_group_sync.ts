import { log } from "@/utils/logger";
import * as SQLite from "expo-sqlite";

/**
 * Migration 014: syncing a whole group with the user's expenses.
 *
 * `sync_state` is 'off', 'on' or 'paused'. The account and rate are the ones new
 * records are made with.
 */
const COLUMNS = [
  ["sync_state", "TEXT NOT NULL DEFAULT 'off'"],
  ["sync_account_id", "INTEGER"],
  ["sync_base_currency", "TEXT"],
  ["sync_rate", "REAL"],
];

export async function addSplitGroupSync(db: SQLite.SQLiteDatabase): Promise<void> {
  log("Running migration: 014_add_split_group_sync");

  const tableInfo = await db.getAllAsync<{ name: string }>("PRAGMA table_info(split_groups)");
  for (const [name, definition] of COLUMNS) {
    if (!tableInfo.some((column) => column.name === name)) {
      await db.execAsync(`ALTER TABLE split_groups ADD COLUMN ${name} ${definition}`);
    }
  }
}
