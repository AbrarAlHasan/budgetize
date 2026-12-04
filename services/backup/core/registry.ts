/** Highest migration version in db/migrations/runner.ts. A test keeps the two in step. */
export const SCHEMA_VERSION = 15;

export type EncryptedKind = "text" | "number";

export interface TableSpec {
  name: string;
  encrypted: Record<string, EncryptedKind>;
  /** Migration that added the table. Backups made before it do not have it. */
  since?: number;
}

/**
 * Every table that holds user data, parents before children.
 * A new migration that adds a table MUST add it here, otherwise backups refuse to run.
 */
export const TABLES: readonly TableSpec[] = [
  { name: "categories", encrypted: { name: "text" } },
  { name: "tags", encrypted: { name: "text" } },
  {
    name: "accounts",
    encrypted: {
      name: "text",
      bank_name: "text",
      credit_limit: "number",
      opening_balance: "number",
      billing_start_date: "text",
      billing_end_date: "text",
      payment_due_date: "text",
    },
  },
  {
    name: "transactions",
    encrypted: { amount: "number", note: "text", payment_mode: "text" },
  },
  { name: "transaction_tags", encrypted: {} },
  {
    name: "exchanges",
    encrypted: { person_name: "text", amount: "number", note: "text" },
  },
  {
    name: "exchange_installments",
    encrypted: { amount: "number", note: "text" },
  },
  { name: "exchange_reminders", encrypted: {} },
  { name: "upi_preferences", encrypted: {} },
  { name: "split_groups", since: 12, encrypted: { name: "text" } },
  { name: "split_members", since: 12, encrypted: { name: "text" } },
  {
    name: "split_expenses",
    since: 12,
    encrypted: { title: "text", amount: "number", note: "text" },
  },
  { name: "split_shares", since: 12, encrypted: { amount: "number" } },
  { name: "split_settlements", since: 12, encrypted: { amount: "number" } },
  { name: "split_links", since: 13, encrypted: { adjustment: "number", note: "text" } },
];

/** Tables that are bookkeeping rather than user data. */
export const IGNORED_TABLES: readonly string[] = [
  "schema_migrations",
  "android_metadata",
];
