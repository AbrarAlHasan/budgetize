/** Whether a group is synced with the user's expenses, and the controls for it. */
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { useHue } from "@/components/split/color";
import { useSplitTheme } from "@/components/split/parts";
import type { SplitGroup, SplitLink } from "@/db/schema/types";
import { useAccounts } from "@/hooks/queries/use-accounts";
import { useRemoveGroupSync, useStopGroupSync } from "@/hooks/queries/use-split-groups";
import { confirm } from "@/store/confirm-store";
import { toast } from "@/store/toast-store";
import { cn } from "@/utils/cn";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Entries that involve the user, and how many of them are in their accounts. */
function coverage(group: SplitGroup, links: SplitLink[]) {
  const me = group.members.find((m) => m.isMe)?.id;
  const expenses = group.expenses.filter((e) => e.paidByMemberId === me || e.shares.some((s) => s.memberId === me));
  const settlements = group.settlements.filter((s) => s.fromMemberId === me || s.toMemberId === me);
  const synced =
    expenses.filter((e) => links.some((l) => l.expenseId === e.id)).length +
    settlements.filter((s) => links.some((l) => l.settlementId === s.id)).length;
  return { synced, total: expenses.length + settlements.length };
}

export function SyncCard({ group, links }: { group: SplitGroup; links: SplitLink[] }) {
  const theme = useSplitTheme();
  const hue = useHue();
  const { data: accounts = [] } = useAccounts();
  const stop = useStopGroupSync();
  const remove = useRemoveGroupSync();
  const { state } = group.sync;
  const { synced, total } = coverage(group, links);
  const account = accounts.find((a) => a.id === group.sync.accountId)?.name;
  const progress = total ? `${synced} of ${count(total, "entry", "entries")} in your expenses` : "No entries involve you yet";

  const status = {
    on: {
      icon: "sync" as const,
      color: theme.positive,
      title: "Synced with your expenses",
      detail: account ? `${progress} · ${account}` : "The account is gone. Stop sync and start it again.",
    },
    paused: {
      icon: "pause" as const,
      color: theme.negative,
      title: "Sync stopped",
      detail: "Changes here are not reaching your expenses.",
    },
    off: {
      icon: "cloud-offline-outline" as const,
      color: theme.muted,
      title: "Not synced with your expenses",
      detail: synced ? `${progress}, added one by one` : "Sync to add your entries and keep them up to date.",
    },
  }[state];

  const start = () => router.push({ pathname: "/groups/sync", params: { groupId: String(group.id) } });
  const askToRemove = () => {
    const transactions = links.filter((l) => l.hasTransaction).length;
    const balances = links.some((l) => l.adjustment !== 0);
    const parts = [
      transactions ? `deletes ${count(transactions, "transaction", "transactions")} this group added to your expenses` : "",
      balances ? "undoes its changes to your account balances" : "",
    ].filter(Boolean);
    confirm({
      title: "Remove sync?",
      message: `${parts.length ? `This ${parts.join(" and ")}.` : "This group has added nothing to your expenses yet."} The group and its entries stay.`,
      confirmLabel: "Remove sync",
      destructive: true,
      onConfirm: () => remove.mutate(group.id, { onSuccess: () => toast.success("Sync removed") }),
    });
  };

  const action = (label: string, onPress: () => void, destructive = false) => (
    <Pressable accessibilityRole="button" onPress={onPress} className="min-h-11 justify-center pr-6 active:opacity-60">
      <Text className={cn("text-sm font-bold", destructive && "text-red-600 dark:text-red-400")} style={destructive ? undefined : { color: hue.accent }}>
        {label}
      </Text>
    </Pressable>
  );

  return (
    <View className="mb-5 rounded-3xl px-4 pb-1 pt-4" style={{ backgroundColor: hue.card }}>
      <View accessible className="flex-row items-start gap-3">
        <View className="h-10 w-10 items-center justify-center rounded-full" style={{ backgroundColor: status.color }}>
          <Ionicons name={status.icon} size={20} color={theme.dark ? "#0B1220" : "#FFFFFF"} />
        </View>
        <View className="flex-1">
          <Text className="text-base font-semibold text-gray-900 dark:text-gray-100">{status.title}</Text>
          <Text className="text-sm leading-5 text-gray-600 dark:text-gray-400">{status.detail}</Text>
        </View>
      </View>
      <View className="mt-1 flex-row pl-[52px]">
        {state === "on" && action("Stop sync", () => stop.mutate(group.id, { onSuccess: () => toast.success("Sync stopped") }))}
        {state === "paused" && action("Start again", start)}
        {state === "off" && action("Start sync", start)}
        {(state !== "off" || links.length > 0) && action("Remove sync", askToRemove, true)}
      </View>
    </View>
  );
}
