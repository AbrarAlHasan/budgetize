import type { LoadedBackup } from "@/services/backup/core/types";
import { restoreBackup } from "@/services/backup/restore";
import { logError } from "@/utils/logger";
import { toast } from "@/store/toast-store";

/** Shown before every restore: there is no merge and no way back. */
export const RESTORE_WARNING =
  "This replaces all data on this phone with the backup. Nothing is merged: anything added after that backup was made will be permanently deleted. This cannot be undone.";

function showFailure(error: unknown): void {
  logError("Restore failed:", error);
  const message = error instanceof Error ? error.message : null;
  toast.error(
    "Restore Failed",
    `${message ?? "Could not restore the backup."}\n\nYour current data has not been replaced.`,
  );
}

/**
 * Loads a backup and restores it, telling the user about any problem.
 * Resolves true only when the data was replaced.
 */
export async function restoreWithPrompts(load: () => Promise<LoadedBackup>): Promise<boolean> {
  try {
    const backup = await load();
    await restoreBackup(backup);
    return true;
  } catch (error) {
    showFailure(error);
    return false;
  }
}
