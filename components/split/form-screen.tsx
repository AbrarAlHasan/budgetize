import { Stack } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView } from "react-native";

import { BottomBar, useSplitTheme } from "@/components/split/parts";

/** Scrolling form with its main action pinned above the keyboard. */
export function FormScreen({ title, children, action }: { title: string; children: ReactNode; action: ReactNode }) {
  const theme = useSplitTheme();
  const headerHeight = useHeaderHeight();
  return (
    <KeyboardAvoidingView
      className="flex-1 bg-gray-50 dark:bg-black"
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={headerHeight}
    >
      <Stack.Screen options={{ ...theme.header, title, headerBackTitle: "Back" }} />
      <ScrollView className="flex-1" contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      <BottomBar>{action}</BottomBar>
    </KeyboardAvoidingView>
  );
}
