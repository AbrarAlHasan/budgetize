import { Ionicons } from "@expo/vector-icons";
import { format, parseISO } from "date-fns";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { Balances } from "@/components/split/balances";
import { HueProvider, useHue } from "@/components/split/color";
import { Avatar, AvatarStack, BottomBar, Card, HeaderButton, Hero, Loading, Message, PrimaryButton, ScreenHeader, ScreenState, SectionLabel, Segmented, groupFigures, memberName, useSplitTheme } from "@/components/split/parts";
import { SyncCard } from "@/components/split/sync-card";
import type { SplitExpense, SplitGroup, SplitSettlement } from "@/db/schema/types";
import { useDeleteSplitSettlement, useGroupLinks, useSetGroupClosed, useSplitGroup } from "@/hooks/queries/use-split-groups";
import { useMarkInteractive } from "@/hooks/use-mark-interactive";
import { confirm } from "@/store/confirm-store";
import { toast } from "@/store/toast-store";
import { cn } from "@/utils/cn";
import { formatMoney, suggestTransfers } from "@/utils/split";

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
  const hue = useHue();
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
        <Text className="text-base font-bold text-gray-900 dark:text-gray-100" numberOfLines={2}>{expense.title}</Text>
        <Text className="text-sm text-gray-600 dark:text-gray-400">{paid}</Text>
      </View>
      <View className="items-end">
        <Text className="text-base font-extrabold text-gray-900 dark:text-gray-100" style={tabular}>{total}</Text>
        <View className="mt-1 flex-row items-center gap-1 rounded-full px-2 py-0.5" style={{ backgroundColor: hue.soft }}>
          {recorded && <Ionicons name="wallet" size={12} color={hue.accent} />}
          <Text className="text-xs font-semibold" style={[tabular, { color: hue.accent }]}>{share}</Text>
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

export default function GroupScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const { data: group } = useSplitGroup(id);
  return (
    <HueProvider groupId={id} closed={!!group?.closedAt}>
      <GroupRoute id={id} />
    </HueProvider>
  );
}

function GroupRoute({ id }: { id: number }) {
  useMarkInteractive();
  const hue = useHue();
  const { data: group, isLoading } = useSplitGroup(id);
  const [tab, setTab] = useState<"expenses" | "balances">("expenses");
  const { data: links = [] } = useGroupLinks(id);
  const setClosed = useSetGroupClosed();

  if (isLoading) {
    return <ScreenState title="Group"><Loading /></ScreenState>;
  }
  if (!group) {
    return (
      <ScreenState title="Group">
        <Message title="This group is no longer here" action={<PrimaryButton label="Back to groups" onPress={() => router.dismissTo("/groups")} />} />
      </ScreenState>
    );
  }

  const { balances, mine, total } = groupFigures(group);
  const days = entriesByDate(group);
  const headline = mine === 0 ? "You're settled up" : mine > 0 ? "You get back" : "You owe";

  const share = () => router.push({ pathname: "/groups/share", params: { groupId: String(group.id) } });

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
    <View className="flex-1" style={{ backgroundColor: hue.page }}>
      <ScreenHeader
        title={group.name}
        right={
          <>
            <HeaderButton icon="share-outline" label="Share summary" onPress={share} />
            {!closed && (
              <HeaderButton icon="create-outline" label="Edit group" onPress={() => router.push({ pathname: "/groups/edit", params: { id: String(group.id) } })} />
            )}
          </>
        }
      />
      <ScrollView className="flex-1" contentContainerStyle={{ paddingBottom: 24 }}>
        <Hero>
          <View className="items-center pt-2">
            <Text className="text-base font-bold" style={{ color: hue.accent }}>{headline}</Text>
            {mine !== 0 && (
              <Text className="mt-1 text-6xl font-extrabold text-gray-900 dark:text-white" style={tabular} numberOfLines={1} adjustsFontSizeToFit>
                {formatMoney(Math.abs(mine), group.currency)}
              </Text>
            )}
            <Text className="mb-4 mt-1 text-sm font-medium text-gray-700 dark:text-gray-300">
              {formatMoney(total, group.currency)} spent by {group.members.length} people
            </Text>
            <AvatarStack members={group.members} ring="#FFFFFF" size={36} />
          </View>
        </Hero>

        <View className="p-5">
          {closed ? (
            <Card className="mb-5">
              <View accessible className="flex-row items-start gap-3">
                <Ionicons name="lock-closed" size={20} color={hue.accent} />
                <View className="flex-1">
                  <Text className="text-base font-bold text-gray-900 dark:text-gray-100">
                    Closed on {format(parseISO(group.closedAt!), "d MMM yyyy")}
                  </Text>
                  <Text className="text-sm leading-5 text-gray-600 dark:text-gray-400">
                    Kept for your records{links.length ? ", along with what it added to your accounts" : ""}. Reopen it to make changes.
                  </Text>
                </View>
              </View>
            </Card>
          ) : (
            // Out of the way on Balances, so the payments are what comes first
            tab === "expenses" && <SyncCard group={group} links={links} />
          )}
          <Segmented options={[{ value: "expenses", label: "Expenses" }, { value: "balances", label: "Balances" }]} value={tab} onChange={setTab} />
          <View className="mt-5">
            {tab === "balances" ? (
              <Balances group={group} links={links} />
            ) : days.length === 0 ? (
              <Message title="No expenses yet" body={closed ? undefined : "Add the first thing someone paid for. The split and the balances are worked out for you."} />
            ) : (
              days.map(([date, entries]) => (
                <View key={date} className="mb-4">
                  <SectionLabel>{format(parseISO(date), "EEE, d MMM yyyy")}</SectionLabel>
                  <View className="overflow-hidden rounded-3xl" style={{ backgroundColor: hue.card }}>
                    {entries.map((entry, index) => (
                      <View key={entry.key} className={cn(index > 0 && "border-t")} style={{ borderColor: hue.soft }}>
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
            <Card className="mt-2">
              <Text className="text-base font-bold text-gray-900 dark:text-gray-100">Finished with this group?</Text>
              <Text className="mt-0.5 text-sm leading-5 text-gray-600 dark:text-gray-400">
                Close it to move it to your Closed list. Nothing is deleted, and you can reopen it any time.
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={askToClose}
                className="mt-3 min-h-[52px] flex-row items-center justify-center gap-2 rounded-full border-2 active:opacity-60"
                style={{ backgroundColor: hue.soft, borderColor: hue.accent }}
              >
                <Ionicons name="lock-closed" size={20} color={hue.accent} />
                <Text className="text-base font-bold" style={{ color: hue.accent }}>Close group</Text>
              </Pressable>
            </Card>
          )}
        </View>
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
