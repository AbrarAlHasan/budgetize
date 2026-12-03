import { mmkv } from '@/storage/mmkv';

/** Left over from Supabase automatic backup. Only read, to guide those users. */
const LEGACY_AUTO_BACKUP_ENABLED_KEY = 'auto_cloud_backup_enabled';

const ACCOUNT_KEY = 'drive_account_email';
const AUTO_BACKUP_ENABLED_KEY = 'drive_auto_backup_enabled';
const LAST_BACKUP_DATE_KEY = 'drive_last_backup_date';

export const cloudBackupScheduleStorage = {
  getAccountEmail(): string | null {
    return mmkv.getString(ACCOUNT_KEY) ?? null;
  },

  setAccountEmail(email: string | null): void {
    if (email) {
      mmkv.set(ACCOUNT_KEY, email);
    } else {
      mmkv.remove(ACCOUNT_KEY);
    }
  },

  isAutoBackupEnabled(): boolean {
    // Opt-in: off until enabled in Settings, or carried over when Drive is connected
    return mmkv.getString(AUTO_BACKUP_ENABLED_KEY) === 'true';
  },

  hasAutoBackupChoice(): boolean {
    return mmkv.getString(AUTO_BACKUP_ENABLED_KEY) !== undefined;
  },

  setAutoBackupEnabled(enabled: boolean): void {
    mmkv.set(AUTO_BACKUP_ENABLED_KEY, enabled ? 'true' : 'false');
  },

  wasLegacyAutoBackupEnabled(): boolean {
    return mmkv.getString(LEGACY_AUTO_BACKUP_ENABLED_KEY) === 'true';
  },

  getLastBackupDate(): string | null {
    return mmkv.getString(LAST_BACKUP_DATE_KEY) ?? null;
  },

  setLastBackupDate(date: string): void {
    mmkv.set(LAST_BACKUP_DATE_KEY, date);
  },

  clearLastBackupDate(): void {
    mmkv.remove(LAST_BACKUP_DATE_KEY);
  },
};
