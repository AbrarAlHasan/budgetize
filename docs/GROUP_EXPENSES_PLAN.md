# Group expenses (Tricount-style): version 1 plan

In the app the feature is called **Split Orb**, tagline "Group share, made simple" (`components/split/orb-icon.tsx`). Single groups are still called groups.

Local only. No server, no accounts for members. Data is shaped so sync can be added later.

**Status:** build steps 1 to 5 are done, including the budget link (sections 3 and 4). From step 6, a backup and restore on the simulator is still to be done.

## 1. Scope

In:

- Groups with a name, one currency and a list of members (names; one is "me").
- Expenses with a payer and a split: equal, exact amounts or shares.
- Balances and a short list of "A pays B" transfers.
- Settle up: tick a suggested payment once it is paid, and untick it to undo. There is no form for part payments, other amounts or other pairs of people.
- Share a summary as an image or as text.
- Optional link to your budget.

Out: sync, file import/export of a group, more than one currency inside a group, several payers on one expense, receipt scanning.

## 2. Different currencies (group in USD, app in INR)

Your records are in one currency, the app currency in Settings. An account's currency is not used for amounts: changing it, or the app currency, only changes what is displayed. So conversion is between the group currency and the app currency.

This is local, so the issue is not sync but conversion. The app works offline and has no exchange rates, so **you enter the rate, and it is saved with the link**.

- Same currency: the amount is copied. Nothing to ask.
- Different currency: the form asks "Your share is $25.00. How much in INR?" You can type the INR amount or the rate; the other is calculated.
- The last rate used for that currency pair in the group is prefilled, and stays editable.
- The rate belongs to that one expense. A later rate never changes older records.
- If your bank later shows ₹2,140 instead of ₹2,100, you edit the INR amount. The USD group figures do not change.
- Changing the app currency converts nothing. Linked records keep their numbers, like all other records. Each link remembers the app currency it was made in, so an old rate is not suggested for a new currency pair.
- The personal transaction note keeps the original, for example "Dinner ($25.00)".

Group balances are always in the group currency.

## 3. What happens to the linked record after a change

The link goes one way: **the group is the source for the shared facts, your account is yours.**

| Field in your personal transaction | Owner |
|---|---|
| Amount and date | Group |
| Note | Filled from the expense title, then follows it until you edit the note |
| Account, category, tags, payment mode | You; group edits never overwrite them |

| Change | Result for the linked transaction |
|---|---|
| Expense amount or split changes | Updated in place using the saved rate. A toast shows old and new amount |
| Title or date changes | Updated in place |
| You are removed from the split | Transaction removed; it comes back if you are added again |
| Expense deleted | Transaction removed |
| Group deleted | A switch in the confirmation removes what the group added to your accounts. Off by default |
| You switch "Add to my accounts" off | The transaction and its balance adjustment are removed |
| You edit amount or date in Expenses, same currency | Locked, with "Edit in group" and "Unlink" |
| You edit amount in Expenses, different currency | Allowed: it corrects the converted amount and updates the rate. Date stays locked |
| You change the account | Link and amount kept; any balance adjustment moves with it |
| You change an account's currency or the app currency | Display only; nothing is converted |
| You delete the transaction in Expenses | Warned. The link and its balance adjustment are removed. The group is unchanged and it is not recreated |
| You unlink | Transaction stays as an ordinary one and its balance adjustment is removed; later group edits ignore it |

Editing an expense and its linked rows happens in one database transaction, so they cannot half-update.

### Syncing a whole group

A group is **not synced**, **synced** or **stopped**.

| Action | Result |
|---|---|
| Start sync | Every entry that involves you gets a record; new entries are added as they are saved |
| Stop sync | Group changes, including deletions, leave your accounts alone. Linked transactions can be edited freely |
| Start again | Records are updated to match, missing or deleted ones are added, and those of deleted entries removed. An unlinked transaction that still exists is linked back, not duplicated |
| Remove sync | After a confirmation, deletes the group's transactions and balance adjustments. Unlinked transactions stay |

Existing records keep their account and rate; the ones chosen when starting apply to new records (migration 014).

Checked on the iPhone 17 Pro simulator with a same-currency group: start, stop, edit while stopped, start again (the record is updated) and remove. A different currency, repayments, and restarting after deletions are covered only by `tests/split/split-sync.test.ts`.

### First visit

The first time the tab is opened, a full-screen modal lets the user try it: tapping friends in and out of a dinner splits an orb live (`components/split/intro.tsx`). The `splitOrbIntroSeen` setting remembers the dismissal; "How Split Orb works" under the group list shows it again.

### Closing a group

A finished group can be closed instead of deleted, and reopened later (migration 015). Closed groups are listed under "Closed" on the Split Orb tab. They are read-only: no new or changed entries, group edits or sync changes. Records in your accounts and the sync state stay as they are, so reopening carries on from there. A group can be closed while people still owe each other; the confirmation says so. Reopen a group before deleting it.

## 4. Account balance when you pay for everyone

Recording only your share keeps spending reports right but makes the account balance wrong. You pay $100 for four people: $100 leaves your account, your share is $25.

So a link stores two numbers:

- **Share:** a normal expense transaction ($25). Counts in spending and reports.
- **Paid for others:** a balance-only adjustment (-$75). Changes the account balance, not spending or income.

When someone repays you and you pick an account, it is a balance-only adjustment (+). When you repay someone else, it is a negative one. If someone else paid, adding your share records an expense with an equal positive adjustment, because no money has left your account yet; settling up then takes it out.

Adjustments appear under "Group adjustments" in the account summary so the balance can be explained. They are not linked to the Exchange feature.

## 5. Data model (migrations 012 and 013)

Every table has `id` (local integer, which backup verification uses), `uid` (UUID), `created_at`, `updated_at`, `deleted_at`. Money is stored as integers in the currency's smallest unit. Names, titles, notes and amounts are encrypted like existing data.

| Table | Main columns |
|---|---|
| `split_groups` | name, currency, sync_state, sync_account_id, sync_base_currency, sync_rate (migration 014), closed_at (015) |
| `split_members` | group_id, name, is_me |
| `split_expenses` | group_id, title, amount, paid_by_member_id, date, split_type, note |
| `split_shares` | expense_id, member_id, weight, amount |
| `split_settlements` | group_id, from_member_id, to_member_id, amount, date |
| `split_links` (migration 013) | expense_id or settlement_id, transaction_id (empty for settlements), account_id, base_currency, rate, adjustment, note (as last written to the transaction) |

A form offers the synced group's account and rate, otherwise the ones last used in the group. Finished groups can be closed (section 3).

Rules:

- Shares always add up to the expense. Leftover cents go one each to members in a fixed order.
- A member with expenses or settlements cannot be removed.
- Balances are calculated, never stored.
- Removing an account removes its links and leaves the group untouched.

## 6. Build steps

1. **Calculations** (`utils/split.ts`): split, balances and transfers as pure functions. Tests in `tests/split/`.
2. **Storage:** migration 012 in `db/migrations/`, types in `db/schema/types.ts`, repositories.
3. **Backup:** add the tables to `services/backup/core/registry.ts`, set `SCHEMA_VERSION` to 12, update the table count in `tests/backup/backup.test.ts` (step 5 raised the version to 13), and add the tables to `utils/clear-database.ts` if it lists them.
4. **Screens:** group list, group detail (expenses, balances), group form, expense form, share summary. Query hooks in `hooks/queries/`. Entry point: the Split Orb tab, turned on or off in Settings like Exchange.
5. **Budget link:** conversion and the change table in section 3 as pure functions (`utils/split-link.ts`), account picker and conversion field in the expense form, locked fields and unlink in the transaction screens, adjustments in `hooks/queries/use-account-summary.ts` and `utils/account-balance.ts`. Check dashboard, reports, widgets and Excel export for correct totals.
6. **Verify:** `npm test`, `npm run lint`, then on the running iPhone 17 Pro simulator, including a backup and restore with a USD group linked to an INR account.

Steps 1 to 4 give a usable feature. Step 5 touches existing screens and balances, so it lands separately.

## 7. Risks

- Older app versions cannot restore any backup made by a newer schema, with or without groups.
- Restoring replaces everything, so a backup from before Split Orb removes the groups on the phone.
- Adjustments change how account balances are calculated; `tests/split/` covers the link rules and storage.
- Without sync, each person's copy of a group is independent.
