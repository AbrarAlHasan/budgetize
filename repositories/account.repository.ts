import { BaseRepository } from './base.repository';
import type { Account, CreateAccountInput, DecryptedAccount, UpdateAccountInput } from '@/db/schema/types';
import { logError } from '@/utils/logger';
import { encrypt, decrypt, encryptAmount, decryptAmount } from '@/services/encryption';
import { getDatabase } from '@/db/sqlite/db';
import { removeAccountLinks } from './split-link.repository';
import * as SQLite from 'expo-sqlite';

export class AccountRepository extends BaseRepository<Account> {
  protected tableName = 'accounts';
  protected primaryKey = 'id';

  async create(input: CreateAccountInput): Promise<Account> {
    // Encrypt sensitive fields
    const encryptedName = await encrypt(input.name);
    const encryptedBankName = input.bank_name ? await encrypt(input.bank_name) : null;
    const encryptedCreditLimit = input.credit_limit !== null && input.credit_limit !== undefined 
      ? await encryptAmount(input.credit_limit) 
      : null;
    const encryptedOpeningBalance = input.opening_balance !== null && input.opening_balance !== undefined
      ? await encryptAmount(input.opening_balance)
      : null;
    const encryptedBillingStartDate = input.billing_start_date ? await encrypt(input.billing_start_date) : null;
    const encryptedBillingEndDate = input.billing_end_date ? await encrypt(input.billing_end_date) : null;
    const encryptedPaymentDueDate = input.payment_due_date ? await encrypt(input.payment_due_date) : null;

    const db = await getDatabase();
    await db.execAsync('BEGIN TRANSACTION');

    try {
      const now = new Date().toISOString();
      const currency = input.currency || 'INR'; // Default to INR if not provided
      const result = await db.runAsync(
        `INSERT INTO ${this.tableName} 
         (name, type, currency, bank_name, credit_limit, opening_balance, billing_start_date, billing_end_date, payment_due_date, created_at, updated_at, is_synced)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        [
          encryptedName,
          input.type,
          currency,
          encryptedBankName,
          encryptedCreditLimit,
          encryptedOpeningBalance,
          encryptedBillingStartDate,
          encryptedBillingEndDate,
          encryptedPaymentDueDate,
          now,
          now,
        ]
      );

      await db.execAsync('COMMIT');

      const account = await this.findById(result.lastInsertRowId);
      if (!account) {
        throw new Error('Failed to create account');
      }
      return account;
    } catch (error) {
      await db.execAsync('ROLLBACK');
      logError('Error creating account:', error);
      throw new Error(error instanceof Error ? error.message : 'Failed to create account');
    }
  }

  async update(input: UpdateAccountInput): Promise<Account> {
    const db = await getDatabase();
    await db.execAsync('BEGIN TRANSACTION');

    try {
      const updateData: any = {};
      
      if (input.type !== undefined) updateData.type = input.type;
      if (input.currency !== undefined) updateData.currency = input.currency;
      
      // Encrypt fields if provided
      if (input.name !== undefined) {
        updateData.name = await encrypt(input.name);
      }
      if (input.bank_name !== undefined) {
        updateData.bank_name = input.bank_name ? await encrypt(input.bank_name) : null;
      }
      if (input.credit_limit !== undefined) {
        updateData.credit_limit = input.credit_limit !== null && input.credit_limit !== undefined
          ? await encryptAmount(input.credit_limit)
          : null;
      }
      if (input.opening_balance !== undefined) {
        updateData.opening_balance = input.opening_balance !== null
          ? await encryptAmount(input.opening_balance)
          : null;
      }
      if (input.billing_start_date !== undefined) {
        updateData.billing_start_date = input.billing_start_date ? await encrypt(input.billing_start_date) : null;
      }
      if (input.billing_end_date !== undefined) {
        updateData.billing_end_date = input.billing_end_date ? await encrypt(input.billing_end_date) : null;
      }
      if (input.payment_due_date !== undefined) {
        updateData.payment_due_date = input.payment_due_date ? await encrypt(input.payment_due_date) : null;
      }

      // Update account
      if (Object.keys(updateData).length > 0) {
        const fields = Object.keys(updateData)
          .map((key) => `${key} = ?`)
          .join(', ');
        const values: (string | number | null)[] = Object.values(updateData) as (string | number | null)[];
        const now = new Date().toISOString();

        await db.runAsync(
          `UPDATE ${this.tableName} SET ${fields}, updated_at = ?, is_synced = 0 WHERE id = ?`,
          [...values, now, input.id]
        );
      }

      await db.execAsync('COMMIT');

      const account = await this.findById(input.id);
      if (!account) {
        throw new Error('Account not found');
      }
      return account;
    } catch (error) {
      await db.execAsync('ROLLBACK');
      logError('Error updating account:', error);
      throw new Error(error instanceof Error ? error.message : 'Failed to update account');
    }
  }

  /** Group entries stay as they are; they are only no longer recorded here. */
  async delete(id: number): Promise<void> {
    const db = await getDatabase();
    await db.execAsync('BEGIN TRANSACTION');
    try {
      await removeAccountLinks(db, new Date().toISOString(), id);
      await super.delete(id);
      await db.execAsync('COMMIT');
    } catch (error) {
      await db.execAsync('ROLLBACK');
      throw error;
    }
  }

  async findByType(type: Account['type']): Promise<Account[]> {
    return this.executeQuery<Account>(
      `SELECT * FROM ${this.tableName} WHERE type = ? AND deleted_at IS NULL ORDER BY created_at DESC`,
      [type]
    );
  }

  /**
   * Decrypt account for display
   */
  async decryptAccount(account: Account): Promise<DecryptedAccount> {
    const name = await decrypt(account.name);
    const bank_name = account.bank_name ? await decrypt(account.bank_name) : null;
    const credit_limit = account.credit_limit ? await decryptAmount(account.credit_limit) : null;
    const opening_balance = account.opening_balance ? await decryptAmount(account.opening_balance) : null;
    const billing_start_date = account.billing_start_date ? await decrypt(account.billing_start_date) : null;
    const billing_end_date = account.billing_end_date ? await decrypt(account.billing_end_date) : null;
    const payment_due_date = account.payment_due_date ? await decrypt(account.payment_due_date) : null;

    return {
      ...account,
      name,
      currency: account.currency || 'INR', // Default to INR if not set
      bank_name,
      credit_limit,
      opening_balance,
      billing_start_date,
      billing_end_date,
      payment_due_date,
    };
  }

  /**
   * Decrypt multiple accounts
   * Optimized: Decrypts all names in parallel, then all bank_names, etc.
   * This is faster than decrypting each account sequentially
   */
  async decryptAccounts(accounts: Account[]): Promise<DecryptedAccount[]> {
    if (accounts.length === 0) return [];

    // Decrypt all names in parallel
    const names = await Promise.all(
      accounts.map((a) => decrypt(a.name))
    );

    // Decrypt all bank_names in parallel (only for accounts that have them)
    const bankNames = await Promise.all(
      accounts.map((a) => (a.bank_name ? decrypt(a.bank_name) : Promise.resolve(null)))
    );

    // Decrypt all credit_limits in parallel (only for accounts that have them)
    const creditLimits = await Promise.all(
      accounts.map((a) => (a.credit_limit ? decryptAmount(a.credit_limit) : Promise.resolve(null)))
    );

    // Decrypt all opening_balances in parallel (only for accounts that have them)
    const openingBalances = await Promise.all(
      accounts.map((a) => (a.opening_balance ? decryptAmount(a.opening_balance) : Promise.resolve(null)))
    );

    // Decrypt all billing_start_dates in parallel (only for accounts that have them)
    const billingStartDates = await Promise.all(
      accounts.map((a) => (a.billing_start_date ? decrypt(a.billing_start_date) : Promise.resolve(null)))
    );

    // Decrypt all billing_end_dates in parallel (only for accounts that have them)
    const billingEndDates = await Promise.all(
      accounts.map((a) => (a.billing_end_date ? decrypt(a.billing_end_date) : Promise.resolve(null)))
    );

    // Decrypt all payment_due_dates in parallel (only for accounts that have them)
    const paymentDueDates = await Promise.all(
      accounts.map((a) => (a.payment_due_date ? decrypt(a.payment_due_date) : Promise.resolve(null)))
    );

    // Combine results
    return accounts.map((account, index) => ({
      ...account,
      name: names[index],
      currency: account.currency || 'USD',
      bank_name: bankNames[index],
      credit_limit: creditLimits[index],
      opening_balance: openingBalances[index],
      billing_start_date: billingStartDates[index],
      billing_end_date: billingEndDates[index],
      payment_due_date: paymentDueDates[index],
    }));
  }
}

export const accountRepository = new AccountRepository();

