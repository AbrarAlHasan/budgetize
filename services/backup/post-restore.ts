import { queryClient } from "@/hooks/use-query-client";
import type { BackupSettings } from "@/services/backup/core/types";
import { exchangeReminderService } from "@/services/exchange-reminder-service";
import { syncWidgetData } from "@/services/widget-sync";
import { mmkv } from "@/storage/mmkv";
import { useNotificationStore } from "@/store/notification-store";
import { useSettingsStore } from "@/store/settings-store";
import { useUIStore, type FilterContext } from "@/store/ui-store";
import { logError } from "@/utils/logger";

const PENDING_KEY = "pending_post_restore";
const FILTER_CONTEXTS: FilterContext[] = ["dashboard", "reports", "expenses"];

function applySettings(settings: BackupSettings): void {
  if (settings.appSettings) {
    const current = useSettingsStore.getState().settings;
    const restored = settings.appSettings as Partial<typeof current> & {
      defaultTagId?: number | null;
    };
    const { defaultTagId, ...rest } = restored;
    useSettingsStore.setState({
      settings: {
        ...current,
        ...rest,
        defaultTagIds: rest.defaultTagIds ?? (defaultTagId ? [defaultTagId] : []),
      },
      isMigrated: true,
    });
  }
}

async function applyNotificationPreferences(settings: BackupSettings): Promise<void> {
  const reminder = (settings.notificationPreferences as {
    reminder?: { enabled: boolean; frequency: 1 | 2 | 3 | 4 };
  } | null)?.reminder;
  const next = reminder ?? useNotificationStore.getState().preferences.reminder;
  useNotificationStore.setState({ isMigrated: true });
  // Saves the preference and reschedules the daily reminders to match.
  await useNotificationStore.getState().updateReminderSettings(next.enabled, next.frequency);
}

/** Saved filters and selections refer to ids from the replaced data. */
function resetSelections(): void {
  const ui = useUIStore.getState();
  FILTER_CONTEXTS.forEach(ui.clearFilters);
  ui.setSelectedAccountId(null);
  ui.setSelectedTagIds([]);
}

async function runSteps(settings: BackupSettings): Promise<void> {
  const steps: [string, () => unknown][] = [
    ["settings", () => applySettings(settings)],
    ["selections", resetSelections],
    ["queries", () => queryClient.resetQueries()],
    ["daily reminders", () => applyNotificationPreferences(settings)],
    ["exchange reminders", () => exchangeReminderService.rescheduleAll()],
    ["widget", syncWidgetData],
  ];
  for (const [name, step] of steps) {
    try {
      await step();
    } catch (error) {
      logError(`After restore, could not update ${name}:`, error);
    }
  }
  mmkv.remove(PENDING_KEY);
}

export async function finishRestore(settings: BackupSettings): Promise<void> {
  mmkv.set(PENDING_KEY, JSON.stringify(settings));
  await runSteps(settings);
}

/** Completes the follow-up work if the app was closed right after a restore. */
export async function resumePendingRestore(): Promise<void> {
  const pending = mmkv.getString(PENDING_KEY);
  if (!pending) {
    return;
  }
  try {
    await runSteps(JSON.parse(pending) as BackupSettings);
  } catch (error) {
    logError("Could not finish an earlier restore:", error);
    mmkv.remove(PENDING_KEY);
  }
}
