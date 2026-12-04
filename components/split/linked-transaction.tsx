/** What the transaction screens show and ask when a record came from a group. */
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { formatBase } from "@/components/split/budget-link";
import { OrbIcon } from "@/components/split/orb-icon";
import { useSplitTheme } from "@/components/split/parts";
import { useUnlinkTransaction } from "@/hooks/queries/use-split-groups";
import { findTransactionLink, type TransactionLink } from "@/repositories/split-link.repository";
import { confirm } from "@/store/confirm-store";
import { toast } from "@/store/toast-store";
import { logError } from "@/utils/logger";

const balanceLine = (link: TransactionLink) =>
  link.adjustment === 0
    ? ""
    : ` The balance-only change of ${link.adjustment > 0 ? "+" : "-"}${formatBase(Math.abs(link.adjustment), link.baseCurrency)} on the account is removed too.`;

/** The delete question for any transaction, naming the group when it came from one. */
export async function confirmDeleteTransaction(id: number, onConfirm: () => void) {
  let link: TransactionLink | null = null;
  try {
    link = await findTransactionLink(id);
  } catch (error) {
    logError("Could not check for a group link:", error);
  }
  confirm({
    title: "Delete Transaction",
    message: link
      ? `This came from the group ${link.groupName}. The group stays as it is. It is only added again if you start the group's sync again.${balanceLine(link)}`
      : "Are you sure you want to delete this transaction?",
    confirmLabel: "Delete",
    destructive: true,
    onConfirm,
  });
}

export function LinkedBanner({ link, transactionId }: { link: TransactionLink; transactionId: number }) {
  const theme = useSplitTheme();
  const unlink = useUnlinkTransaction();
  const askToUnlink = () =>
    confirm({
      title: "Unlink from the group?",
      message: `This stays as an ordinary transaction and later group changes ignore it. Starting the group's sync again links it back.${balanceLine(link)}`,
      confirmLabel: "Unlink",
      destructive: true,
      onConfirm: () => unlink.mutate(transactionId, { onSuccess: () => toast.success("Unlinked") }),
    });
  const action = (label: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" onPress={onPress} className="min-h-11 justify-center pr-5">
      <Text className="text-sm font-semibold text-blue-700 dark:text-blue-400">{label}</Text>
    </Pressable>
  );
  return (
    <View className="mx-4 mt-4 rounded-2xl bg-white p-4 pb-1 dark:bg-gray-900">
      <View className="flex-row items-center gap-2">
        <OrbIcon size={18} color={theme.accent} />
        <Text className="flex-1 text-base font-semibold text-gray-900 dark:text-gray-100">From {link.groupName}</Text>
      </View>
      <Text className="mt-1 text-sm leading-5 text-gray-600 dark:text-gray-400">
        {link.closed
          ? "This group is closed. Reopen it to change what follows the group."
          : link.paused
          ? "Sync is stopped, so group changes do not reach this. Starting it again replaces the amount and date with the group's."
          : link.sameCurrency
          ? "Amount and date follow the group. The account, category, tags and note are yours."
          : "The date follows the group. If your bank charged a different amount, correct it here."}
      </Text>
      <View className="flex-row">
        {link.closed
          ? action("Open group", () => router.push({ pathname: "/groups/[id]", params: { id: String(link.groupId) } }))
          : action("Edit in group", () =>
              router.push({ pathname: "/groups/expense", params: { groupId: String(link.groupId), id: String(link.expenseId) } }),
            )}
        {action("Unlink", askToUnlink)}
      </View>
    </View>
  );
}
