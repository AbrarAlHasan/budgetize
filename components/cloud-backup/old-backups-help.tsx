import { Ionicons } from "@expo/vector-icons";
import { Text, TouchableOpacity, View } from "react-native";

import { useServerMigrationStore } from "@/store/server-migration-store";
import { emailAboutBrokenBackups } from "@/utils/broken-backup-email";

/** Under the Drive backups: how to get backups from the old server across. */
export function OldBackupsHelp() {
  const isPending = useServerMigrationStore((state) => state.isPending);
  const broken = useServerMigrationStore((state) => state.broken);
  const open = useServerMigrationStore((state) => state.open);

  return (
    <View className="border-t border-gray-100 dark:border-gray-800 px-5 py-2">
      {broken.length ? (
        <View className="mt-2 rounded-xl bg-amber-50 p-3 dark:bg-amber-950">
          <Text className="text-[13px] leading-[18px] text-amber-800 dark:text-amber-200">
            {broken.length === 1 ? "1 old backup" : `${broken.length} old backups`} could not be
            moved because the file is broken.
          </Text>
          <TouchableOpacity
            onPress={() => emailAboutBrokenBackups(broken)}
            accessibilityRole="button"
            className="min-h-11 justify-center self-start"
          >
            <Text className="text-sm font-semibold text-amber-900 underline dark:text-amber-100">
              Email the developer
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <TouchableOpacity
        onPress={open}
        accessibilityRole="button"
        className="min-h-11 flex-row items-center gap-3 py-2"
      >
        <Ionicons name={isPending ? "cloud-upload-outline" : "help-circle-outline"} size={20} color="#3B82F6" />
        <View className="flex-1">
          <Text className="text-sm font-semibold text-gray-900 dark:text-gray-100">
            {isPending ? "Move your old backups" : "Can't find your backups?"}
          </Text>
          <Text className="text-[13px] text-gray-500 dark:text-gray-400">
            {isPending
              ? "Some are still on the old server."
              : "Get backups made in earlier versions."}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color="#9CA3AF" />
      </TouchableOpacity>
    </View>
  );
}
