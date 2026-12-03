import { syncWidgetData } from '@/services/widget-sync';
import { isRestoreInProgress } from '@/store/restore-store';
import { useSettingsStore } from '@/store/settings-store';
import { logError } from '@/utils/logger';
import { ExtensionStorage } from '@bacons/apple-targets';
import { useEffect, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';

/**
 * Hook to sync widget data automatically
 * - Syncs on mount (after initial delay to ensure DB is ready)
 * - Syncs when currency changes
 * - Syncs when app comes to foreground
 */
export function useWidgetSync() {
  const currency = useSettingsStore((state) => state.settings.currency);
  const hasSyncedOnMount = useRef(false);

  useEffect(() => {
    // Sync on mount with a small delay to ensure database is initialized
    if (!hasSyncedOnMount.current) {
      hasSyncedOnMount.current = true;
      // Small delay to ensure database and settings are loaded
      const timeoutId = setTimeout(() => {
        syncWidgetData().catch((error) => {
          logError('Failed to sync widget data on mount:', error);
        });
      }, 1000);

      return () => clearTimeout(timeoutId);
    }
  }, []);

  useEffect(() => {
    // Sync when currency changes (a restore syncs the widget itself when it ends)
    if (hasSyncedOnMount.current && !isRestoreInProgress()) {
      syncWidgetData().catch((error) => {
        logError('Failed to sync widget data on currency change:', error);
      });
    }
  }, [currency]);

  useEffect(() => {
    // Sync when app comes to foreground and reload widget when going to background
    const subscription = AppState.addEventListener('change', (nextAppState: AppStateStatus) => {
      if (nextAppState === 'active' && hasSyncedOnMount.current && !isRestoreInProgress()) {
        // Sync data when app becomes active
        syncWidgetData().catch((error) => {
          logError('Failed to sync widget data on app foreground:', error);
        });
      } else if (nextAppState === 'background') {
        // Reload widget when app goes to background (ensures widget shows latest data)
        ExtensionStorage.reloadWidget();
      }
    });

    return () => {
      subscription.remove();
    };
  }, []);
}
