import { DecryptedAccount } from '@/db/schema/types';
import { useSettingsStore } from '@/store/settings-store';
import { accountBalance } from '@/utils/account-balance';
import { getCurrencySymbol } from '@/utils/currencies';
import { findAccountAdjustments, type AccountAdjustment } from '@/repositories/split-link.repository';
import { transactionRepository } from '@/repositories/transaction.repository';
import { logPerformance } from '@/utils/logger';
import { useQuery } from '@tanstack/react-query';

export interface AccountSummaryData {
  income: number;
  expenses: number;
  count: number;
  firstDate: string | null;
  lastDate: string | null;
  /** Balance-only changes from group expenses, newest first */
  adjustments: AccountAdjustment[];
}

/** All-time totals for one account */
export const accountSummaryQuery = (accountId: number) => ({
    // Under 'account-balances' so adding, editing or deleting a transaction refreshes it
    queryKey: ['account-balances', 'summary', accountId],
    queryFn: async (): Promise<AccountSummaryData> => {
      const startTime = Date.now();

      const [breakdown, bounds, adjustments] = await Promise.all([
        transactionRepository.calculateAccountBreakdown({ accountId }),
        transactionRepository.findDateBoundsForAccount(accountId),
        findAccountAdjustments(accountId),
      ]);
      const totals = breakdown[0];

      logPerformance('useAccountSummary_query', Date.now() - startTime);

      return {
        income: totals?.income ?? 0,
        expenses: totals?.expenses ?? 0,
        count: totals?.count ?? 0,
        firstDate: bounds.first,
        lastDate: bounds.last,
        adjustments,
      };
    },
    staleTime: 5 * 60 * 1000,
});

export function useAccountSummary(accountId: number) {
  return useQuery(accountSummaryQuery(accountId));
}

/** The figures shown for an account, shared by its card and the section below it */
export function useAccountOverview(account: DecryptedAccount) {
  const currency = useSettingsStore((state) => state.settings.currency);
  const incomeEnabled = useSettingsStore(
    (state) => state.settings.incomeCalculationEnabled,
  );
  const { data, isError } = useAccountSummary(account.id);

  const opening = account.opening_balance ?? 0;
  const adjusted = data?.adjustments.reduce((sum, a) => sum + a.amount, 0) ?? 0;
  const balance = accountBalance(opening, data?.income ?? 0, data?.expenses ?? 0, adjusted);
  const creditLimit =
    account.type === 'credit' && account.credit_limit ? account.credit_limit : null;

  const headline = !incomeEnabled
    ? { label: 'Total Spent', value: data?.expenses ?? 0 }
    : creditLimit !== null
      ? { label: 'Available Credit', value: creditLimit + balance }
      : { label: 'Available Balance', value: balance };

  const formatAmount = (amount: number) =>
    `${amount < 0 ? '-' : ''}${getCurrencySymbol(currency)}${Math.abs(amount).toLocaleString(
      undefined,
      { minimumFractionDigits: 2, maximumFractionDigits: 2 },
    )}`;

  return { data, isError, incomeEnabled, opening, adjusted, balance, creditLimit, headline, formatAmount };
}
