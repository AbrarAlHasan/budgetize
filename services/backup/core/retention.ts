export interface StoredBackup {
  id: string;
  createdAt: string;
  transactions: number | null;
  /** Moved from the old server. */
  migrated?: boolean;
}

export const BACKUPS_TO_KEEP = 5;

/**
 * Picks what can be removed after `uploadedId` has been verified. Keeps the
 * newest few, plus the one holding the most transactions, so a nearly empty new
 * install cannot gradually push out the only full backup. Backups moved from the
 * old server are neither counted nor removed.
 */
export function selectBackupsToDelete(
  backups: StoredBackup[],
  uploadedId: string,
): string[] {
  const own = backups.filter((backup) => !backup.migrated);
  const older = own
    .filter((backup) => backup.id !== uploadedId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  let fullest: StoredBackup | undefined;
  for (const backup of [...own].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    if (!fullest || (backup.transactions ?? 0) > (fullest.transactions ?? 0)) {
      fullest = backup;
    }
  }
  return older
    .slice(BACKUPS_TO_KEEP - 1)
    .filter((backup) => backup.id !== fullest?.id)
    .map((backup) => backup.id);
}
