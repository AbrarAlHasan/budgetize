/**
 * Who still has to pay whom, gathered under the person who is owed, and below it
 * the payments already made. The two are kept apart: money can be handed to
 * someone who was owed nothing, and that must not read as them being paid back.
 */
import { Ionicons } from "@expo/vector-icons";
import { format } from "date-fns";
import * as Haptics from "expo-haptics";
import { useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { useBudgetLink } from "@/components/split/budget-link";
import { useHue } from "@/components/split/color";
import { Avatar, Card, SectionLabel, balanceTone, groupFigures, groupTransfers, memberName, useSplitTheme } from "@/components/split/parts";
import type { SplitGroup, SplitLink } from "@/db/schema/types";
import { useAddSplitSettlement, useDeleteSplitSettlement } from "@/hooks/queries/use-split-groups";
import { confirm } from "@/store/confirm-store";
import { toast } from "@/store/toast-store";
import { cn } from "@/utils/cn";
import { formatMoney, type Transfer } from "@/utils/split";

const tabular = { fontVariant: ["tabular-nums" as const] };

const sum = (list: { amount: number }[]) => list.reduce((total, item) => total + item.amount, 0);

/**
 * Cards that involve you lead, then the largest. Size counts what has been
 * received too, so ticking a payment does not reorder them.
 */
function byReceiver(group: SplitGroup, transfers: Transfer[]) {
  const me = group.members.find((m) => m.isMe)?.id;
  return [...new Set(transfers.map((t) => t.toMemberId))]
    .map((to) => {
      const lines = transfers
        .filter((t) => t.toMemberId === to)
        .sort((a, b) => Number(b.fromMemberId === me) - Number(a.fromMemberId === me) || b.amount - a.amount || a.fromMemberId - b.fromMemberId);
      return {
        to,
        lines,
        left: sum(lines),
        received: sum(group.settlements.filter((s) => s.toMemberId === to)),
        rank: to === me ? 2 : lines.some((l) => l.fromMemberId === me) ? 1 : 0,
      };
    })
    .sort((a, b) => b.rank - a.rank || b.left + b.received - (a.left + a.received) || a.to - b.to);
}

function Tick({ checked, label, onPress }: { checked: boolean; label: string; onPress: () => void }) {
  const hue = useHue();
  const theme = useSplitTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={onPress}
      className="h-12 w-12 items-center justify-center active:opacity-50"
    >
      <Ionicons name={checked ? "checkmark-circle" : "ellipse-outline"} size={28} color={checked ? theme.positive : hue.accent} />
    </Pressable>
  );
}

function ReceiverCard({ group, card, open, onToggle, onPay }: {
  group: SplitGroup;
  card: ReturnType<typeof byReceiver>[number];
  open: boolean;
  onToggle: () => void;
  onPay: (line: Transfer) => void;
}) {
  const hue = useHue();
  const theme = useSplitTheme();
  const closed = !!group.closedAt;
  const find = (id: number) => group.members.find((m) => m.id === id);
  const receiver = find(card.to);
  const who = memberName(receiver);
  const title = receiver?.isMe ? "You get back" : `${who} gets back`;
  const amount = formatMoney(card.left, group.currency);
  const note = card.received ? `${formatMoney(card.received, group.currency)} received` : null;
  const names = card.lines.map((l) => (find(l.fromMemberId)?.isMe ? "you" : memberName(find(l.fromMemberId))));
  const from = `from ${names.length > 2 ? `${names[0]} +${names.length - 1} more` : names.join(" and ")}`;
  return (
    <View className="mb-3 overflow-hidden rounded-3xl" style={{ backgroundColor: hue.card }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${title} ${amount}${note ? `, ${note}` : ""}, from ${names.join(", ")}`}
        onPress={onToggle}
        className="min-h-[72px] flex-row items-center gap-3 px-4 py-3 active:opacity-70"
      >
        <Avatar member={receiver} members={group.members} />
        <View className="flex-1">
          <Text className="text-base font-bold text-gray-900 dark:text-gray-100" numberOfLines={2}>{title}</Text>
          <Text className="text-sm text-gray-600 dark:text-gray-400" numberOfLines={1}>{from}</Text>
        </View>
        <View className="items-end">
          <Text className={cn("text-lg font-extrabold", balanceTone(card.left))} style={tabular}>{amount}</Text>
          {note && <Text className="text-xs font-semibold text-gray-600 dark:text-gray-400" style={tabular}>{note}</Text>}
        </View>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={theme.muted} />
      </Pressable>
      {open &&
        card.lines.map((line) => {
          const payer = find(line.fromMemberId);
          const value = formatMoney(line.amount, group.currency);
          const sentence = `${memberName(payer)} ${payer?.isMe ? "pay" : "pays"} ${receiver?.isMe ? "you" : who} ${value}`;
          return (
            <View key={line.fromMemberId} className="min-h-12 flex-row items-center border-t pl-6 pr-2" style={{ borderColor: hue.soft }}>
              <View accessible accessibilityLabel={`${sentence}.`} className="min-h-12 flex-1 flex-row items-center gap-3 py-2">
                <Avatar member={payer} members={group.members} size={28} />
                <Text className="flex-1 text-base text-gray-900 dark:text-gray-100" numberOfLines={1}>{memberName(payer)}</Text>
                <Text className="text-base font-bold text-gray-900 dark:text-gray-100" style={tabular}>{value}</Text>
              </View>
              {closed ? <View className="w-4" /> : <Tick checked={false} label={`Paid: ${sentence}`} onPress={() => onPay(line)} />}
            </View>
          );
        })}
    </View>
  );
}

/** Every payment recorded, newest first, said exactly as it happened. */
function PaymentsMade({ group, onUndo }: { group: SplitGroup; onUndo: (settlement: SplitGroup["settlements"][number]) => void }) {
  const hue = useHue();
  const find = (id: number) => group.members.find((m) => m.id === id);
  return (
    <View className="mb-3 overflow-hidden rounded-3xl" style={{ backgroundColor: hue.card }}>
      {[...group.settlements]
        .sort((a, b) => b.id - a.id)
        .map((settlement, index) => {
          const payer = find(settlement.fromMemberId);
          const receiver = find(settlement.toMemberId);
          const value = formatMoney(settlement.amount, group.currency);
          const sentence = `${memberName(payer)} paid ${receiver?.isMe ? "you" : memberName(receiver)}`;
          return (
            <View key={settlement.id} className={cn("min-h-14 flex-row items-center gap-3 pl-4 pr-2", index > 0 && "border-t")} style={{ borderColor: hue.soft }}>
              <View style={{ opacity: 0.45 }}>
                <Avatar member={payer} members={group.members} size={28} />
              </View>
              <Text className="flex-1 py-2 text-base text-gray-500 line-through dark:text-gray-400" numberOfLines={2}>{sentence}</Text>
              <Text className="text-base font-bold text-gray-500 line-through dark:text-gray-400" style={tabular}>{value}</Text>
              {group.closedAt ? <View className="w-2" /> : <Tick checked label={`Paid: ${sentence} ${value}`} onPress={() => onUndo(settlement)} />}
            </View>
          );
        })}
    </View>
  );
}

export function Balances({ group, links }: { group: SplitGroup; links: SplitLink[] }) {
  const { balances, me } = groupFigures(group);
  const transfers = groupTransfers(group);
  const cards = byReceiver(group, transfers);
  const closed = !!group.closedAt;
  const [toggled, setToggled] = useState<Record<number, boolean>>({});
  const save = useAddSplitSettlement();
  const remove = useDeleteSplitSettlement();
  const saving = useRef(false);
  // The account and rate a synced group records its payments with
  const budget = useBudgetLink({ groupCurrency: group.currency, links, reference: 1, sync: group.sync, auto: true });
  const even = group.members.filter((m) => !balances.get(m.id));
  const left = `${transfers.length} ${transfers.length === 1 ? "payment" : "payments"}`;

  const pay = (line: Transfer) => {
    if (saving.current) return;
    const mine = !!me && (line.fromMemberId === me.id || line.toMemberId === me.id);
    if (mine && !budget.ready) return toast.error("No account to record this in", "Stop sync for this group, then start it again.");
    const link = mine ? budget.choice : undefined;
    saving.current = true;
    save.mutate(
      { groupId: group.id, fromMemberId: line.fromMemberId, toMemberId: line.toMemberId, amount: line.amount, date: format(new Date(), "yyyy-MM-dd"), link },
      {
        onSuccess: () => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          toast.success("Marked paid", link ? "Your account balance is updated." : undefined);
        },
        onSettled: () => {
          saving.current = false;
        },
      },
    );
  };

  const undo = (line: SplitGroup["settlements"][number]) => {
    const recorded = links.some((l) => l.settlementId === line.id);
    confirm({
      title: "Mark as not paid?",
      message: `The repayment of ${formatMoney(line.amount, group.currency)} is deleted.${
        !recorded ? "" : group.sync.state === "paused" ? " Your account changes when you start sync again." : " The change on your account is undone too."
      }`,
      confirmLabel: "Not paid",
      destructive: true,
      onConfirm: () => remove.mutate(line.id),
    });
  };

  return (
    <>
      <SectionLabel>
        {!transfers.length ? "Nothing to settle" : `${closed ? "Left unsettled" : "To settle up"} · ${left}`}
      </SectionLabel>
      {transfers.length > 0 && !closed && (
        <Text className="-mt-1 mb-3 text-sm text-gray-600 dark:text-gray-400">
          Tick a payment once it&apos;s paid.
        </Text>
      )}
      {!cards.length && (
        <Card className="mb-3">
          <Text className="text-center text-base font-semibold text-gray-900 dark:text-gray-100">Everyone is settled up</Text>
        </Card>
      )}
      {cards.map((card) => {
        const open = toggled[card.to] ?? true;
        return (
          <ReceiverCard
            key={card.to}
            group={group}
            card={card}
            open={open}
            onToggle={() => setToggled((current) => ({ ...current, [card.to]: !open }))}
            onPay={pay}
          />
        );
      })}
      {cards.length > 0 && even.length > 0 && (
        <Text className="mb-2 text-sm leading-5 text-gray-600 dark:text-gray-400">
          Settled up: {even.map(memberName).join(", ")}
        </Text>
      )}
      {group.settlements.length > 0 && (
        <View className="mt-2">
          <SectionLabel>{`Payments made · ${group.settlements.length}`}</SectionLabel>
          <PaymentsMade group={group} onUndo={undo} />
        </View>
      )}
    </>
  );
}
