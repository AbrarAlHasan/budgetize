import { type Ref, useRef } from "react";
import { Pressable, Text, TextInput, type TextInputProps, View } from "react-native";

import { useSplitTheme } from "@/components/split/parts";
import { cn } from "@/utils/cn";
import { getCurrencySymbol } from "@/utils/currencies";
import { currencyDecimals } from "@/utils/split";

export function Field({ className, ...props }: TextInputProps & { ref?: Ref<TextInput> }) {
  const theme = useSplitTheme();
  return (
    <TextInput
      placeholderTextColor={theme.muted}
      className={cn("min-h-12 rounded-xl border border-gray-200 bg-white px-4 text-[16px] text-gray-900 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-100", className)}
      style={{ paddingVertical: 12 }}
      {...props}
    />
  );
}

/**
 * The large centred amount of the Add Transaction screen. The input is invisible
 * and a label draws the figure, because a TextInput this large clips its text.
 */
export function AmountField({ currency, value, onChangeText, autoFocus }: {
  currency: string;
  value: string;
  onChangeText: (text: string) => void;
  autoFocus?: boolean;
}) {
  const input = useRef<TextInput>(null);
  const placeholder = (0).toFixed(currencyDecimals(currency));
  const figure = { fontSize: 48, fontWeight: "700", textAlign: "center" } as const;
  return (
    <Pressable accessible={false} onPress={() => input.current?.focus()} className="mb-2 min-h-[120px] items-center justify-center py-6">
      <View className="w-full flex-row items-center justify-center">
        <Text className="mr-2 text-4xl font-medium text-gray-400 dark:text-gray-500" style={{ flexShrink: 0 }}>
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
          <Text importantForAccessibility="no" accessibilityElementsHidden className="text-gray-400 dark:text-gray-500" style={figure}>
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
