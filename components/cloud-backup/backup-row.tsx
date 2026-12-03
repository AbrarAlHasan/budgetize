import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Text, TouchableOpacity, useWindowDimensions, View } from "react-native";

import type { BusyBackup } from "@/components/cloud-backup/use-drive-backups";

interface BackupRowProps {
  moment: string;
  detail: string;
  /** Anything else worth knowing about this backup. */
  note?: string;
  isLatest?: boolean;
  showDivider: boolean;
  /** What is happening to this backup, if anything. */
  action: BusyBackup["action"] | null;
  /** True while any backup in the list is being worked on. */
  disabled: boolean;
  onRestore: () => void;
  onDelete: () => void;
}

export function BackupRow({
  moment,
  detail,
  note,
  isLatest,
  showDivider,
  action,
  disabled,
  onRestore,
  onDelete,
}: BackupRowProps) {
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale > 1.3;

  return (
    <View
      className={`gap-3 py-3 ${stacked ? "" : "flex-row items-center"} ${
        showDivider ? "border-t border-gray-100 dark:border-gray-800" : ""
      }`}
    >
      <View className={stacked ? "" : "flex-1"}>
        <View className="flex-row flex-wrap items-center gap-2">
          <Text className="text-[15px] font-semibold text-gray-900 dark:text-gray-100">
            {moment}
          </Text>
          {isLatest ? (
            <View className="rounded-full bg-green-100 dark:bg-green-900 px-2 py-0.5">
              <Text className="text-xs font-semibold text-green-800 dark:text-green-100">
                Latest
              </Text>
            </View>
          ) : null}
        </View>
        <Text className="mt-0.5 text-[13px] text-gray-500 dark:text-gray-400">{detail}</Text>
        {note ? (
          <Text className="mt-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">
            {note}
          </Text>
        ) : null}
      </View>

      <View className="flex-row items-center gap-2">
        <TouchableOpacity
          onPress={onRestore}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`Restore backup from ${moment}`}
          accessibilityState={{ disabled, busy: action === "restore" }}
          className="min-h-11 min-w-[88px] items-center justify-center rounded-full bg-blue-50 px-4 dark:bg-blue-950"
          style={{ opacity: disabled && action !== "restore" ? 0.5 : 1 }}
        >
          {action === "restore" ? (
            <ActivityIndicator size="small" color="#3B82F6" />
          ) : (
            <Text className="text-sm font-semibold text-blue-700 dark:text-blue-300">Restore</Text>
          )}
        </TouchableOpacity>
        <TouchableOpacity
          onPress={onDelete}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`Delete backup from ${moment}`}
          accessibilityState={{ disabled, busy: action === "delete" }}
          className="h-11 w-11 items-center justify-center rounded-full"
          style={{ opacity: disabled && action !== "delete" ? 0.5 : 1 }}
        >
          {action === "delete" ? (
            <ActivityIndicator size="small" color="#EF4444" />
          ) : (
            <Ionicons name="trash-outline" size={20} color="#EF4444" />
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}
