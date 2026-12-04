export type AccountType = "debit" | "credit" | "borrowed" | "lent";

export interface Account {
  id: number;
  name: string; // Encrypted string
  type: AccountType;
  currency: string; // Currency code (e.g., 'USD', 'EUR', 'INR')
  bank_name: string | null; // Encrypted string
  credit_limit: string | null; // Encrypted string (stored as string, decrypted to number)
  opening_balance: string | null; // Encrypted string (decrypted to number, negative means owed)
  billing_start_date: string | null; // Encrypted string (ISO date string)
  billing_end_date: string | null; // Encrypted string (ISO date string)
  payment_due_date: string | null; // Encrypted string (ISO date string)
  created_at: string; // ISO date string
  updated_at: string; // ISO date string
  deleted_at: string | null; // ISO date string
  remote_id: string | null;
  is_synced: number; // SQLite boolean (0 or 1)
}

export type DecryptedAccount = Omit<
  Account,
  | "name"
  | "bank_name"
  | "credit_limit"
  | "opening_balance"
  | "billing_start_date"
  | "billing_end_date"
  | "payment_due_date"
> & {
  name: string;
  currency: string;
  bank_name: string | null;
  credit_limit: number | null;
  opening_balance: number | null;
  billing_start_date: string | null;
  billing_end_date: string | null;
  payment_due_date: string | null;
};

export type TransactionType = "expense" | "income";

export interface Transaction {
  id: number;
  account_id: number;
  category_id: number | null;
  amount: string; // Encrypted string
  type: TransactionType;
  date: string; // ISO date string
  note: string | null; // Encrypted string
  payment_mode: string | null; // Encrypted string
  created_at: string; // ISO date string
  updated_at: string; // ISO date string
  deleted_at: string | null; // ISO date string
  remote_id: string | null;
  is_synced: number; // SQLite boolean (0 or 1)
}

export interface Category {
  id: number;
  name: string; // Encrypted string
  created_at: string; // ISO date string
  updated_at: string; // ISO date string
  deleted_at: string | null; // ISO date string
  remote_id: string | null;
  is_synced: number; // SQLite boolean (0 or 1)
}

export interface Tag {
  id: number;
  name: string; // Encrypted string
  created_at: string; // ISO date string
  updated_at: string; // ISO date string
  deleted_at: string | null; // ISO date string
  remote_id: string | null;
  is_synced: number; // SQLite boolean (0 or 1)
}

export interface TransactionTag {
  transaction_id: number;
  tag_id: number;
}

// Input types for creating/updating
export interface CreateAccountInput {
  name: string;
  type: AccountType;
  currency?: string; // Defaults to 'INR' if not provided
  bank_name?: string | null;
  credit_limit?: number | null;
  opening_balance?: number | null;
  billing_start_date?: string | null;
  billing_end_date?: string | null;
  payment_due_date?: string | null;
}

export interface UpdateAccountInput extends Partial<CreateAccountInput> {
  id: number;
}

export interface CreateTransactionInput {
  account_id: number;
  category_id?: number | null;
  amount: number; // Will be encrypted
  type: TransactionType;
  date: string;
  note?: string | null; // Will be encrypted
  payment_mode?: string | null; // Will be encrypted
  tag_ids?: number[];
}

export interface UpdateTransactionInput {
  id: number;
  account_id?: number;
  category_id?: number | null;
  amount?: number; // Will be encrypted
  type?: TransactionType;
  date?: string;
  note?: string | null; // Will be encrypted
  payment_mode?: string | null; // Will be encrypted
  tag_ids?: number[];
}

export interface CreateTagInput {
  name: string;
}

export interface UpdateTagInput {
  id: number;
  name: string;
}

export interface CreateCategoryInput {
  name: string;
}

export interface UpdateCategoryInput {
  id: number;
  name: string;
}

export type ExchangeType = "lent" | "borrowed";
export type ExchangeStatus = "pending" | "paid" | "received";

export interface Exchange {
  id: number;
  person_name: string; // Encrypted string
  amount: string; // Encrypted string
  type: ExchangeType;
  status: ExchangeStatus;
  date: string; // ISO date string
  due_date: string | null; // ISO date string
  note: string | null; // Encrypted string
  created_at: string; // ISO date string
  updated_at: string; // ISO date string
  deleted_at: string | null; // ISO date string
  remote_id: string | null;
  is_synced: number; // SQLite boolean (0 or 1)
}

export type DecryptedExchange = Omit<
  Exchange,
  "person_name" | "amount" | "note"
> & {
  person_name: string;
  amount: number;
  note: string | null;
};

export interface CreateExchangeInput {
  person_name: string; // Will be encrypted
  amount: number; // Will be encrypted
  type: ExchangeType;
  status?: ExchangeStatus; // Defaults to 'pending'
  date: string;
  due_date?: string | null;
  note?: string | null; // Will be encrypted
}

export interface UpdateExchangeInput {
  id: number;
  person_name?: string; // Will be encrypted
  amount?: number; // Will be encrypted
  type?: ExchangeType;
  status?: ExchangeStatus;
  date?: string;
  due_date?: string | null;
  note?: string | null; // Will be encrypted
}

// Exchange Installments
export interface ExchangeInstallment {
  id: number;
  exchange_id: number;
  amount: string; // Encrypted string
  payment_date: string; // ISO date string
  note: string | null; // Encrypted string
  created_at: string; // ISO date string
  updated_at: string; // ISO date string
  deleted_at: string | null; // ISO date string
  remote_id: string | null;
  is_synced: number; // SQLite boolean (0 or 1)
}

export type DecryptedExchangeInstallment = Omit<
  ExchangeInstallment,
  "amount" | "note"
> & {
  amount: number;
  note: string | null;
};

export interface CreateExchangeInstallmentInput {
  exchange_id: number;
  amount: number; // Will be encrypted
  payment_date: string; // ISO date string
  note?: string | null; // Will be encrypted
}

export interface UpdateExchangeInstallmentInput {
  id: number;
  amount?: number; // Will be encrypted
  payment_date?: string;
  note?: string | null; // Will be encrypted
}

// Exchange Reminders
export type ExchangeReminderType = "due_date" | "overdue" | "periodic";

export interface ExchangeReminder {
  id: number;
  exchange_id: number;
  reminder_type: ExchangeReminderType;
  reminder_date: string; // ISO date string
  is_sent: number; // SQLite boolean (0 or 1)
  notification_id: string | null;
  created_at: string; // ISO date string
  updated_at: string; // ISO date string
  deleted_at: string | null; // ISO date string
  remote_id: string | null;
  is_synced: number; // SQLite boolean (0 or 1)
}

export interface CreateExchangeReminderInput {
  exchange_id: number;
  reminder_type: ExchangeReminderType;
  reminder_date: string; // ISO date string
  notification_id?: string | null;
}

export interface UpdateExchangeReminderInput {
  id: number;
  reminder_type?: ExchangeReminderType;
  reminder_date?: string;
  is_sent?: boolean;
  notification_id?: string | null;
}

// UPI Payee Preferences
// Stores the last-used transaction settings per UPI ID for auto-fill.

export interface UpiPreference {
  id: number;
  upi_id: string;
  category_id: number | null;
  note: string | null;
  payment_mode: string | null;
  tag_ids: string | null; // JSON array string e.g. "[1,3,7]"
  created_at: string;
  updated_at: string;
}

/** Parsed version with tag_ids as a number array instead of JSON string */
export interface UpiPreferenceParsed {
  id: number;
  upi_id: string;
  category_id: number | null;
  note: string | null;
  payment_mode: string | null;
  tag_ids: number[];
  created_at: string;
  updated_at: string;
}

export interface UpsertUpiPreferenceInput {
  upi_id: string;
  category_id?: number | null;
  note?: string | null;
  payment_mode?: string | null;
  tag_ids?: number[];
}

// Group expenses. Money is an integer in the group currency's smallest unit.

export interface SplitMember {
  id: number;
  name: string;
  isMe: boolean;
}

export interface SplitExpense {
  id: number;
  title: string;
  amount: number;
  paidByMemberId: number;
  date: string; // yyyy-MM-dd
  splitType: "equal" | "exact" | "shares";
  note: string | null;
  shares: { memberId: number; weight: number; amount: number }[];
}

export interface SplitSettlement {
  id: number;
  fromMemberId: number;
  toMemberId: number;
  amount: number;
  date: string; // yyyy-MM-dd
}

export interface SplitGroupSync {
  /** "paused" leaves the user's expenses alone until sync is started again. */
  state: "off" | "on" | "paused";
  /** The account and rate new records are made with. */
  accountId: number | null;
  baseCurrency: string | null;
  rate: number | null;
}

export interface SplitSyncResult {
  added: number;
  updated: number;
  removed: number;
}

export interface SplitGroup {
  sync: SplitGroupSync;
  /** Set when the group is finished: it is kept, read-only, until reopened. */
  closedAt: string | null;
  id: number;
  name: string;
  currency: string;
  members: SplitMember[];
  expenses: SplitExpense[];
  settlements: SplitSettlement[];
}

export interface SaveSplitGroupInput {
  id?: number;
  name: string;
  currency: string;
  members: { id?: number; name: string; isMe: boolean }[];
}

/** `undefined` leaves an existing link as it is; `null` removes it and what it recorded. */
export type SplitLinkChoice = { accountId: number; baseCurrency: string; rate: number } | null | undefined;

export type SaveSplitExpenseInput = Omit<SplitExpense, "id"> & {
  id?: number;
  groupId: number;
  link?: SplitLinkChoice;
};

export type SaveSplitSettlementInput = Omit<SplitSettlement, "id"> & {
  groupId: number;
  link?: SplitLinkChoice;
};

/** A group entry as recorded in the user's accounts. Amounts are in `baseCurrency`. */
export interface SplitLink {
  id: number;
  expenseId: number | null;
  settlementId: number | null;
  /** False when there is no transaction, or it was removed because the share is zero. */
  hasTransaction: boolean;
  /** Kept while the share is zero, so the same transaction can come back. */
  transactionId: number | null;
  accountId: number;
  baseCurrency: string;
  rate: number;
  /** Changes the account balance without counting as income or spending. */
  adjustment: number;
  /** The note last written to the transaction. */
  note: string | null;
}
