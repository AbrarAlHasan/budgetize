import { log } from '@/utils/logger';
import * as SQLite from 'expo-sqlite';

/**
 * Migration 011: Add opening_balance to accounts.
 *
 * Money that was in the account before its first recorded transaction.
 * Encrypted like the other amounts; negative means money owed. NULL means not set,
 * so existing accounts keep the balance they had.
 */
export async function addOpeningBalanceToAccounts(db: SQLite.SQLiteDatabase): Promise<void> {
  log('Running migration: 011_add_opening_balance_to_accounts');

  const tableInfo = await db.getAllAsync<{ name: string }>('PRAGMA table_info(accounts)');
  if (!tableInfo.some((col) => col.name === 'opening_balance')) {
    await db.execAsync('ALTER TABLE accounts ADD COLUMN opening_balance TEXT');
  }
}
