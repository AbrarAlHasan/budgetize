# Account transfers: version 1 plan

Move money between your own accounts (bank to cash, paying a credit card bill) without it counting as income or spending.

## 1. Scope

In:

- Create, edit and delete a transfer: from, to, amount, date, optional note.
- Both account balances update.
- Transfers are listed on each account and on one "Transfers" screen.
- "Pay bill" shortcut on credit card accounts.
- Backup, restore, clear data and Excel export include transfers.

Out for now: transfers mixed into the Expenses list and Dashboard recent list, fees, recurring transfers, creating transfers from bank import or UPI screenshots, converting old records, currency conversion.

## 2. How transfers are stored

A new `transfers` table. A transfer is **not** a row in `transactions`.

| Option | Result |
|---|---|
| **New table (chosen)** | Spending queries never see transfers, so dashboard, reports, velocity and widgets stay correct without changes |
| New type `transfer` in `transactions` | Needs a table rebuild (the `type` column has a CHECK), and every query and screen that assumes income or expense must be checked |
| Two linked transactions with a flag | Every spending query must filter the flag, and the two rows can drift apart |

The cost of the chosen option: showing transfers inside the Expenses list later means merging two sources in a paginated list.

### Migration 014

| Column | Notes |
|---|---|
| `id` | Local integer, which backup verification uses |
| `uid` | UUID |
| `from_account_id`, `to_account_id` | References `accounts(id)` |
| `amount` | Encrypted, always positive |
| `date` | Same format as `transactions.date` |
| `note` | Encrypted, optional |
| `created_at`, `updated_at`, `deleted_at` | Deletion is marked, not removed |

Indexes on `from_account_id` and `to_account_id`.

## 3. Rules

- From and to must be two different accounts. Any account type is allowed.
- Amount must be greater than zero, with at most two decimals.
- No balance check: an account may go negative, as it can with expenses.
- No conversion. As with transactions, amounts are in the app currency; an account's currency only changes display.
- No category, tags or payment mode.
- Deleting an account keeps its transfers, so the other account's balance does not change. The missing side shows as "Deleted account".
- A transfer whose two accounts are both deleted is simply no longer shown on any account.

## 4. Balances

```
balance = opening + income - expenses + group adjustments + transfers in - transfers out
```

- `utils/account-balance.ts`: add a `transfers` argument (net amount), default 0.
- `hooks/queries/use-account-summary.ts`: load the account's transfers with the existing totals and adjustments.
- `components/accounts/account-summary.tsx`: show a collapsible "Transfers" section like "Group adjustments". Tapping a row opens it for editing. Include net transfers in `barTotal`, next to `adjusted`, so "x% of available money spent" stays right.
- Credit card: a payment into the card makes its balance less negative, so available credit goes up and "limit used" goes down.
- Income tracking off: balances are hidden, so a transfer changes no headline figure. It is still saved and listed.

Example: bank 50,000, card owing 12,000. Transfer 12,000 from bank to card. Bank is 38,000, card owes 0, and this month's spending is unchanged.

## 5. Screens

| Screen | Content |
|---|---|
| `app/transfers/add.tsx` | Create and edit: from, to, swap button, amount, date, note, delete |
| `app/transfers/index.tsx` | All transfers, newest first |
| Account detail section | "Transfer" button, from account prefilled |
| Credit card | "Pay bill" button: to account is the card, amount is what is owed (empty if nothing is owed or income tracking is off), from is the last account used to pay it |
| Accounts tab | "Transfers" row that opens the list |

With fewer than two accounts, the buttons are hidden and the empty list explains that a second account is needed.

## 6. Build steps

Start after group expenses is committed. Both change the same files (`runner.ts`, `registry.ts`, `account-balance.ts`, `use-account-summary.ts`, `account-summary.tsx`).

1. **Calculations:** net transfer for an account and input validation as pure functions in `utils/transfer.ts`; the new `accountBalance` argument. Tests in `tests/transfers/`.
2. **Storage:** `db/migrations/014_add_transfers.ts`, register it in `runner.ts`, types in `db/schema/types.ts`, `repositories/transfer.repository.ts`.
3. **Backup:** add `{ name: "transfers", since: 14, encrypted: { amount: "number", note: "text" } }` to `services/backup/core/registry.ts`, set `SCHEMA_VERSION` to 14, update the table count in `tests/backup/backup.test.ts`, add the table to `utils/clear-database.ts`.
4. **Hooks:** `hooks/queries/use-transfers.ts`. Create, edit and delete invalidate `transfers` and `account-balances`.
5. **Screens:** section 5, plus the balance changes in section 4.
6. **Export:** a "Transfers" sheet in `utils/excel-export.ts` (date, from, to, amount, note). A date range with transfers but no transactions must still export.
7. **Verify:** `npm test`, `npm run lint`, then the checks below on the running iPhone 17 Pro simulator.

## 7. Checks

- Create, edit (amount, and swapping accounts) and delete: both balances are right each time.
- Dashboard totals, reports, spending velocity and widget figures do not change.
- Pay a card bill: available credit goes up by the same amount.
- An account with both transfers and group adjustments adds up.
- Delete one side's account: the other balance is unchanged.
- Backup and restore with transfers; restore a backup made before migration 014.

## 8. Risks

- Older app versions cannot restore a backup made after migration 014.
- Anyone who already recorded a card payment as an expense plus an income will count it twice if they also add a transfer. They should delete the old pair. A "convert to transfer" action can come later.
- Transfers are missing from the Expenses list, so some users may look for them there.

## 9. Later

1. Show transfers in the Expenses list.
2. "Mark as transfer" in bank import, so card bill payments are not imported as spending.
3. Recurring transfers, together with recurring transactions.
4. Fees, saved as a linked expense.
