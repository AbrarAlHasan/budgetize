import { Ionicons } from "@expo/vector-icons";
import { format, parseISO } from "date-fns";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Share, Text, View } from "react-native";

import { SPLIT_ORB } from "@/components/split/orb-icon";
import { Avatar, BalanceBars, BottomBar, Loading, Message, PrimaryButton, SectionLabel, Segmented, balanceTone, groupFigures, memberName, useSplitTheme } from "@/components/split/parts";
import { SyncCard } from "@/components/split/sync-card";
import type { SplitExpense, SplitGroup, SplitSettlement } from "@/db/schema/types";
import { useDeleteSplitSettlement, useGroupLinks, useSetGroupClosed, useSplitGroup } from "@/hooks/queries/use-split-groups";
import { useMarkInteractive } from "@/hooks/use-mark-interactive";
import { confirm } from "@/store/confirm-store";
import { toast } from "@/store/toast-store";
import { cn } from "@/utils/cn";
import { logError } from "@/utils/logger";
import { formatMoney, suggestTransfers, summaryText } from "@/utils/split";

type Entry = { date: string; key: string } & (
  | { kind: "expense"; expense: SplitExpense }
  | { kind: "payment"; payment: SplitSettlement }
);

function entriesByDate(group: SplitGroup): [string, Entry[]][] {
  const entries: Entry[] = [
    ...group.expenses.map((e) => ({ kind: "expense" as const, key: `e${e.id}`, date: e.date, expense: e })),
    ...group.settlements.map((s) => ({ kind: "payment" as const, key: `s${s.id}`, date: s.date, payment: s })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const days = new Map<string, Entry[]>();
  for (const entry of entries) {
    days.set(entry.date, [...(days.get(entry.date) ?? []), entry]);
  }
  return [...days];
}

const tabular = { fontVariant: ["tabular-nums" as const] };

function ExpenseRow({ group, expense, recorded }: { group: SplitGroup; expense: SplitExpense; recorded: boolean }) {
  const closed = !!group.closedAt;
  const theme = useSplitTheme();
  const payer = group.members.find((m) => m.id === expense.paidByMemberId);
  const me = group.members.find((m) => m.isMe);
  const myShare = expense.shares.find((s) => s.memberId === me?.id)?.amount ?? 0;
  const share = myShare ? `your share ${formatMoney(myShare, group.currency)}` : "not your cost";
  const paid = `${memberName(payer)} paid, split ${expense.shares.length} ${expense.shares.length === 1 ? "way" : "ways"}`;
  const total = formatMoney(expense.amount, group.currency);
  return (
    <Pressable
      accessibilityRole={closed ? "text" : "button"}
      accessibilityLabel={`${expense.title}, ${total}. ${paid}, ${share}.${recorded ? " In your accounts." : ""}${closed ? "" : " Edit"}`}
      disabled={closed}
      onPress={() => router.push({ pathname: "/groups/expense", params: { groupId: String(group.id), id: String(expense.id) } })}
      className="min-h-16 flex-row items-center gap-3 px-4 py-3 active:opacity-60"
    >
      <Avatar member={payer} members={group.members} />
      <View className="flex-1">
        <Text className="text-base font-medium text-gray-900 dark:text-gray-100" numberOfLines={2}>{expense.title}</Text>
        <Text className="text-sm text-gray-500 dark:text-gray-400">{paid}</Text>
      </View>
      <View className="items-end">
        <Text className="text-base font-semibold text-gray-900 dark:text-gray-100" style={tabular}>{total}</Text>
        <View className="flex-row items-center gap-1">
          {recorded && <Ionicons name="wallet-outline" size={12} color={theme.muted} />}
          <Text className="text-xs text-gray-500 dark:text-gray-400" style={tabular}>{share}</Text>
        </View>
      </View>
    </Pressable>
  );
}

function PaymentRow({ group, payment, recorded }: { group: SplitGroup; payment: SplitSettlement; recorded: boolean }) {
  const theme = useSplitTheme();
  const remove = useDeleteSplitSettlement();
  const from = group.members.find((m) => m.id === payment.fromMemberId);
  const to = group.members.find((m) => m.id === payment.toMemberId);
  const text = `${memberName(from)} paid ${to?.isMe ? "you" : memberName(to)}`;
  const amount = formatMoney(payment.amount, group.currency);
  const askToDelete = () =>
    confirm({
      title: "Delete this repayment?",
      message: `${text} ${amount}. Balances will change back.${
        !recorded ? "" : group.sync.state === "paused" ? " Your account changes when you start sync again." : " The change on your account is undone too."
      }`,
      confirmLabel: "Delete",
      destructive: true,
      onConfirm: () => remove.mutate(payment.id, { onSuccess: () => toast.success("Repayment deleted") }),
    });
  return (
    <View className="flex-row items-center gap-3 py-1 pl-4 pr-1">
      <View className="h-10 w-10 items-center justify-center">
        <Ionicons name="checkmark-circle" size={24} color={theme.positive} />
      </View>
      <Text className="flex-1 text-sm text-gray-600 dark:text-gray-400">{text}</Text>
      <Text className="text-sm font-semibold text-gray-700 dark:text-gray-300" style={tabular}>{amount}</Text>
      {group.closedAt ? (
        <View className="h-11 w-3" />
      ) : (
        <Pressable accessibilityRole="button" accessibilityLabel={`Delete repayment: ${text} ${amount}`} onPress={askToDelete} className="h-11 w-11 items-center justify-center">
          <Ionicons name="trash-outline" size={18} color={theme.muted} />
        </Pressable>
      )}
    </View>
  );
}

function Balances({ group }: { group: SplitGroup }) {
  const theme = useSplitTheme();
  const { balances } = groupFigures(group);
  const transfers = suggestTransfers(balances);
  const closed = !!group.closedAt;
  const settle = (from?: number, to?: number, value?: number) =>
    router.push({
      pathname: "/groups/settle",
      params: { groupId: String(group.id), ...(from ? { from: String(from), to: String(to), value: String(value) } : {}) },
    });
  return (
    <>
      <BalanceBars group={group} balances={balances} />
      <View className="mt-6">
        <SectionLabel>{!transfers.length ? "Nothing to settle" : closed ? "Left unsettled" : "To settle up"}</SectionLabel>
        {transfers.map((t) => {
          const from = group.members.find((m) => m.id === t.fromMemberId);
          const to = group.members.find((m) => m.id === t.toMemberId);
          const sentence = `${memberName(from)} ${from?.isMe ? "pay" : "pays"} ${to?.isMe ? "you" : memberName(to)}`;
          const amount = formatMoney(t.amount, group.currency);
          return (
            <Pressable
              key={`${t.fromMemberId}-${t.toMemberId}`}
              accessibilityRole={closed ? "text" : "button"}
              accessibilityLabel={`${sentence} ${amount}.${closed ? "" : " Record this repayment"}`}
              disabled={closed}
              onPress={() => settle(t.fromMemberId, t.toMemberId, t.amount)}
              className="mb-3 rounded-2xl bg-white p-4 active:opacity-70 dark:bg-gray-900"
            >
              <View className="flex-row items-center gap-2">
                <Avatar member={from} members={group.members} size={32} />
                <Ionicons name="arrow-forward" size={16} color={theme.muted} />
                <Avatar member={to} members={group.members} size={32} />
                <Text className="ml-auto text-lg font-bold text-gray-900 dark:text-gray-100" style={tabular}>{amount}</Text>
              </View>
              <View className="mt-2 flex-row items-center justify-between gap-3">
                <Text className="flex-1 text-sm text-gray-600 dark:text-gray-400">{sentence}</Text>
                {!closed && <Text className="text-sm font-semibold text-blue-700 dark:text-blue-400">Mark paid</Text>}
              </View>
            </Pressable>
          );
        })}
        {!closed && (
          <Pressable accessibilityRole="button" onPress={() => settle()} className="min-h-11 items-center justify-center">
            <Text className="text-sm font-semibold text-blue-700 dark:text-blue-400">Record a different payment</Text>
          </Pressable>
        )}
      </View>
    </>
  );
}

export default function GroupScreen() {
  useMarkInteractive();
  const theme = useSplitTheme();
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const { data: group, isLoading } = useSplitGroup(id);
  const [tab, setTab] = useState<"expenses" | "balances">("expenses");
  const { data: links = [] } = useGroupLinks(id);
  const setClosed = useSetGroupClosed();

  if (isLoading) {
    return <Loading />;
  }
  if (!group) {
    return (
      <View className="flex-1 bg-gray-50 dark:bg-black">
        <Stack.Screen options={{ ...theme.header, title: "Group" }} />
        <Message title="This group is no longer here" action={<PrimaryButton label="Back to groups" onPress={() => router.dismissTo("/groups")} />} />
      </View>
    );
  }

  const { balances, mine, total } = groupFigures(group);
  const days = entriesByDate(group);
  const headline = mine === 0 ? "You're settled up" : mine > 0 ? "You get back" : "You owe";

  const share = async () => {
    try {
      await Share.share({ message: summaryText({ groupName: group.name, currency: group.currency, total, members: group.members, balances }) });
    } catch (error) {
      logError("Could not share group summary:", error);
      toast.error("Could not open sharing");
    }
  };

  const closed = !!group.closedAt;
  const askToClose = () => {
    const left =
      mine !== 0
        ? ` Not everyone is settled up: ${mine > 0 ? "you get back" : "you owe"} ${formatMoney(Math.abs(mine), group.currency)}, which leaves your totals.`
        : suggestTransfers(balances).length
          ? " Some people in it still owe each other."
          : "";
    confirm({
      title: `Close ${group.name}?`,
      message: `It moves to Closed and you can reopen it any time. Nothing is deleted${links.length ? ", including what it added to your accounts" : ""}.${left}`,
      confirmLabel: "Close group",
      onConfirm: () =>
        setClosed.mutate(
          { id: group.id, closed: true },
          {
            onSuccess: () => {
              toast.success("Group closed");
              router.back();
            },
          },
        ),
    });
  };
  const reopen = () => setClosed.mutate({ id: group.id, closed: false }, { onSuccess: () => toast.success("Group reopened") });

  return (
    <View className="flex-1 bg-gray-50 dark:bg-black">
      <Stack.Screen
        options={{
          ...theme.header,
          title: group.name,
          headerBackTitle: SPLIT_ORB.name,
          headerRight: () => (
            <View className="flex-row">
              <Pressable accessibilityRole="button" accessibilityLabel="Share summary" onPress={share} className="h-11 w-11 items-center justify-center">
                <Ionicons name="share-outline" size={22} color={theme.accent} />
              </Pressable>
              {!closed && (
                <Pressable accessibilityRole="button" accessibilityLabel="Edit group" onPress={() => router.push({ pathname: "/groups/edit", params: { id: String(group.id) } })} className="h-11 w-11 items-center justify-center">
                  <Ionicons name="create-outline" size={22} color={theme.accent} />
                </Pressable>
              )}
            </View>
          ),
        }}
      />
      <ScrollView className="flex-1" contentContainerStyle={{ padding: 20, paddingBottom: 24 }}>
        <Text className={cn("text-sm font-semibold", balanceTone(mine))}>{headline}</Text>
        {mine !== 0 && (
          <Text className="mt-1 text-5xl font-bold text-gray-900 dark:text-gray-50" style={tabular} numberOfLines={1} adjustsFontSizeToFit>
            {formatMoney(Math.abs(mine), group.currency)}
          </Text>
        )}
        <Text className="mb-5 mt-1 text-sm text-gray-500 dark:text-gray-400">
          {formatMoney(total, group.currency)} spent by {group.members.length} people
        </Text>
        {closed ? (
          <View accessible className="mb-5 flex-row items-start gap-3 rounded-2xl bg-white p-4 dark:bg-gray-900">
            <Ionicons name="lock-closed-outline" size={18} color={theme.muted} />
            <View className="flex-1">
              <Text className="text-base font-semibold text-gray-900 dark:text-gray-100">
                Closed on {format(parseISO(group.closedAt!), "d MMM yyyy")}
              </Text>
              <Text className="text-sm leading-5 text-gray-600 dark:text-gray-400">
                Kept for your records{links.length ? ", along with what it added to your accounts" : ""}. Reopen it to make changes.
              </Text>
            </View>
          </View>
        ) : (
          <SyncCard group={group} links={links} />
        )}
        <Segmented options={[{ value: "expenses", label: "Expenses" }, { value: "balances", label: "Balances" }]} value={tab} onChange={setTab} />
        <View className="mt-5">
          {tab === "balances" ? (
            <Balances group={group} />
          ) : days.length === 0 ? (
            <Message title="No expenses yet" body={closed ? undefined : "Add the first thing someone paid for. The split and the balances are worked out for you."} />
          ) : (
            days.map(([date, entries]) => (
              <View key={date} className="mb-4">
                <SectionLabel>{format(parseISO(date), "EEE, d MMM yyyy")}</SectionLabel>
                <View className="overflow-hidden rounded-2xl bg-white dark:bg-gray-900">
                  {entries.map((entry, index) => (
                    <View key={entry.key} className={cn(index > 0 && "border-t border-gray-100 dark:border-gray-800")}>
                      {entry.kind === "expense" ? (
                        <ExpenseRow group={group} expense={entry.expense} recorded={links.some((l) => l.expenseId === entry.expense.id)} />
                      ) : (
                        <PaymentRow group={group} payment={entry.payment} recorded={links.some((l) => l.settlementId === entry.payment.id)} />
                      )}
                    </View>
                  ))}
                </View>
              </View>
            ))
          )}
        </View>
        {!closed && (
          <Pressable accessibilityRole="button" onPress={askToClose} className="mt-2 min-h-11 flex-row items-center justify-center gap-2 active:opacity-60">
            <Ionicons name="lock-closed-outline" size={16} color={theme.muted} />
            <Text className="text-sm font-semibold text-gray-700 dark:text-gray-300">Close group</Text>
          </Pressable>
        )}
      </ScrollView>
      <BottomBar>
        {closed ? (
          <PrimaryButton label="Reopen group" icon="lock-open-outline" busy={setClosed.isPending} onPress={reopen} />
        ) : (
          <PrimaryButton label="Add expense" icon="add" onPress={() => router.push({ pathname: "/groups/expense", params: { groupId: String(group.id) } })} />
        )}
      </BottomBar>
    </View>
  );
}
