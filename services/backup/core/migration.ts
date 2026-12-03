/**
 * Copies the newest backups from the old server into the user's Google Drive. Files are
 * copied unchanged: nothing on the phone is restored or modified, and nothing is
 * ever deleted from the server.
 */
import { BackupError, type BackupErrorCode } from "./errors.ts";

/** Marks a Drive file that came from the old server. */
const MIGRATED_SOURCE = "supabase";

export interface OldBackup {
  id: string;
  name: string;
  createdAt: string;
  /** 0 when the server does not say. */
  size: number;
  path: string;
}

export interface CopiedFile {
  id: string;
  size?: string;
  md5Checksum?: string;
  appProperties?: Record<string, string>;
}

export interface MigrationPorts {
  /** Must throw, not return an empty list, when the server could not be asked. */
  listOldBackups(): Promise<OldBackup[]>;
  listDriveFiles(): Promise<CopiedFile[]>;
  download(backup: OldBackup): Promise<{ bytes: Uint8Array; md5: string }>;
  /** Reads the file the way a restore would. Throws BackupError if it cannot. */
  inspect(bytes: Uint8Array): Promise<{ transactions: number }>;
  upload(
    name: string,
    bytes: Uint8Array,
    appProperties: Record<string, string>,
  ): Promise<CopiedFile>;
  removeFromDrive(id: string): Promise<void>;
}

export interface MigrationResult {
  /** Backups chosen to be moved: the newest ones on the old server. */
  found: number;
  /** Of those, how many are now in Drive. */
  moved: number;
  /** Files that are damaged, so they were left on the server. */
  broken: OldBackup[];
}

/** A copy that did not arrive intact. Trying again later may well work. */
export class TransferError extends Error {
  constructor() {
    super("A backup did not arrive intact. Check your internet connection and try again.");
    this.name = "TransferError";
  }
}

/** Only this many of the newest backups are moved. Older ones stay on the server. */
export const BACKUPS_TO_MOVE = 3;

function newest(backups: OldBackup[]): OldBackup[] {
  const time = (backup: OldBackup) => Date.parse(backup.createdAt) || 0;
  return [...backups].sort((a, b) => time(b) - time(a)).slice(0, BACKUPS_TO_MOVE);
}

/** Errors that mean the file itself is unusable. */
const BROKEN_CODES: BackupErrorCode[] = ["corrupt", "not_a_backup", "unreadable_data"];

export function isMigratedBackup(file: { appProperties?: Record<string, string> }): boolean {
  return file.appProperties?.source === MIGRATED_SOURCE;
}

/** When the data was backed up, which for a moved backup is not when it reached Drive. */
export function backupDate(file: {
  createdTime: string;
  appProperties?: Record<string, string>;
}): string {
  return file.appProperties?.originalDate ?? file.createdTime;
}

function isSameSize(copy: CopiedFile, size: number): boolean {
  return size <= 0 || Number(copy.size) === size;
}

/**
 * Safe to run again after any interruption: backups already in Drive are
 * skipped. Throws if the work could not be finished.
 */
export async function migrateOldBackups(
  ports: MigrationPorts,
  onProgress?: (current: number, total: number) => void,
): Promise<MigrationResult> {
  const backups = newest(await ports.listOldBackups());
  const broken: OldBackup[] = [];
  let moved = 0;
  if (backups.length === 0) {
    return { found: 0, moved, broken };
  }
  const existing = (await ports.listDriveFiles()).filter(isMigratedBackup);

  for (const [index, backup] of backups.entries()) {
    onProgress?.(index + 1, backups.length);
    if (
      existing.some(
        (copy) => copy.appProperties?.legacyId === backup.id && isSameSize(copy, backup.size),
      )
    ) {
      moved += 1;
      continue;
    }

    const { bytes, md5 } = await ports.download(backup);
    if (backup.size > 0 && bytes.length !== backup.size) {
      throw new TransferError();
    }

    const appProperties: Record<string, string> = {
      source: MIGRATED_SOURCE,
      legacyId: backup.id,
    };
    const originalDate = new Date(backup.createdAt);
    if (!Number.isNaN(originalDate.getTime())) {
      appProperties.originalDate = originalDate.toISOString();
    }

    try {
      appProperties.transactions = String((await ports.inspect(bytes)).transactions);
    } catch (error) {
      // Anything that is not about the file, such as a full phone, is retried later.
      if (!(error instanceof BackupError)) {
        throw error;
      }
      if (BROKEN_CODES.includes(error.code)) {
        broken.push(backup);
        continue;
      }
      // Intact but not readable by this version: still worth keeping a copy.
    }

    const uploaded = await ports.upload(backup.name, bytes, appProperties);
    if (Number(uploaded.size) !== bytes.length || uploaded.md5Checksum !== md5) {
      await ports.removeFromDrive(uploaded.id);
      throw new TransferError();
    }
    moved += 1;
  }

  return { found: backups.length, moved, broken };
}
