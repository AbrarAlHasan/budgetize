import { format } from "date-fns";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Text } from "react-native";

import { DatePicker } from "@/components/date-picker";
import { BudgetSection, formatBase, useBudgetLink } from "@/components/split/budget-link";
import { AmountField } from "@/components/split/fields";
import { FormScreen } from "@/components/split/form-screen";
import { ClosedNotice, Loading, MemberChips, Message, PrimaryButton } from "@/components/split/parts";
import type { SplitGroup, SplitLink } from "@/db/schema/types";
import { useAddSplitSettlement, useGroupLinks, useSplitGroup } from "@/hooks/queries/use-split-groups";
import { useMarkInteractive } from "@/hooks/use-mark-interactive";
import { toast } from "@/store/toast-store";
import { formatMoney, isMoneyInput, moneyText, parseMoney } from "@/utils/split";
import { settlementAdjustment, type LinkCurrencies } from "@/utils/split-link";

interface Suggestion {
  from?: string;
  to?: string;
  value?: string;
}

function SettleForm({ group, suggestion, links }: { group: SplitGroup; suggestion: Suggestion; links: SplitLink[] }) {
  const save = useAddSplitSettlement();
  const [from, setFrom] = useState<number | null>(Number(suggestion.from) || null);
  const [to, setTo] = useState<number | null>(Number(suggestion.to) || null);
  const [amountText, setAmountText] = useState(
    suggestion.value ? moneyText(Number(suggestion.value), group.currency) : "",
  );
  const [date, setDate] = useState(new Date());
  const amount = parseMoney(amountText, group.currency) ?? 0;
  const samePerson = from !== null && from === to;

  const me = group.members.find((m) => m.isMe);
  const iReceived = !!me && to === me.id;
  const involved = !samePerson && (iReceived || (!!me && from === me.id));
  const budget = useBudgetLink({ groupCurrency: group.currency, links, reference: involved ? amount : 0, sync: group.sync, auto: true });
  const effects = (currencies: LinkCurrencies) => {
    const value = formatBase(Math.abs(settlementAdjustment(amount, iReceived, currencies)), currencies.baseCurrency);
    return [iReceived ? `Adds ${value} to the balance. It is not counted as income.` : `Takes ${value} off the balance. It is not counted as spending.`];
  };

  const submit = () => {
    if (from === null || to === null || !budget.ready) return;
    save.mutate(
      { groupId: group.id, fromMemberId: from, toMemberId: to, amount, date: format(date, "yyyy-MM-dd"), link: budget.choice },
      {
        onSuccess: () => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          toast.success("Repayment recorded");
          router.back();
        },
      },
    );
  };

  return (
    <FormScreen
      title="Record repayment"
      action={<PrimaryButton label="Record repayment" busy={save.isPending} disabled={!amount || from === null || to === null || samePerson || !budget.ready} onPress={submit} />}
    >
      <AmountField currency={group.currency} value={amountText} autoFocus={!suggestion.value} onChangeText={(text) => isMoneyInput(text, group.currency) && setAmountText(text)} />
      <MemberChips label="Who paid" members={group.members} value={from} onChange={setFrom} />
      <MemberChips label="Who received it" members={group.members} value={to} onChange={setTo} />
      {samePerson && <Text className="mb-4 text-sm text-red-600 dark:text-red-400">Choose two different people.</Text>}
      <DatePicker label="Date" value={date} onChange={setDate} />
      <BudgetSection
        link={budget}
        summary="Updates your balance, not your spending"
        question={`${iReceived ? "You received" : "You paid"} ${formatMoney(amount, group.currency)}`}
        effects={effects}
      />
      <Text className="mt-3 text-sm text-gray-500 dark:text-gray-400">This only records the payment. No money is moved.</Text>
    </FormScreen>
  );
}

export default function SettleScreen() {
  useMarkInteractive();
  const params = useLocalSearchParams<{ groupId: string; from?: string; to?: string; value?: string }>();
  const { data: group, isLoading } = useSplitGroup(Number(params.groupId));
  const links = useGroupLinks(Number(params.groupId));
  if (isLoading || (!links.isFetchedAfterMount && !links.isError)) return <Loading />;
  if (!group || !links.data) {
    return <Message title="This group is no longer here" action={<PrimaryButton label="Go back" onPress={() => router.back()} />} />;
  }
  if (group.closedAt) return <ClosedNotice />;
  return <SettleForm group={group} suggestion={params} links={links.data} />;
}
