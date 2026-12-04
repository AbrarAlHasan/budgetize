import type { BrokenBackup } from "@/storage/server-migration";
import { logError } from "@/utils/logger";
import { openSupportEmail } from "@/utils/support";
import { toast } from "@/store/toast-store";

/** Starts an email asking the developer to recover old backups that could not be moved. */
export async function emailAboutBrokenBackups(broken: BrokenBackup[]): Promise<void> {
  const files = broken.map((backup) => `${backup.path} (${backup.createdAt})`).join("\n");
  try {
    await openSupportEmail(
      undefined,
      `Please help me retrieve these old backups. They could not be moved to Google Drive:\n${files}`,
    );
  } catch (error) {
    logError("Failed to open support email:", error);
    toast.error("No Email App", "Please write to budgetize.app@gmail.com.");
  }
}
