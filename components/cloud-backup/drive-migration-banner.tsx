import { Ionicons } from "@expo/vector-icons";
import { Text, TouchableOpacity, View } from "react-native";

import { cloudBackupScheduleStorage } from "@/storage/cloud-backup-schedule";
import { useDriveStore } from "@/store/drive-store";

/**
 * For people who relied on the old automatic backup: it has stopped, and stays
 * visible until their first Google Drive backup succeeds.
 */
export function DriveMigrationBanner({ onPress }: { onPress: () => void }) {
  const lastBackupDate = useDriveStore((state) => state.lastBackupDate);

  if (lastBackupDate || !cloudBackupScheduleStorage.wasLegacyAutoBackupEnabled()) {
    return null;
  }

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      className="mb-4 flex-row items-center gap-3 rounded-xl bg-amber-50 p-4 dark:bg-amber-900/30"
    >
      <Ionicons name="warning" size={22} color="#F59E0B" />
      <View className="flex-1">
        <Text className="text-sm font-semibold text-amber-900 dark:text-amber-100">
          Automatic server backup has stopped
        </Text>
        <Text className="text-sm text-amber-800 dark:text-amber-200">
          Connect your own Google Drive and back up to protect your data.
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color="#F59E0B" />
    </TouchableOpacity>
  );
}
