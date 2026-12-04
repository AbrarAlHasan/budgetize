import { Ionicons } from "@expo/vector-icons";
import type { BottomSheetModalMethods } from "@gorhom/bottom-sheet/lib/typescript/types";
import { useRef } from "react";
import { Keyboard, Pressable, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import BottomSheet from "@/components/bottom-sheet";
import { useHue } from "@/components/split/color";
import { Avatar, memberName, useSplitTheme } from "@/components/split/parts";
import type { SplitMember } from "@/db/schema/types";
import { cn } from "@/utils/cn";

const ROW = 60;

/**
 * One person out of the group: a single line showing who is chosen, which opens
 * the whole list in a sheet. A group of twenty takes no more room than two.
 */
export function PersonField({ label, members, value, onChange }: {
  label: string;
  members: SplitMember[];
  value: number | null;
  onChange: (id: number) => void;
}) {
  const sheet = useRef<BottomSheetModalMethods>(null);
  const hue = useHue();
  const theme = useSplitTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const chosen = members.find((m) => m.id === value);
  // Tall enough for the list, and never over the whole screen
  const wanted = 110 + insets.bottom + members.length * (ROW + 1);
  const snap = `${Math.round(Math.min(0.85, Math.max(0.35, wanted / height)) * 100)}%`;

  const open = () => {
    Keyboard.dismiss();
    sheet.current?.present();
  };

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${chosen ? memberName(chosen) : "nobody chosen"}`}
        accessibilityHint="Opens the list of people"
        onPress={open}
        className="min-h-[68px] flex-row items-center gap-3 py-2 active:opacity-60"
      >
        {chosen ? (
          <Avatar member={chosen} members={members} />
        ) : (
          <View className="h-10 w-10 items-center justify-center rounded-full" style={{ backgroundColor: hue.soft }}>
            <Ionicons name="person-add-outline" size={18} color={theme.accent} />
          </View>
        )}
        <View className="flex-1">
          <Text className="text-sm text-gray-600 dark:text-gray-400">{label}</Text>
          <Text className={cn("text-lg font-bold", chosen ? "text-gray-900 dark:text-gray-100" : "text-gray-500 dark:text-gray-400")} numberOfLines={1}>
            {chosen ? memberName(chosen) : "Choose a person"}
          </Text>
        </View>
        <View className="h-9 w-9 items-center justify-center rounded-full" style={{ backgroundColor: hue.soft }}>
          <Ionicons name="chevron-down" size={18} color={theme.accent} />
        </View>
      </Pressable>

      {/* The sheet is drawn outside the group's colour provider, so colours are handed in */}
      <BottomSheet bottomSheetModalRef={sheet} index={0} snapPoints={[snap]} enableDynamicSizing={false}>
        <View style={{ paddingBottom: insets.bottom + 24 }}>
          <Text accessibilityRole="header" className="mb-2 text-xl font-bold text-gray-900 dark:text-gray-100">{label}</Text>
          <View accessibilityRole="radiogroup">
            {members.map((member) => {
              const selected = member.id === value;
              return (
                <Pressable
                  key={member.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  accessibilityLabel={memberName(member)}
                  onPress={() => {
                    onChange(member.id);
                    sheet.current?.dismiss();
                  }}
                  className="flex-row items-center gap-3 rounded-2xl px-3 active:opacity-60"
                  style={{ minHeight: ROW, marginBottom: 1, backgroundColor: selected ? hue.soft : "transparent" }}
                >
                  <Avatar member={member} members={members} />
                  <Text className="flex-1 text-base font-semibold text-gray-900 dark:text-gray-100" numberOfLines={1}>{memberName(member)}</Text>
                  {selected && <Ionicons name="checkmark-circle" size={24} color={theme.accent} />}
                </Pressable>
              );
            })}
          </View>
        </View>
      </BottomSheet>
    </>
  );
}
