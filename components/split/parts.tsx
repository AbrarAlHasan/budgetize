import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useColorScheme } from "nativewind";
import type { ComponentProps, ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useHue } from "@/components/split/color";

import type { SplitGroup, SplitMember } from "@/db/schema/types";
import { cn } from "@/utils/cn";
import { computeBalances, remainingTransfers } from "@/utils/split";

/** All carry white initials at 4.5:1 or better. */
export const AVATAR_COLORS = ["#2563EB", "#0F766E", "#B45309", "#BE123C", "#4D7C0F", "#0369A1", "#A21CAF", "#57534E"];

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

/** Who still has to pay whom, the same on every screen that lists it. */
export const groupTransfers = (group: SplitGroup) =>
  remainingTransfers(group.members.map((m) => m.id), group.expenses, group.settlements);

export function useSplitTheme() {
  const dark = useColorScheme().colorScheme === "dark";
  const hue = useHue();
  return {
    dark,
    accent: hue.accent,
    muted: dark ? "#9CA3AF" : "#6B7280",
    positive: dark ? "#34D399" : "#047857",
    negative: dark ? "#FB923C" : "#C2410C",
  };
}

export const balanceTone = (amount: number) =>
  amount > 0
    ? "text-emerald-700 dark:text-emerald-400"
    : amount < 0
      ? "text-orange-700 dark:text-orange-400"
      : "text-gray-500 dark:text-gray-400";

type Person = Pick<SplitMember, "id" | "name">;

export function Avatar({ member, members, size = 40 }: { member?: Person; members: Person[]; size?: number }) {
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

/** Overlapping initials, ringed in the colour behind them. */
export function AvatarStack({ members, ring, size = 30 }: { members: Person[]; ring: string; size?: number }) {
  const shown = members.slice(0, 5);
  return (
    <View className="flex-row items-center">
      {shown.map((member, index) => (
        <View key={member.id} className="rounded-full border-2" style={{ borderColor: ring, marginLeft: index ? -8 : 0 }}>
          <Avatar member={member} members={members} size={size} />
        </View>
      ))}
      {members.length > shown.length && (
        <Text className="ml-2 text-sm font-semibold text-gray-700 dark:text-gray-300">+{members.length - shown.length}</Text>
      )}
    </View>
  );
}

/** The coloured circles that decorate a light hero. */
function Shapes() {
  const hue = useHue();
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className="absolute inset-0">
      <View className="absolute -left-12 top-6 h-28 w-28 rounded-full" style={{ backgroundColor: hue.main, opacity: 0.1 }} />
      <View className="absolute right-7 top-3 h-9 w-9 rounded-full border-[6px]" style={{ borderColor: hue.main, opacity: 0.3 }} />
      <View className="absolute -bottom-9 -right-9 h-24 w-24 rounded-full" style={{ backgroundColor: hue.main }} />
    </View>
  );
}

export function HeaderButton({ icon, label, onPress, solid }: {
  icon: ComponentProps<typeof Ionicons>["name"];
  label: string;
  onPress: () => void;
  /** Filled, for the one action a screen leads with. */
  solid?: boolean;
}) {
  const hue = useHue();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="h-11 w-11 items-center justify-center rounded-full active:opacity-60"
      style={{ backgroundColor: solid ? hue.main : hue.card }}
    >
      <Ionicons name={icon} size={solid ? 26 : 22} color={solid ? "#FFFFFF" : hue.accent} />
    </Pressable>
  );
}

/** The tinted navigation bar that replaces the system header on group screens. */
export function ScreenHeader({ title, right }: { title: string; right?: ReactNode }) {
  const hue = useHue();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: hue.soft, paddingTop: insets.top }}>
      <View className="min-h-14 flex-row items-center gap-2 px-4 py-1">
        <View className="w-24 flex-row">
          <HeaderButton icon="chevron-back" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/groups"))} />
        </View>
        <Text accessibilityRole="header" className="flex-1 text-center text-lg font-bold text-gray-900 dark:text-white" numberOfLines={1}>
          {title}
        </Text>
        <View className="w-24 flex-row justify-end gap-2">{right}</View>
      </View>
    </View>
  );
}

/**
 * The light tinted block that opens a scrolling screen. The filler above it
 * keeps the tint unbroken when the list is pulled down.
 */
export function Hero({ children, plain }: { children: ReactNode; plain?: boolean }) {
  const hue = useHue();
  return (
    <View>
      <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: -600, height: 600, backgroundColor: hue.soft }} />
      <View className="overflow-hidden rounded-b-[32px] px-5 pb-6 pt-2" style={{ backgroundColor: hue.soft }}>
        {!plain && <Shapes />}
        {children}
      </View>
    </View>
  );
}

/** A route with nothing to show: loading, missing or closed, always with a way back. */
export function ScreenState({ title, children }: { title: string; children: ReactNode }) {
  const hue = useHue();
  return (
    <View className="flex-1" style={{ backgroundColor: hue.page }}>
      <ScreenHeader title={title} />
      <View className="flex-1 justify-center">{children}</View>
    </View>
  );
}

export function Segmented<T extends string>({ options, value, onChange }: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const hue = useHue();
  return (
    <View accessibilityRole="tablist" className="flex-row rounded-full p-1" style={{ backgroundColor: hue.soft }}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            className="min-h-11 flex-1 items-center justify-center rounded-full px-2"
            style={{ backgroundColor: selected ? hue.card : "transparent" }}
          >
            <Text className={cn("text-sm font-bold", !selected && "text-gray-700 dark:text-gray-300")} style={selected ? { color: hue.accent } : undefined}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  const hue = useHue();
  return <Text className="mb-2 text-sm font-bold" style={{ color: hue.accent }}>{children}</Text>;
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  const hue = useHue();
  return <View className={cn("rounded-3xl p-4", className)} style={{ backgroundColor: hue.card }}>{children}</View>;
}

export function PrimaryButton({ label, icon, onPress, disabled, busy }: {
  label: string;
  icon?: ComponentProps<typeof Ionicons>["name"];
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
}) {
  const hue = useHue();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      disabled={disabled || busy}
      onPress={onPress}
      className={cn("min-h-[56px] flex-row items-center justify-center gap-2 rounded-full px-5 active:opacity-80", disabled && "opacity-40")}
      style={{ backgroundColor: hue.main }}
    >
      {busy ? (
        <ActivityIndicator color="#FFFFFF" />
      ) : (
        <>
          {icon && <Ionicons name={icon} size={20} color="#FFFFFF" />}
          <Text className="text-lg font-bold text-white">{label}</Text>
        </>
      )}
    </Pressable>
  );
}

/** Keeps the main action within thumb reach and clear of the home indicator. */
export function BottomBar({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const hue = useHue();
  return (
    <View className="px-5 pt-3" style={{ backgroundColor: hue.page, paddingBottom: Math.max(insets.bottom, 16) }}>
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
    <ScreenState title="Closed group">
      <Message
        title="This group is closed"
        body="Reopen it from the group screen to make changes."
        action={<PrimaryButton label="Go back" onPress={() => router.back()} />}
      />
    </ScreenState>
  );
}

export function Loading() {
  const hue = useHue();
  return (
    <View className="flex-1 items-center justify-center" style={{ backgroundColor: hue.page }}>
      <ActivityIndicator accessibilityLabel="Loading" size="large" color={hue.accent} />
    </View>
  );
}
