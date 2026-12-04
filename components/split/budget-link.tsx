/**
 * "Add to my accounts": the optional record of a group entry in the user's own
 * accounts. The app has no exchange rates, so a different currency is converted
 * with the amount or rate the user types.
 */
import { useState } from "react";
import { Switch, Text, View } from "react-native";

import { Field } from "@/components/split/fields";
import { useSplitTheme } from "@/components/split/parts";
import { BottomSheetSelect } from "@/components/ui/bottom-sheet-select";
import type { SplitGroupSync, SplitLink, SplitLinkChoice } from "@/db/schema/types";
import { useAccounts } from "@/hooks/queries/use-accounts";
import { useSettingsStore } from "@/store/settings-store";
import { currencyDecimals, formatMoney, isMoneyInput, parseMoney } from "@/utils/split";
import { rateFrom, toBase, type LinkCurrencies } from "@/utils/split-link";

/** Formats a decimal account amount. */
export const formatBase = (amount: number, currency: string) =>
  formatMoney(Math.round(amount * 10 ** currencyDecimals(currency)), currency);

const rateText = (rate: number) => String(Number(rate.toPrecision(6)));

interface Options {
  groupCurrency: string;
  /** Links already in this group, newest first, for the last account and rate. */
  links: SplitLink[];
  existing?: SplitLink;
  /** The group amount the user is asked to convert; 0 when none involves them. */
  reference: number;
  sync: SplitGroupSync;
  /** A new entry of a synced group is added unless the user switches it off. */
  auto: boolean;
}

export function useBudgetLink({ groupCurrency, links, existing, reference, sync, auto }: Options) {
  const appCurrency = useSettingsStore((state) => state.settings.currency) || "INR";
  const { data: accounts = [] } = useAccounts();
  const base = existing?.baseCurrency ?? appCurrency;
  const same = base === groupCurrency;

  const synced = sync.state === "on";
  const paused = sync.state === "paused";

  const [enabled, setEnabled] = useState(!!existing || (synced && auto));
  const [picked, setPicked] = useState<number | null>(existing?.accountId ?? null);
  const [typed, setTyped] = useState<{ field: "amount" | "rate"; text: string; rate: number; reference: number } | null>(null);

  const known = (id?: number | null) => accounts.some((a) => a.id === id);
  const accountId =
    [picked, synced ? sync.accountId : null, links[0]?.accountId, accounts.length === 1 ? accounts[0].id : null].find(known) ?? null;
  const syncRate = synced && sync.baseCurrency === base ? sync.rate : null;
  const savedRate = existing?.rate ?? syncRate ?? links.find((l) => l.baseCurrency === base)?.rate ?? 0;
  const rate = same ? 1 : typed ? typed.rate : savedRate;

  const visible = !paused && (reference > 0 || !!existing);
  const ready = !visible || !enabled || (accountId !== null && rate > 0);
  const choice: SplitLinkChoice = !visible
    ? undefined
    : enabled && accountId !== null
      ? { accountId, baseCurrency: base, rate }
      : existing
        ? null
        : undefined;

  const currencies: LinkCurrencies = { groupCurrency, baseCurrency: base, rate };
  const amountShown =
    typed?.field === "amount" && typed.reference === reference
      ? typed.text
      : rate > 0 && reference > 0
        ? toBase(reference, currencies).toFixed(currencyDecimals(base))
        : "";

  const typeAmount = (text: string) => {
    if (!isMoneyInput(text, base)) return;
    const minor = parseMoney(text, base) ?? 0;
    const next = rateFrom(minor / 10 ** currencyDecimals(base), reference, groupCurrency);
    setTyped({ field: "amount", text, rate: next, reference });
  };
  const typeRate = (text: string) => {
    if (!/^\d{0,9}([.,]\d{0,8})?$/.test(text)) return;
    setTyped({ field: "rate", text, rate: Number(text.replace(",", ".")) || 0, reference });
  };

  return {
    visible, paused, synced, enabled, setEnabled, accounts, accountId, setAccountId: setPicked,
    existing, base, same, reference, currencies, ready, choice,
    amountShown, typeAmount,
    rateShown: typed?.field === "rate" ? typed.text : rate > 0 ? rateText(rate) : "",
    typeRate,
  };
}

export function BudgetSection({ link, summary, question, effects }: {
  link: ReturnType<typeof useBudgetLink>;
  /** One line under the switch, saying what kind of record this makes. */
  summary: string;
  /** Names the amount being converted, such as "Your share is $25.00". */
  question: string;
  /** What saving will do to the account, once the rate is known. */
  effects: (currencies: LinkCurrencies) => string[];
}) {
  const theme = useSplitTheme();
  if (link.paused) {
    return (
      <Text className="mt-5 text-sm leading-5 text-orange-700 dark:text-orange-400">
        Sync is stopped for this group, so your expenses do not change. Start it again to bring them up to date.
      </Text>
    );
  }
  if (!link.visible) return null;
  const { base, currencies } = link;
  const label = "mb-1 text-xs text-gray-500 dark:text-gray-400";
  return (
    <View className="mt-5 rounded-2xl bg-white p-4 dark:bg-gray-900">
      <View className="min-h-11 flex-row items-center gap-3">
        <View className="flex-1">
          <Text className="text-base font-semibold text-gray-900 dark:text-gray-100">Add to my accounts</Text>
          <Text className="text-sm text-gray-500 dark:text-gray-400">{link.synced ? "This group is synced with your expenses" : summary}</Text>
        </View>
        <Switch
          accessibilityLabel="Add to my accounts"
          value={link.enabled}
          onValueChange={link.setEnabled}
          trackColor={{ true: theme.accent }}
        />
      </View>

      {link.enabled && link.accounts.length === 0 && (
        <Text className="mt-3 text-sm text-orange-700 dark:text-orange-400">Create an account first, in the Accounts tab.</Text>
      )}
      {link.enabled && link.accounts.length > 0 && (
        <View className="mt-4">
          <BottomSheetSelect
            label="Account"
            placeholder="Choose an account"
            options={link.accounts.map((a) => ({ label: a.name, value: a.id }))}
            value={link.accountId}
            onValueChange={(value) => link.setAccountId(Number(value))}
            className="mb-3"
          />
          {!link.same && link.reference > 0 && (
            <View className="mb-3">
              <Text className="mb-2 text-sm text-gray-700 dark:text-gray-300">{question}. How much is that in {base}?</Text>
              <View className="flex-row gap-3">
                <View className="flex-1">
                  <Text className={label}>Amount in {base}</Text>
                  <Field accessibilityLabel={`Amount in ${base}`} keyboardType="decimal-pad" placeholder="0" value={link.amountShown} onChangeText={link.typeAmount} />
                </View>
                <View className="flex-1">
                  <Text className={label}>1 {currencies.groupCurrency} in {base}</Text>
                  <Field accessibilityLabel={`Rate: 1 ${currencies.groupCurrency} in ${base}`} keyboardType="decimal-pad" placeholder="Rate" value={link.rateShown} onChangeText={link.typeRate} />
                </View>
              </View>
            </View>
          )}
          {currencies.rate > 0 &&
            effects(currencies).map((line) => (
              <Text key={line} className="mt-1 text-sm leading-5 text-gray-600 dark:text-gray-400">{line}</Text>
            ))}
        </View>
      )}
      {!link.enabled && link.existing && (
        <Text className="mt-3 text-sm text-orange-700 dark:text-orange-400">Saving removes what this added to your accounts.</Text>
      )}
    </View>
  );
}
