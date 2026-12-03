import {
  releaseAutoCloudBackupLock,
  tryAcquireAutoCloudBackupLock,
} from '@/services/auto-cloud-backup-lock';
import { isDatabaseEmpty } from '@/services/backup/export';
import { uploadBackupToDrive } from '@/services/drive/backups';
import { cloudBackupScheduleStorage } from '@/storage/cloud-backup-schedule';
import { reportAutoBackupError, reportAutoBackupFailure } from '@/utils/auto-backup-sentry';
import {
  formatLocalDateKey,
  shouldRunAutomaticCloudBackup,
} from '@/utils/cloud-backup-schedule';
import { log } from '@/utils/logger';
import { AppState } from 'react-native';

export interface AutoCloudBackupResult {
  ran: boolean;
  success: boolean;
  skippedReason?: string;
}

function isCatchUpBackup(lastBackupDate: string | null, now: Date = new Date()): boolean {
  const today = formatLocalDateKey(now);
  return lastBackupDate !== null && lastBackupDate < today;
}

/**
 * Backs up to Google Drive when automatic backup is on and the schedule says it is
 * due. Heavy local backup work runs only while the app is in the foreground.
 */
export async function executeAutoCloudBackupIfDue(): Promise<AutoCloudBackupResult> {
  if (!tryAcquireAutoCloudBackupLock()) {
    return { ran: false, success: false, skippedReason: 'already_running' };
  }

  try {
    const appState = AppState.currentState;
    if (appState !== 'active') {
      log('Auto cloud backup skipped: app is not in foreground', appState);
      return { ran: false, success: false, skippedReason: 'app_background' };
    }

    if (!cloudBackupScheduleStorage.getAccountEmail()) {
      return { ran: false, success: false, skippedReason: 'not_connected' };
    }

    if (!cloudBackupScheduleStorage.isAutoBackupEnabled()) {
      return { ran: false, success: false, skippedReason: 'auto_backup_disabled' };
    }

    const lastBackupDate = cloudBackupScheduleStorage.getLastBackupDate();
    if (!shouldRunAutomaticCloudBackup(lastBackupDate)) {
      return { ran: false, success: false, skippedReason: 'not_due' };
    }

    // A fresh install must never push good backups out of Drive.
    if (await isDatabaseEmpty()) {
      return { ran: false, success: false, skippedReason: 'empty_database' };
    }

    try {
      await uploadBackupToDrive();
    } catch (error) {
      reportAutoBackupFailure('Drive backup upload failed', {
        phase: 'upload',
        skippedReason: 'upload_failed',
        lastBackupDate,
        appState,
        isCatchUp: isCatchUpBackup(lastBackupDate),
      }, error);
      return { ran: true, success: false, skippedReason: 'upload_failed' };
    }

    cloudBackupScheduleStorage.setLastBackupDate(formatLocalDateKey());
    log('Auto cloud backup: completed successfully');
    return { ran: true, success: true };
  } catch (error) {
    reportAutoBackupError(error, {
      phase: 'execute',
      skippedReason: 'unexpected_error',
      lastBackupDate: cloudBackupScheduleStorage.getLastBackupDate(),
      appState: AppState.currentState,
    });
    return { ran: true, success: false, skippedReason: 'unexpected_error' };
  } finally {
    releaseAutoCloudBackupLock();
  }
}
