import { Ionicons } from "@expo/vector-icons";
import { format, parseISO } from "date-fns";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { DatePicker } from "@/components/date-picker";
import { HueProvider, useHue } from "@/components/split/color";
import { BudgetSection, formatBase, useBudgetLink } from "@/components/split/budget-link";
import { AmountField, DeleteLink, Field } from "@/components/split/fields";
import { FormScreen } from "@/components/split/form-screen";
import { ClosedNotice, Avatar, Card, Loading, Message, PrimaryButton, ScreenState, SectionLabel, Segmented, memberName, useSplitTheme } from "@/components/split/parts";
import { PersonField } from "@/components/split/person-picker";
import type { SplitExpense, SplitGroup, SplitLink } from "@/db/schema/types";
import { useDeleteSplitExpense, useGroupLinks, useSaveSplitExpense, useSplitGroup } from "@/hooks/queries/use-split-groups";
import { useMarkInteractive } from "@/hooks/use-mark-interactive";
import { confirm } from "@/store/confirm-store";
import { toast } from "@/store/toast-store";
import { cn } from "@/utils/cn";
import { formatMoney, isMoneyInput, moneyText, parseMoney, splitAmount, type SplitType } from "@/utils/split";
import { expenseFigures, referenceAmount, type LinkCurrencies } from "@/utils/split-link";

export default function GroupExpenseScreen() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  return (
    <HueProvider groupId={Number(groupId)}>
      <ExpenseRoute />
    </HueProvider>
  );
}

function ExpenseRoute() {
  useMarkInteractive();
  const params = useLocalSearchParams<{ groupId: string; id?: string }>();
  const expenseId = Number(params.id ?? 0);
  const { data: group, isLoading } = useSplitGroup(Number(params.groupId));
  const links = useGroupLinks(Number(params.groupId));
  if (isLoading || (!links.isFetchedAfterMount && !links.isError)) return <ScreenState title="Expense"><Loading /></ScreenState>;
  const expense = group?.expenses.find((e) => e.id === expenseId);
  if (!group || (expenseId && !expense)) {
    return <ScreenState title="Expense"><Message title="This entry is no longer here" action={<PrimaryButton label="Go back" onPress={() => router.back()} />} /></ScreenState>;
  }
  if (group.closedAt) return <ClosedNotice />;
  if (!links.data) {
    return <ScreenState title="Expense"><Message title="Could not open this entry" action={<PrimaryButton label="Go back" onPress={() => router.back()} />} /></ScreenState>;
  }
  return <ExpenseForm group={group} expense={expense} links={links.data} />;
}

/** State starts from the entry once, so a refetch never overwrites typing. */
function ExpenseForm({ group, expense, links }: { group: SplitGroup; expense?: SplitExpense; links: SplitLink[] }) {
  const theme = useSplitTheme();
  const hue = useHue();
  const expenseId = expense?.id ?? 0;
  const save = useSaveSplitExpense();
  const remove = useDeleteSplitExpense();
  const shareFor = (memberId: number) => expense?.shares.find((s) => s.memberId === memberId);

  const [amountText, setAmountText] = useState(expense ? moneyText(expense.amount, group.currency) : "");
  const [title, setTitle] = useState(expense?.title ?? "");
  const [date, setDate] = useState(() => (expense ? parseISO(expense.date) : new Date()));
  const [note, setNote] = useState(expense?.note ?? "");
  const [payer, setPayer] = useState<number | null>(
    expense?.paidByMemberId ?? group.members.find((m) => m.isMe)?.id ?? group.members[0]?.id ?? null,
  );
  const [splitType, setSplitType] = useState<SplitType>(expense?.splitType ?? "equal");
  const [excluded, setExcluded] = useState<number[]>(() =>
    expense ? group.members.filter((m) => !shareFor(m.id)).map((m) => m.id) : [],
  );
  const [weights, setWeights] = useState<Record<number, number>>(() =>
    expense ? Object.fromEntries(group.members.map((m) => [m.id, shareFor(m.id)?.weight ?? 0])) : {},
  );
  const [exact, setExact] = useState<Record<number, string>>(() =>
    Object.fromEntries((expense?.shares ?? []).map((s) => [s.memberId, moneyText(s.amount, group.currency)])),
  );

  const { currency, members } = group;
  const amount = parseMoney(amountText, currency) ?? 0;
  const weightOf = (id: number) => weights[id] ?? 1;
  const result = splitAmount(
    amount,
    splitType,
    members
      .filter((m) => splitType !== "equal" || !excluded.includes(m.id))
      .map((m) => ({ memberId: m.id, weight: weightOf(m.id), amount: parseMoney(exact[m.id] ?? "", currency) ?? 0 })),
  );
  const shareOf = (id: number) => (result.ok ? (result.shares.find((s) => s.memberId === id)?.amount ?? 0) : 0);

  let hint = "";
  if (!result.ok && result.reason === "mismatch") {
    hint = `${formatMoney(Math.abs(result.difference), currency)} ${result.difference > 0 ? "left to assign" : "more than the total"}`;
  } else if (!result.ok && result.reason === "no_one") {
    hint = "Choose at least one person";
  } else if (!result.ok) {
    hint = "Enter an amount to see each share";
  }

  const me = members.find((m) => m.isMe);
  const myShare = me ? shareOf(me.id) : 0;
  const paid = me && payer === me.id && result.ok ? amount : 0;
  const existing = links.find((l) => l.expenseId === expenseId);
  const wasMine = !!me && !!expense && (expense.paidByMemberId === me.id || !!shareFor(me.id));
  const budget = useBudgetLink({ groupCurrency: currency, links, existing, reference: referenceAmount(myShare, paid), sync: group.sync, auto: !wasMine });
  const effects = (currencies: LinkCurrencies) => {
    const figures = expenseFigures(myShare, paid, currencies);
    const money = (value: number) => formatBase(Math.abs(value), currencies.baseCurrency);
    return [
      figures.amount > 0 ? `Records an expense of ${money(figures.amount)}, your share.` : "",
      figures.adjustment < 0 ? `${money(figures.adjustment)} paid for others also leaves the balance, without counting as spending.` : "",
      figures.adjustment > 0 ? "You have not paid anything yet, so the balance stays the same until you settle up." : "",
    ].filter(Boolean);
  };

  const submit = () => {
    if (!result.ok || payer === null || !budget.ready) return;
    save.mutate(
      {
        id: expenseId || undefined,
        groupId: group.id,
        title,
        amount,
        paidByMemberId: payer,
        date: format(date, "yyyy-MM-dd"),
        splitType,
        note: note || null,
        shares: result.shares,
        link: budget.choice,
      },
      {
        onSuccess: (change) => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          toast.success(
            expenseId ? "Expense updated" : "Expense added",
            change && change.before !== change.after
              ? `Your record: ${formatBase(change.before, change.currency)} → ${formatBase(change.after, change.currency)}`
              : undefined,
          );
          router.back();
        },
      },
    );
  };

  const askToDelete = () =>
    confirm({
      title: "Delete this expense?",
      message: existing
        ? budget.paused
          ? "Balances are worked out again. What it added to your accounts stays until you start sync again."
          : "Balances are worked out again, and what it added to your accounts is removed."
        : "Balances will be worked out again without it.",
      confirmLabel: "Delete",
      destructive: true,
      onConfirm: () =>
        remove.mutate(expenseId, {
          onSuccess: () => {
            toast.success("Expense deleted");
            router.back();
          },
        }),
    });

  const stepper = (id: number, change: number, icon: "remove" | "add", label: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => setWeights((w) => ({ ...w, [id]: Math.min(99, Math.max(0, weightOf(id) + change)) }))}
      className="h-11 w-11 items-center justify-center rounded-full active:opacity-60"
      style={{ backgroundColor: hue.soft }}
    >
      <Ionicons name={icon} size={18} color={theme.accent} />
    </Pressable>
  );

  return (
    <FormScreen
      title={expenseId ? "Edit expense" : "New expense"}
      action={<PrimaryButton label={expenseId ? "Save changes" : "Add expense"} busy={save.isPending} disabled={!result.ok || !title.trim() || !budget.ready} onPress={submit} />}
      hero={
        <>
          <AmountField
            currency={currency}
            value={amountText}
            autoFocus={!expenseId}
            onChangeText={(text) => isMoneyInput(text, currency) && setAmountText(text)}
          />
          <Text className="text-center text-sm font-semibold text-gray-700 dark:text-gray-300">in {group.name}</Text>
        </>
      }
    >
      <Card className="mb-5">
        <SectionLabel>What was it for?</SectionLabel>
        <Field accessibilityLabel="Title" placeholder="Dinner, taxi, tickets" value={title} onChangeText={setTitle} maxLength={80} className="mb-4" />
        <DatePicker label="Date" value={date} onChange={setDate} className="mb-0" />
      </Card>
      <Card className="mb-5 py-1">
        <PersonField label="Paid by" members={members} value={payer} onChange={setPayer} />
      </Card>

      <SectionLabel>Split</SectionLabel>
      <Segmented
        options={[{ value: "equal", label: "Equally" }, { value: "shares", label: "By shares" }, { value: "exact", label: "Amounts" }]}
        value={splitType}
        onChange={setSplitType}
      />
      <View className="mt-3 rounded-3xl px-4" style={{ backgroundColor: hue.card }}>
        {members.map((member, index) => {
          const included = !excluded.includes(member.id);
          const row = (
            <>
              <Avatar member={member} members={members} size={32} />
              <View className="flex-1">
                <Text className="text-base text-gray-900 dark:text-gray-100" numberOfLines={1}>{memberName(member)}</Text>
                {splitType === "shares" && (
                  <Text className="text-sm text-gray-500 dark:text-gray-400">{formatMoney(shareOf(member.id), currency)}</Text>
                )}
              </View>
              {splitType === "equal" && (
                <>
                  <Text className="text-base text-gray-700 dark:text-gray-300" style={{ fontVariant: ["tabular-nums"] }}>
                    {included ? formatMoney(shareOf(member.id), currency) : "Not included"}
                  </Text>
                  <Ionicons name={included ? "checkbox" : "square-outline"} size={24} color={included ? theme.accent : theme.muted} />
                </>
              )}
              {splitType === "shares" && (
                <View className="flex-row items-center gap-1">
                  {stepper(member.id, -1, "remove", `One share less for ${member.name}`)}
                  <Text accessibilityLabel={`${weightOf(member.id)} shares`} className="w-7 text-center text-base font-semibold text-gray-900 dark:text-gray-100">
                    {weightOf(member.id)}
                  </Text>
                  {stepper(member.id, 1, "add", `One share more for ${member.name}`)}
                </View>
              )}
              {splitType === "exact" && (
                <Field
                  accessibilityLabel={`Amount for ${member.name}`}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  value={exact[member.id] ?? ""}
                  onChangeText={(text) => isMoneyInput(text, currency) && setExact((e) => ({ ...e, [member.id]: text }))}
                  className="w-28 text-right"
                />
              )}
            </>
          );
          const rowClass = cn("min-h-16 flex-row items-center gap-3 py-2", index > 0 && "border-t");
          const rowStyle = { borderColor: hue.soft };
          return splitType === "equal" ? (
            <Pressable
              key={member.id}
              accessibilityRole="checkbox"
              accessibilityLabel={`Include ${member.name}`}
              accessibilityState={{ checked: included }}
              onPress={() => setExcluded((x) => (included ? [...x, member.id] : x.filter((i) => i !== member.id)))}
              className={rowClass}
              style={rowStyle}
            >
              {row}
            </Pressable>
          ) : (
            <View key={member.id} className={rowClass} style={rowStyle}>{row}</View>
          );
        })}
      </View>
      <Text accessibilityLiveRegion="polite" className="mt-2 min-h-5 text-sm text-gray-600 dark:text-gray-400">{hint}</Text>

      <Field accessibilityLabel="Note" placeholder="Note (optional)" value={note} onChangeText={setNote} maxLength={200} className="mt-3" />
      <BudgetSection
        link={budget}
        summary="Counts your part in your budget"
        question={myShare ? `Your share is ${formatMoney(myShare, currency)}` : `You paid ${formatMoney(paid, currency)}`}
        effects={effects}
      />
      {!!expenseId && <DeleteLink label="Delete expense" onPress={askToDelete} />}
    </FormScreen>
  );
}
