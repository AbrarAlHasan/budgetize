import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useColorScheme } from "nativewind";
import type { ComponentProps, ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { SplitGroup, SplitMember } from "@/db/schema/types";
import { cn } from "@/utils/cn";
import { computeBalances, formatMoney } from "@/utils/split";

/** All carry white initials at 4.5:1 or better. */
const AVATAR_COLORS = ["#2563EB", "#0F766E", "#B45309", "#BE123C", "#4D7C0F", "#0369A1", "#A21CAF", "#57534E"];

export const memberName = (member?: SplitMember) =>
  !member ? "Someone" : member.isMe ? "You" : member.name;

export function groupFigures(group: SplitGroup) {
  const balances = computeBalances(group.members.map((m) => m.id), group.expenses, group.settlements);
  const me = group.members.find((m) => m.isMe);
  return {
    balances,
    me,
    mine: me ? (balances.get(me.id) ?? 0) : 0,
    total: group.expenses.reduce((sum, e) => sum + e.amount, 0),
  };
}

export function useSplitTheme() {
  const dark = useColorScheme().colorScheme === "dark";
  return {
    dark,
    accent: dark ? "#60A5FA" : "#2563EB",
    muted: dark ? "#9CA3AF" : "#6B7280",
    positive: dark ? "#34D399" : "#047857",
    negative: dark ? "#FB923C" : "#C2410C",
    header: {
      headerStyle: { backgroundColor: dark ? "#000000" : "#F9FAFB" },
      headerShadowVisible: false,
      headerTintColor: dark ? "#60A5FA" : "#2563EB",
      headerTitleStyle: { color: dark ? "#F3F4F6" : "#111827" },
    },
  };
}

export const balanceTone = (amount: number) =>
  amount > 0
    ? "text-emerald-700 dark:text-emerald-400"
    : amount < 0
      ? "text-orange-700 dark:text-orange-400"
      : "text-gray-500 dark:text-gray-400";

export function Avatar({ member, members, size = 40 }: { member?: SplitMember; members: SplitMember[]; size?: number }) {
  const index = Math.max(0, members.findIndex((m) => m.id === member?.id));
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="items-center justify-center"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: AVATAR_COLORS[index % AVATAR_COLORS.length] }}
    >
      <Text allowFontScaling={false} className="font-semibold text-white" style={{ fontSize: size * 0.4 }}>
        {(member?.name ?? "?").trim().charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

export function AvatarStack({ members }: { members: SplitMember[] }) {
  const shown = members.slice(0, 5);
  return (
    <View className="flex-row items-center">
      {shown.map((member, index) => (
        <View key={member.id} className="rounded-full border-2 border-white dark:border-gray-900" style={{ marginLeft: index ? -8 : 0 }}>
          <Avatar member={member} members={members} size={26} />
        </View>
      ))}
      {members.length > shown.length && (
        <Text className="ml-2 text-xs text-gray-500 dark:text-gray-400">+{members.length - shown.length}</Text>
      )}
    </View>
  );
}

/**
 * One line per person, growing right from the centre when the group owes them
 * and left when they owe. The longest bar is the largest balance.
 */
export function BalanceBars({ group, balances }: { group: SplitGroup; balances: Map<number, number> }) {
  const theme = useSplitTheme();
  const largest = Math.max(1, ...[...balances.values()].map(Math.abs));
  return (
    <View className="rounded-2xl bg-white px-4 py-1 dark:bg-gray-900">
      {group.members.map((member, index) => {
        const amount = balances.get(member.id) ?? 0;
        const width = `${(Math.abs(amount) / largest) * 100}%` as const;
        const words =
          amount === 0
            ? "settled up"
            : `${member.isMe ? (amount > 0 ? "get back" : "owe") : amount > 0 ? "gets back" : "owes"} ${formatMoney(Math.abs(amount), group.currency)}`;
        return (
          <View
            key={member.id}
            accessible
            accessibilityLabel={`${memberName(member)} ${words}`}
            className={cn("py-3", index > 0 && "border-t border-gray-100 dark:border-gray-800")}
          >
            <View className="flex-row items-center gap-3">
              <Avatar member={member} members={group.members} size={32} />
              <Text className="flex-1 text-base font-medium text-gray-900 dark:text-gray-100" numberOfLines={1}>
                {memberName(member)}
              </Text>
              <Text className={cn("text-sm font-semibold", balanceTone(amount))} style={{ fontVariant: ["tabular-nums"] }}>
                {words}
              </Text>
            </View>
            <View className="mt-2.5 flex-row items-center">
              <View className="h-1.5 flex-1 flex-row justify-end overflow-hidden rounded-l-full bg-gray-100 dark:bg-gray-800">
                {amount < 0 && <View className="h-full rounded-l-full" style={{ width, backgroundColor: theme.negative }} />}
              </View>
              <View className="h-3.5 w-0.5 bg-gray-400 dark:bg-gray-500" />
              <View className="h-1.5 flex-1 overflow-hidden rounded-r-full bg-gray-100 dark:bg-gray-800">
                {amount > 0 && <View className="h-full rounded-r-full" style={{ width, backgroundColor: theme.positive }} />}
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}

export function Segmented<T extends string>({ options, value, onChange }: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View accessibilityRole="tablist" className="flex-row rounded-xl bg-gray-200/70 p-1 dark:bg-gray-800">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            className={cn("min-h-11 flex-1 items-center justify-center rounded-lg px-2", selected && "bg-white dark:bg-gray-600")}
          >
            <Text className={cn("text-sm font-semibold", selected ? "text-gray-900 dark:text-white" : "text-gray-600 dark:text-gray-400")}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function MemberChips({ members, value, onChange, label }: {
  members: SplitMember[];
  value: number | null;
  onChange: (id: number) => void;
  label: string;
}) {
  return (
    <View className="mb-5">
      <SectionLabel>{label}</SectionLabel>
      <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
        {members.map((member) => {
          const selected = member.id === value;
          return (
            <Pressable
              key={member.id}
              accessibilityRole="radio"
              accessibilityLabel={`${label}: ${memberName(member)}`}
              accessibilityState={{ checked: selected }}
              onPress={() => onChange(member.id)}
              className={cn(
                "min-h-11 flex-row items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-4",
                selected
                  ? "border-blue-600 bg-blue-50 dark:border-blue-400 dark:bg-blue-950"
                  : "border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900",
              )}
            >
              <Avatar member={member} members={members} size={30} />
              <Text className={cn("text-sm font-medium", selected ? "text-blue-800 dark:text-blue-200" : "text-gray-800 dark:text-gray-200")}>
                {memberName(member)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <Text className="mb-2 text-sm font-medium text-gray-600 dark:text-gray-400">{children}</Text>;
}

export function PrimaryButton({ label, icon, onPress, disabled, busy }: {
  label: string;
  icon?: ComponentProps<typeof Ionicons>["name"];
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      disabled={disabled || busy}
      onPress={onPress}
      className={cn(
        "min-h-[52px] flex-row items-center justify-center gap-2 rounded-2xl bg-blue-600 px-5 active:bg-blue-700",
        disabled && "opacity-40",
      )}
    >
      {busy ? (
        <ActivityIndicator color="#FFFFFF" />
      ) : (
        <>
          {icon && <Ionicons name={icon} size={20} color="#FFFFFF" />}
          <Text className="text-base font-semibold text-white">{label}</Text>
        </>
      )}
    </Pressable>
  );
}

/** Keeps the main action within thumb reach and clear of the home indicator. */
export function BottomBar({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View className="bg-gray-50 px-5 pt-3 dark:bg-black" style={{ paddingBottom: Math.max(insets.bottom, 16) }}>
      {children}
    </View>
  );
}

export function Message({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <View className="items-center px-6 py-10">
      <Text className="text-center text-lg font-semibold text-gray-900 dark:text-gray-100">{title}</Text>
      {body && <Text className="mt-2 text-center text-sm leading-5 text-gray-600 dark:text-gray-400">{body}</Text>}
      {action && <View className="mt-5 self-stretch">{action}</View>}
    </View>
  );
}

/** Shown by a form reached for a group that has since been closed. */
export function ClosedNotice() {
  return (
    <Message
      title="This group is closed"
      body="Reopen it from the group screen to make changes."
      action={<PrimaryButton label="Go back" onPress={() => router.back()} />}
    />
  );
}

export function Loading() {
  return (
    <View className="flex-1 items-center justify-center bg-gray-50 dark:bg-black">
      <ActivityIndicator accessibilityLabel="Loading" size="large" color="#3B82F6" />
    </View>
  );
}
