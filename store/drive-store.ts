import { create } from "zustand";

import {
  registerCloudBackupBackgroundTask,
  unregisterCloudBackupBackgroundTask,
} from "@/services/cloud-backup-background-registration";
import { connectDrive, disconnectDrive } from "@/services/drive/auth";
import { backUpToDriveNow } from "@/services/drive/manual-backup";
import { cloudBackupScheduleStorage } from "@/storage/cloud-backup-schedule";
import { reportAutoBackupError } from "@/utils/auto-backup-sentry";

interface DriveStore {
  email: string | null;
  autoEnabled: boolean;
  lastBackupDate: string | null;
  refresh: () => void;
  /** Resolves false if the user cancelled. */
  connect: () => Promise<boolean>;
  disconnect: () => Promise<void>;
  /** Resolves with a warning when background backups are limited. */
  setAutoEnabled: (enabled: boolean) => Promise<string | null>;
  backUpNow: () => Promise<void>;
}

function readStored() {
  return {
    email: cloudBackupScheduleStorage.getAccountEmail(),
    autoEnabled: cloudBackupScheduleStorage.isAutoBackupEnabled(),
    lastBackupDate: cloudBackupScheduleStorage.getLastBackupDate(),
  };
}

async function syncBackgroundTask(enabled: boolean): Promise<string | null> {
  try {
    if (!enabled) {
      await unregisterCloudBackupBackgroundTask();
      return null;
    }
    const result = await registerCloudBackupBackgroundTask();
    return result.registered ? null : (result.message ?? null);
  } catch (error) {
    reportAutoBackupError(error, { phase: "sync_background_registration" });
    return null;
  }
}

export const useDriveStore = create<DriveStore>((set, get) => ({
  ...readStored(),

  refresh: () => set(readStored()),

  connect: async () => {
    const account = await connectDrive();
    if (!account) {
      return false;
    }
    cloudBackupScheduleStorage.setAccountEmail(account.email);
    // People who used automatic backup before get it switched on again.
    if (
      !cloudBackupScheduleStorage.hasAutoBackupChoice() &&
      cloudBackupScheduleStorage.wasLegacyAutoBackupEnabled()
    ) {
      cloudBackupScheduleStorage.setAutoBackupEnabled(true);
    }
    set(readStored());
    await syncBackgroundTask(get().autoEnabled);
    return true;
  },

  disconnect: async () => {
    await disconnectDrive();
    cloudBackupScheduleStorage.setAccountEmail(null);
    cloudBackupScheduleStorage.clearLastBackupDate();
    set(readStored());
    await syncBackgroundTask(false);
  },

  setAutoEnabled: async (enabled) => {
    cloudBackupScheduleStorage.setAutoBackupEnabled(enabled);
    set(readStored());
    return syncBackgroundTask(enabled);
  },

  backUpNow: async () => {
    await backUpToDriveNow();
    set(readStored());
  },
}));
