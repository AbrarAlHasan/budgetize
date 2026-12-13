import { DecryptedAccount } from '@/db/schema/types';
import { useAccountOverview } from '@/hooks/queries/use-account-summary';
import React from 'react';
import { Text, View } from 'react-native';

interface AccountBalanceStripProps {
  account: DecryptedAccount;
}

/** Current balance of the single account being filtered; ignores every other filter. */
function AccountBalanceStripComponent({ account }: AccountBalanceStripProps) {
  const { data, headline, formatAmount } = useAccountOverview(account);
  const negative = headline.value < 0;

  return (
    <View
      className="mb-2 flex-row items-center justify-between rounded-xl border border-gray-200 bg-white px-4 py-3 dark:border-gray-800 dark:bg-gray-900"
      accessible
      accessibilityLabel={`${account.name}, ${headline.label}, ${formatAmount(headline.value)}`}
    >
      <View className="flex-1 pr-3">
        <Text
          className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400"
          numberOfLines={1}
        >
          {account.name} · {headline.label}
        </Text>
        <Text className="mt-0.5 text-[11px] text-gray-400 dark:text-gray-500">
          All time · not affected by filters
        </Text>
      </View>
      <Text
        className={`text-lg font-bold ${
          !data
            ? 'text-gray-300 dark:text-gray-600'
            : negative
              ? 'text-red-600'
              : 'text-gray-900 dark:text-gray-100'
        }`}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {data ? formatAmount(headline.value) : '—'}
      </Text>
    </View>
  );
}

export const AccountBalanceStrip = React.memo(AccountBalanceStripComponent);
