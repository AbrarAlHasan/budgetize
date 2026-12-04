import { getDatabase } from "@/db/sqlite/db";

/**
 * Clears all data from the database
 * This will delete all transactions, accounts, categories, tags, and transaction_tags
 *
 * @returns Promise that resolves when database is cleared
 */
export async function clearDatabase(): Promise<void> {
  const db = await getDatabase();
  const tables = [
    "transaction_tags",
    "transactions",
    "accounts",
    "tags",
    "categories",
    "exchanges",
    "exchange_installments",
    "exchange_reminders",
    "upi_preferences",
    "split_groups",
    "split_members",
    "split_expenses",
    "split_shares",
    "split_settlements",
    "split_links",
  ];

  // Use transaction for atomicity
  await db.execAsync("BEGIN TRANSACTION");

  try {
    for (const table of tables) {
      await db.runAsync(`DELETE FROM ${table}`);
    }
    await db.execAsync("COMMIT");
  } catch (error) {
    await db.execAsync("ROLLBACK");
    throw error;
  }
}
