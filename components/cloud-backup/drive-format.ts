import { differenceInCalendarDays, format, isToday, isYesterday } from "date-fns";

import { backupDate } from "@/services/backup/core/migration";
import type { DriveFile } from "@/services/drive/backups";

function formatDay(date: Date): string {
  if (isToday(date)) {
    return "Today";
  }
  if (isYesterday(date)) {
    return "Yesterday";
  }
  return format(date, "d MMM yyyy");
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function formatBackupMoment(createdTime: string): string {
  const date = new Date(createdTime);
  return `${formatDay(date)}, ${formatTime(date)}`;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatBackupDetail(file: DriveFile): string {
  const size = formatSize(Number(file.size ?? 0));
  const transactions = Number(file.appProperties?.transactions);
  if (!Number.isFinite(transactions)) {
    return size;
  }
  return `${transactions.toLocaleString()} ${transactions === 1 ? "transaction" : "transactions"}, ${size}`;
}

/** Shown on backups copied across from the old server. */
export const MIGRATED_NOTE = "Moved from old server backup";

export interface BackupStatus {
  tone: "safe" | "attention";
  title: string;
  detail: string;
}

/** Days without a backup before the status stops reading as safe. */
const STALE_AFTER_DAYS = 7;

/**
 * What to say about the newest backup. `latest` is null when Drive was read and
 * holds nothing, and undefined while the list is unknown (loading or offline).
 */
export function describeBackupStatus(
  latest: DriveFile | null | undefined,
  lastBackupDate: string | null,
  isLoading: boolean,
): BackupStatus {
  let date: Date | null = null;
  let detail = "";
  if (latest) {
    date = new Date(backupDate(latest));
    detail = `${formatTime(date)}. ${formatBackupDetail(latest)}`;
  } else if (latest === undefined && lastBackupDate) {
    const [year, month, day] = lastBackupDate.split("-").map(Number);
    date = new Date(year, month - 1, day);
    detail = "Last backup made from this phone.";
  }

  if (!date) {
    if (latest === undefined) {
      return isLoading
        ? { tone: "safe", title: "Checking your Drive…", detail: "Looking for backups." }
        : { tone: "attention", title: "Status unavailable", detail: "Could not read your Drive." };
    }
    return {
      tone: "attention",
      title: "No backup yet",
      detail: "Back up now to save a copy in your Drive.",
    };
  }

  const age = differenceInCalendarDays(new Date(), date);
  if (age >= STALE_AFTER_DAYS) {
    return { tone: "attention", title: `Last backup ${age} days ago`, detail };
  }
  const day = formatDay(date);
  return {
    tone: "safe",
    title: isToday(date) || isYesterday(date) ? `Backed up ${day.toLowerCase()}` : `Backed up ${day}`,
    detail,
  };
}
