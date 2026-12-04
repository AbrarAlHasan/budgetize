import { type Ref, useRef } from "react";
import { Pressable, Text, TextInput, type TextInputProps, type TextStyle, View } from "react-native";

import { useHue } from "@/components/split/color";
import { useSplitTheme } from "@/components/split/parts";
import { cn } from "@/utils/cn";
import { getCurrencySymbol } from "@/utils/currencies";
import { currencyDecimals } from "@/utils/split";

export function Field({ className, ...props }: TextInputProps & { ref?: Ref<TextInput> }) {
  const theme = useSplitTheme();
  const hue = useHue();
  return (
    <TextInput
      placeholderTextColor={theme.muted}
      className={cn("min-h-12 rounded-2xl border px-4 text-[16px] text-gray-900 dark:text-gray-100", className)}
      style={{ paddingVertical: 12, backgroundColor: hue.card, borderColor: hue.line }}
      {...props}
    />
  );
}

/**
 * The large centred amount of the Add Transaction screen, drawn on the
 * group's light tint. The input is invisible and a label draws the figure, because a
 * TextInput this large clips its text.
 */
export function AmountField({ currency, value, onChangeText, autoFocus }: {
  currency: string;
  value: string;
  onChangeText: (text: string) => void;
  autoFocus?: boolean;
}) {
  const input = useRef<TextInput>(null);
  const theme = useSplitTheme();
  const faint = theme.dark ? "#9CA3AF" : "#4B5563";
  const placeholder = (0).toFixed(currencyDecimals(currency));
  const figure = { fontSize: 56, fontWeight: "800", textAlign: "center", color: value ? (theme.dark ? "#FFFFFF" : "#111827") : faint, fontVariant: ["tabular-nums" as const] } satisfies TextStyle;
  return (
    <Pressable accessible={false} onPress={() => input.current?.focus()} className="min-h-[92px] items-center justify-center py-1">
      <View className="w-full flex-row items-center justify-center">
        <Text className="mr-2 text-4xl font-semibold" style={{ flexShrink: 0, color: theme.accent }}>
          {getCurrencySymbol(currency)}
        </Text>
        <View className="min-w-[120px] items-center justify-center">
          <TextInput
            ref={input}
            accessibilityLabel="Amount"
            autoFocus={autoFocus}
            keyboardType="decimal-pad"
            value={value}
            onChangeText={onChangeText}
            style={[figure, { position: "absolute", opacity: 0, width: "100%", height: 60 }]}
          />
          <Text importantForAccessibility="no" accessibilityElementsHidden style={figure}>
            {value || placeholder}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

export function DeleteLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="mt-4 min-h-11 items-center justify-center">
      <Text className="text-base font-semibold text-red-600 dark:text-red-400">{label}</Text>
    </Pressable>
  );
}
