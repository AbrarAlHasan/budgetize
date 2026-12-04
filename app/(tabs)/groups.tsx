import { Ionicons } from "@expo/vector-icons";
import { format, parseISO } from "date-fns";
import { router } from "expo-router";
import { useIsFocused } from "expo-router/react-navigation";
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { SplitOrbIntro } from "@/components/split/intro";
import { OrbIcon, SPLIT_ORB } from "@/components/split/orb-icon";
import { AvatarStack, Loading, Message, PrimaryButton, Segmented, balanceTone, groupFigures, useSplitTheme } from "@/components/split/parts";
import type { SplitGroup } from "@/db/schema/types";
import { useSplitGroups } from "@/hooks/queries/use-split-groups";
import { useMarkInteractive } from "@/hooks/use-mark-interactive";
import { useSettingsStore } from "@/store/settings-store";
import { cn } from "@/utils/cn";
import { formatMoney, positionTotals, type CurrencyTotal } from "@/utils/split";

const newGroup = () => router.push("/groups/edit");

/** The pastel summary card of the Exchange tab, with one line per currency. */
function SummaryCard({ label, icon, color, background, totals, groups }: {
  label: string;
  icon: "arrow-down" | "arrow-up";
  color: string;
  background: string;
  totals: CurrencyTotal[];
  groups: number;
}) {
  const count = `${groups} ${groups === 1 ? "group" : "groups"}`;
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${totals.map((t) => formatMoney(t.amount, t.currency)).join(", ")}, in ${count}`}
      className="flex-1 rounded-2xl p-4"
      style={{ backgroundColor: background }}
    >
      <View className="mb-2 flex-row items-center justify-between">
        <Text className="text-xs font-medium text-gray-600">{label}</Text>
        <Ionicons name={icon} size={16} color={color} />
      </View>
      {totals.map((total, index) => (
        <Text
          key={total.currency}
          className={cn("font-bold text-gray-900", index === 0 ? "text-2xl" : "text-base")}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {formatMoney(total.amount, total.currency)}
        </Text>
      ))}
      <Text className="mt-1 text-xs text-gray-600">{count}</Text>
    </View>
  );
}

function GroupRow({ group }: { group: SplitGroup }) {
  const { mine, total } = groupFigures(group);
  const status = mine === 0 ? "Settled up" : mine > 0 ? "You get back" : "You owe";
  const amount = mine === 0 ? "" : formatMoney(Math.abs(mine), group.currency);
  const theme = useSplitTheme();
  const badge = {
    on: { icon: "sync" as const, color: theme.positive, label: "Synced" },
    paused: { icon: "pause-circle-outline" as const, color: theme.negative, label: "Sync stopped" },
    off: null,
  }[group.sync.state];
  const sync = group.closedAt
    ? { icon: "lock-closed-outline" as const, color: theme.muted, label: `Closed ${format(parseISO(group.closedAt), "d MMM yyyy")}` }
    : badge;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${group.name}. ${status} ${amount}${sync ? `. ${sync.label}` : ""}`}
      onPress={() => router.push({ pathname: "/groups/[id]", params: { id: String(group.id) } })}
      className="mb-3 rounded-2xl bg-white p-4 active:opacity-70 dark:bg-gray-900"
    >
      <View className="flex-row items-start gap-3">
        <View className="flex-1">
          <Text className="text-lg font-semibold text-gray-900 dark:text-gray-100" numberOfLines={2}>{group.name}</Text>
          <Text className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">{formatMoney(total, group.currency)} spent</Text>
        </View>
        <View className="items-end">
          <Text className={cn("text-xs font-medium", balanceTone(mine))}>{status}</Text>
          {!!amount && (
            <Text className={cn("text-lg font-bold", balanceTone(mine))} style={{ fontVariant: ["tabular-nums"] }}>{amount}</Text>
          )}
        </View>
      </View>
      <View className="mt-3 flex-row items-center justify-between gap-3">
        <AvatarStack members={group.members} />
        {sync && (
          <View className="flex-row items-center gap-1">
            <Ionicons name={sync.icon} size={14} color={sync.color} />
            <Text className="text-xs font-medium text-gray-600 dark:text-gray-400">{sync.label}</Text>
          </View>
        )}
      </View>
    </Pressable>
  );
}

export default function GroupsScreen() {
  useMarkInteractive();
  const theme = useSplitTheme();
  const appCurrency = useSettingsStore((state) => state.settings.currency) || "INR";
  const { data: groups = [], isLoading, isError, refetch } = useSplitGroups();
  // Only a pull shows the spinner; a refetch after saving must not push the list down.
  const [pulling, setPulling] = useState(false);
  const pull = () => {
    setPulling(true);
    refetch().finally(() => setPulling(false));
  };
  const open = groups.filter((group) => !group.closedAt);
  const closed = groups
    .filter((group) => group.closedAt)
    .sort((a, b) => b.closedAt!.localeCompare(a.closedAt!));
  const [picked, setPicked] = useState<"open" | "closed">("open");
  const view = closed.length ? picked : "open";
  const { receive, pay } = positionTotals(
    open.map((group) => ({ currency: group.currency, mine: groupFigures(group).mine })),
    appCurrency,
  );
  const introSeen = useSettingsStore((state) => state.settings.splitOrbIntroSeen);
  const setIntroSeen = useSettingsStore((state) => state.updateSplitOrbIntroSeen);

  // A modal sits above every tab, so it is only up while this one is in front.
  const focused = useIsFocused();

  return (
    <SafeAreaView className="flex-1 bg-gray-50 dark:bg-black" edges={["top"]}>
      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} />}
      >
        <View className="px-5 py-6">
          <View className="mb-6 flex-row items-center justify-between gap-3">
            <OrbIcon size={44} color={theme.accent} />
            <View className="flex-1">
              <Text className="mb-1 text-3xl font-bold text-gray-900 dark:text-gray-100" numberOfLines={1} adjustsFontSizeToFit>{SPLIT_ORB.name}</Text>
              <Text className="text-sm text-gray-500 dark:text-gray-400">{SPLIT_ORB.tagline}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="New group"
              onPress={newGroup}
              className="h-11 w-11 items-center justify-center rounded-full bg-gray-100 active:opacity-60 dark:bg-gray-800"
            >
              <Ionicons name="add-circle" size={24} color="#3B82F6" />
            </Pressable>
          </View>

          {isLoading ? (
            <View className="h-60"><Loading /></View>
          ) : isError ? (
            <Message title="Could not load your groups" action={<PrimaryButton label="Try again" onPress={() => refetch()} />} />
          ) : groups.length === 0 ? (
            <Message
              title="Who owes whom, worked out"
              body="Make a group, add what each person paid, and see the fewest payments that settle it. Groups stay on this phone; you can send a summary to anyone."
              action={<PrimaryButton label="New group" icon="add" onPress={newGroup} />}
            />
          ) : (
            <>
              {closed.length > 0 && (
                <View className="mb-5">
                  <Segmented
                    options={[{ value: "open", label: `Open (${open.length})` }, { value: "closed", label: `Closed (${closed.length})` }]}
                    value={view}
                    onChange={setPicked}
                  />
                </View>
              )}
              {view === "closed" ? (
                closed.map((group) => <GroupRow key={group.id} group={group} />)
              ) : open.length === 0 ? (
                <Message
                  title="No open groups"
                  body="Start a new one, or reopen a closed group."
                  action={<PrimaryButton label="New group" icon="add" onPress={newGroup} />}
                />
              ) : (
                <>
                  <View className="mb-6 flex-row gap-3">
                    <SummaryCard label="To Receive" icon="arrow-down" color="#3B82F6" background="#DBEAFE" totals={receive.totals} groups={receive.groups} />
                    <SummaryCard label="To Pay" icon="arrow-up" color="#F59E0B" background="#FEF3C7" totals={pay.totals} groups={pay.groups} />
                  </View>
                  {open.map((group) => <GroupRow key={group.id} group={group} />)}
                </>
              )}
            </>
          )}

          {!isLoading && (
            <Pressable
              accessibilityRole="button"
              onPress={() => setIntroSeen(false)}
              className="mt-3 min-h-11 flex-row items-center justify-center gap-1.5 active:opacity-60"
            >
              <Ionicons name="help-circle-outline" size={18} color={theme.accent} />
              <Text className="text-sm font-semibold text-blue-700 dark:text-blue-400">How {SPLIT_ORB.name} works</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
      <SplitOrbIntro
        visible={focused && !isLoading && !introSeen}
        hasGroups={groups.length > 0}
        onDone={() => setIntroSeen(true)}
        onNewGroup={() => {
          setIntroSeen(true);
          newGroup();
        }}
      />
    </SafeAreaView>
  );
}
