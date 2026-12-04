import { log } from "@/utils/logger";
import * as SQLite from "expo-sqlite";

/** Migration 015: a finished group can be closed, and reopened, without deleting it. */
export async function addSplitGroupClosed(db: SQLite.SQLiteDatabase): Promise<void> {
  log("Running migration: 015_add_split_group_closed");

  const tableInfo = await db.getAllAsync<{ name: string }>("PRAGMA table_info(split_groups)");
  if (!tableInfo.some((column) => column.name === "closed_at")) {
    await db.execAsync("ALTER TABLE split_groups ADD COLUMN closed_at TEXT");
  }
}
