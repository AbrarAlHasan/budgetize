import { DecryptedAccount } from "@/db/schema/types";
import { useAccountMonthlyData } from "@/hooks/queries/use-account-monthly-data";
import { useAccountOverview } from "@/hooks/queries/use-account-summary";
import type { AccountAdjustment } from "@/repositories/split-link.repository";
import { useUIStore } from "@/store/ui-store";
import { format, parseISO } from "date-fns";
import { router } from "expo-router";
import React, { useState } from "react";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";

const CARD_SHADOW = {
  shadowColor: "#000",
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.05,
  shadowRadius: 8,
  elevation: 3,
};

/** Details under the account card. The balance and totals are on the card itself. */
export function AccountSummary({ account }: { account: DecryptedAccount }) {
  const {
    data,
    isError,
    incomeEnabled,
    opening,
    adjusted,
    balance,
    creditLimit,
    formatAmount,
  } = useAccountOverview(account);
  const { data: monthly } = useAccountMonthlyData(account.id);
  const clearFilters = useUIStore((state) => state.clearFilters);
  const setAccountFilter = useUIStore((state) => state.setAccountFilter);
  const setDateRangeFilter = useUIStore((state) => state.setDateRangeFilter);
  const setCurrentFilterContext = useUIStore(
    (state) => state.setCurrentFilterContext
  );

  if (!data) {
    return (
      <View
        className="mt-5 min-h-48 items-center justify-center rounded-2xl bg-white p-6 dark:bg-gray-900"
        style={CARD_SHADOW}
      >
        {isError ? (
          <Text className="text-center text-sm text-gray-500 dark:text-gray-400">
            Could not calculate this account&apos;s balance. Tap refresh to try
            again.
          </Text>
        ) : (
          <ActivityIndicator color="#3B82F6" />
        )}
      </View>
    );
  }

  // For a credit card the bar shows the limit in use, otherwise the money spent
  // Without income (card payments included) neither percentage would be true
  const barTotal = incomeEnabled
    ? (creditLimit ?? Math.max(data.income + Math.max(opening, 0) + adjusted, 0))
    : 0;
  const barUsed =
    creditLimit === null
      ? data.expenses + Math.max(-opening, 0)
      : Math.max(-balance, 0);
  const spentOf = opening === 0 ? "income" : "available money";
  const usedPercent = barTotal > 0 ? (barUsed / barTotal) * 100 : null;

  const openTransactions = () => {
    clearFilters("expenses");
    setAccountFilter("expenses", account.id);
    // The Expenses tab defaults to this month, so widen it to every transaction
    setDateRangeFilter("expenses", data.firstDate, data.lastDate);
    setCurrentFilterContext("expenses");
    router.push("/expenses");
  };

  const period =
    data.firstDate && data.lastDate
      ? `${format(parseISO(data.firstDate), "dd MMM yyyy")} – ${format(
          parseISO(data.lastDate),
          "dd MMM yyyy"
        )}`
      : null;

  return (
    <View className="mt-5">
      {incomeEnabled && (
        <View className="mb-3 flex-row gap-3">
          <Total
            label="Spent This Month"
            value={monthly ? formatAmount(monthly.currentMonthExpenses) : "—"}
          />
          <Total
            label="Spent Today"
            value={monthly ? formatAmount(monthly.todayExpenses) : "—"}
          />
        </View>
      )}

      <View
        className="rounded-2xl bg-white p-5 dark:bg-gray-900"
        style={CARD_SHADOW}
      >
        <Text className="text-xs text-gray-500 dark:text-gray-400">
          {data.count === 0
            ? "No transactions in this account yet"
            : `All time · ${data.count} transaction${
                data.count === 1 ? "" : "s"
              } · ${period}`}
        </Text>

        {!incomeEnabled && (
          <Text className="mt-4 text-sm text-amber-700 dark:text-amber-400">
            Income tracking is off, so the available balance can&apos;t be
            calculated. Turn it on in Settings.
          </Text>
        )}

        {incomeEnabled && opening !== 0 && (
          <View className="mt-4 flex-row justify-between">
            <Text className="text-sm text-gray-500 dark:text-gray-400">
              {account.type === "credit"
                ? "Owed before tracking"
                : "Opening balance"}
            </Text>
            <Text className="text-sm font-semibold text-gray-900 dark:text-gray-100">
              {formatAmount(account.type === "credit" ? -opening : opening)}
            </Text>
          </View>
        )}

        {incomeEnabled && account.opening_balance === null && (
          <TouchableOpacity
            className="mt-4"
            onPress={() =>
              router.push({
                pathname: "/accounts/add",
                params: { id: account.id.toString(), from: "Accounts" },
              })
            }
          >
            <Text className="text-sm text-blue-600">
              {account.type === "credit"
                ? "Already owed money on this card? Add it"
                : "Had money here before? Add an opening balance"}
            </Text>
          </TouchableOpacity>
        )}

        {incomeEnabled && data.adjustments.length > 0 && (
          <GroupAdjustments
            items={data.adjustments}
            total={adjusted}
            formatAmount={formatAmount}
          />
        )}

        {creditLimit !== null && (
          <View className="mt-4 flex-row justify-between">
            <Text className="text-sm text-gray-500 dark:text-gray-400">
              Credit limit
            </Text>
            <Text className="text-sm font-semibold text-gray-900 dark:text-gray-100">
              {formatAmount(creditLimit)}
            </Text>
          </View>
        )}

        {usedPercent !== null && (
          <View className="mt-4">
            <View className="h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800">
              <View
                className={`h-2 rounded-full ${
                  usedPercent > 90 ? "bg-red-600" : "bg-blue-600"
                }`}
                style={{ width: `${Math.min(usedPercent, 100)}%` }}
              />
            </View>
            <Text className="mt-2 text-xs text-gray-500 dark:text-gray-400">
              {creditLimit !== null
                ? `${Math.round(usedPercent)}% of credit limit used`
                : balance < 0
                  ? `Spent ${formatAmount(-balance)} more than the ${spentOf}`
                  : `${Math.round(usedPercent)}% of ${spentOf} spent`}
            </Text>
          </View>
        )}
      </View>

      <View className="mt-3 flex-row gap-3">
        {data.count > 0 && (
          <TouchableOpacity
            onPress={openTransactions}
            className="flex-1 items-center rounded-2xl border border-gray-200 bg-white py-3 dark:border-gray-800 dark:bg-gray-900"
            activeOpacity={0.7}
          >
            <Text className="font-semibold text-blue-600">
              View Transactions
            </Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          onPress={() =>
            router.push({
              pathname: "/expenses/add",
              params: { from: "Accounts", accountId: account.id.toString() },
            })
          }
          className="flex-1 items-center rounded-2xl bg-blue-600 py-3"
          activeOpacity={0.8}
        >
          <Text className="font-semibold text-white">Add Transaction</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

/** Explains the part of the balance that no transaction accounts for. */
function GroupAdjustments({
  items,
  total,
  formatAmount,
}: {
  items: AccountAdjustment[];
  total: number;
  formatAmount: (amount: number) => string;
}) {
  const [open, setOpen] = useState(false);
  const signed = (amount: number) =>
    `${amount > 0 ? "+" : ""}${formatAmount(amount)}`;
  return (
    <View className="mt-4">
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
        className="min-h-11 flex-row items-center justify-between gap-3"
      >
        <View className="flex-1">
          <Text className="text-sm text-gray-500 dark:text-gray-400">
            Group adjustments {open ? "▴" : "▾"}
          </Text>
          <Text className="text-xs text-gray-500 dark:text-gray-400">
            Changes the balance, not spending
          </Text>
        </View>
        <Text className="text-sm font-semibold text-gray-900 dark:text-gray-100">
          {signed(total)}
        </Text>
      </TouchableOpacity>
      {open &&
        items.map((item) => (
          <View
            key={item.id}
            className="mt-2 flex-row justify-between gap-3 border-t border-gray-100 pt-2 dark:border-gray-800"
          >
            <View className="flex-1">
              <Text className="text-sm text-gray-800 dark:text-gray-200">
                {item.label}
              </Text>
              <Text className="text-xs text-gray-500 dark:text-gray-400">
                {format(parseISO(item.date), "dd MMM yyyy")}
              </Text>
            </View>
            <Text className="text-sm text-gray-800 dark:text-gray-200">
              {signed(item.amount)}
            </Text>
          </View>
        ))}
    </View>
  );
}

function Total({ label, value }: { label: string; value: string }) {
  return (
    <View
      className="flex-1 rounded-2xl bg-white p-4 dark:bg-gray-900"
      style={CARD_SHADOW}
    >
      <Text className="text-xs text-gray-500 dark:text-gray-400">{label}</Text>
      <Text
        className="mt-1 text-lg font-bold text-gray-900 dark:text-gray-100"
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
    </View>
  );
}
