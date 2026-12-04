import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";

import { useHue } from "@/components/split/color";
import { BottomBar, Hero, ScreenHeader } from "@/components/split/parts";

/** Scrolling form under a tinted top, with its main action pinned above the keyboard. */
export function FormScreen({ title, hero, children, action }: {
  title: string;
  /** What the form is mainly about, drawn on the group's light tint. */
  hero: ReactNode;
  children: ReactNode;
  action: ReactNode;
}) {
  const hue = useHue();
  return (
    <KeyboardAvoidingView className="flex-1" style={{ backgroundColor: hue.page }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScreenHeader title={title} />
      <ScrollView className="flex-1" bounces={false} overScrollMode="never" keyboardShouldPersistTaps="handled">
        <Hero>{hero}</Hero>
        <View className="p-5">{children}</View>
      </ScrollView>
      <BottomBar>{action}</BottomBar>
    </KeyboardAvoidingView>
  );
}
