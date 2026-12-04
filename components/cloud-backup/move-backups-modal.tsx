import { Modal } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { MoveBackupsScreen } from "@/components/cloud-backup/move-backups-screen";
import { ModalToastHost } from "@/components/ui/toast";
import { useServerMigrationStore } from "@/store/server-migration-store";

/** The move screen, opened from a link inside the app. */
export function MoveBackupsModal() {
  const isOpen = useServerMigrationStore((state) => state.isOpen);
  const close = useServerMigrationStore((state) => state.close);

  return (
    <Modal visible={isOpen} animationType="slide" onRequestClose={close}>
      <SafeAreaProvider>
        <MoveBackupsScreen onClose={close} />
        <ModalToastHost />
      </SafeAreaProvider>
    </Modal>
  );
}
