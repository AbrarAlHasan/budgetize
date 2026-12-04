import { Ionicons } from "@expo/vector-icons";
import { format, parseISO } from "date-fns";
import { router } from "expo-router";
import { useIsFocused } from "expo-router/react-navigation";
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { groupSwatch, resolveHue, useHue } from "@/components/split/color";
import { SplitOrbIntro } from "@/components/split/intro";
import { OrbIcon, SPLIT_ORB } from "@/components/split/orb-icon";
import { AvatarStack, HeaderButton, Hero, Loading, Message, PrimaryButton, Segmented, balanceTone, groupFigures, useSplitTheme } from "@/components/split/parts";
import type { SplitGroup } from "@/db/schema/types";
import { useSplitGroups } from "@/hooks/queries/use-split-groups";
import { useMarkInteractive } from "@/hooks/use-mark-interactive";
import { useSettingsStore } from "@/store/settings-store";
import { cn } from "@/utils/cn";
import { formatMoney } from "@/utils/split";

const newGroup = () => router.push("/groups/edit");

/** A group is a light tint of its own colour, marked with a solid shape. */
function GroupCard({ group }: { group: SplitGroup }) {
  const { dark } = useSplitTheme();
  const { mine, total } = groupFigures(group);
  const status = mine === 0 ? "Settled up" : mine > 0 ? "You get back" : "You owe";
  const amount = mine === 0 ? "" : formatMoney(Math.abs(mine), group.currency);
  const hue = resolveHue(groupSwatch(group.id, !!group.closedAt), dark);
  const badge = {
    on: { icon: "sync" as const, label: "Synced" },
    paused: { icon: "pause-circle" as const, label: "Sync stopped" },
    off: null,
  }[group.sync.state];
  const sync = group.closedAt
    ? { icon: "lock-closed" as const, label: `Closed ${format(parseISO(group.closedAt), "d MMM yyyy")}` }
    : badge;
  const people = `${group.members.length} ${group.members.length === 1 ? "person" : "people"}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${group.name}, ${people}. ${status} ${amount}${sync ? `. ${sync.label}` : ""}`}
      onPress={() => router.push({ pathname: "/groups/[id]", params: { id: String(group.id) } })}
      className="mb-4 overflow-hidden rounded-[28px] p-5 active:opacity-85"
      style={{ backgroundColor: hue.soft }}
    >
      <View pointerEvents="none" className="absolute -right-8 -top-10 h-32 w-32 rounded-full" style={{ backgroundColor: hue.main, opacity: 0.12 }} />
      <View className="flex-row items-center gap-3">
        <View className="h-12 w-12 items-center justify-center rounded-2xl" style={{ backgroundColor: hue.main }}>
          <OrbIcon size={26} color="#FFFFFF" />
        </View>
        <View className="flex-1">
          <Text className="text-xl font-extrabold text-gray-900 dark:text-white" numberOfLines={2}>{group.name}</Text>
          <Text className="text-sm font-medium text-gray-700 dark:text-gray-300">{formatMoney(total, group.currency)} spent</Text>
        </View>
      </View>
      {sync && (
        <View className="mt-3 flex-row items-center gap-1.5 self-start rounded-full px-3 py-1" style={{ backgroundColor: hue.card }}>
          <Ionicons name={sync.icon} size={13} color={hue.accent} />
          <Text className="text-xs font-semibold" style={{ color: hue.accent }}>{sync.label}</Text>
        </View>
      )}
      <View className="mt-4 flex-row flex-wrap items-end justify-between gap-3">
        <AvatarStack members={group.members} ring={hue.card} />
        <View className="ml-auto items-end rounded-2xl px-4 py-2" style={{ backgroundColor: hue.card }}>
          <Text className={cn("text-xs font-bold", balanceTone(mine))}>{status}</Text>
          {!!amount && (
            <Text className={cn("text-xl font-extrabold", balanceTone(mine))} style={{ fontVariant: ["tabular-nums"] }}>{amount}</Text>
          )}
        </View>
      </View>
    </Pressable>
  );
}

export default function GroupsScreen() {
  useMarkInteractive();
  const hue = useHue();
  const insets = useSafeAreaInsets();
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
  const introSeen = useSettingsStore((state) => state.settings.splitOrbIntroSeen);
  const setIntroSeen = useSettingsStore((state) => state.updateSplitOrbIntroSeen);

  // A modal sits above every tab, so it is only up while this one is in front.
  const focused = useIsFocused();

  return (
    <View className="flex-1" style={{ backgroundColor: hue.page }}>
      {/* Stays put, so the status bar always sits on the header tint. */}
      <View style={{ height: insets.top, backgroundColor: hue.soft }} />
      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} tintColor={hue.accent} />}
      >
        <Hero plain>
          <View className="flex-row items-center gap-3 pt-2">
            <View className="h-12 w-12 items-center justify-center rounded-full" style={{ backgroundColor: hue.main }}>
              <OrbIcon size={28} color="#FFFFFF" />
            </View>
            <View className="flex-1">
              <Text accessibilityRole="header" className="text-3xl font-extrabold text-gray-900 dark:text-white" numberOfLines={1} adjustsFontSizeToFit>{SPLIT_ORB.name}</Text>
              <Text className="text-sm font-medium text-gray-700 dark:text-gray-300">{SPLIT_ORB.tagline}</Text>
            </View>
            <HeaderButton icon="add" label="New group" onPress={newGroup} solid />
          </View>
        </Hero>

        <View className="px-5 pb-6 pt-5">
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
                closed.map((group) => <GroupCard key={group.id} group={group} />)
              ) : open.length === 0 ? (
                <Message
                  title="No open groups"
                  body="Start a new one, or reopen a closed group."
                  action={<PrimaryButton label="New group" icon="add" onPress={newGroup} />}
                />
              ) : (
                open.map((group) => <GroupCard key={group.id} group={group} />)
              )}
            </>
          )}

          {!isLoading && (
            <Pressable
              accessibilityRole="button"
              onPress={() => setIntroSeen(false)}
              className="mt-1 min-h-11 flex-row items-center justify-center gap-1.5 active:opacity-60"
            >
              <Ionicons name="help-circle" size={18} color={hue.accent} />
              <Text className="text-sm font-bold" style={{ color: hue.accent }}>How {SPLIT_ORB.name} works</Text>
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
    </View>
  );
}
