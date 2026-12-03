import { mmkv } from "./mmkv";

const PENDING_KEY = "server_migration_pending";
const BROKEN_KEY = "server_migration_broken";

/** Where supabase-js keeps a signed-in session. */
const SERVER_SESSION_KEY = /^sb-.+-auth-token$/;

/** An old backup that is damaged and stayed on the server. */
export interface BrokenBackup {
  path: string;
  createdAt: string;
}

export const serverMigrationStorage = {
  /**
   * Notes that backups still need moving if a server login is saved on this
   * phone. Remembered separately, so an expired login does not end the reminders.
   */
  detect(): void {
    if (mmkv.getAllKeys().some((key) => SERVER_SESSION_KEY.test(key))) {
      mmkv.set(PENDING_KEY, true);
    }
  },
  isPending(): boolean {
    return mmkv.getBoolean(PENDING_KEY) ?? false;
  },
  setPending(): void {
    mmkv.set(PENDING_KEY, true);
  },
  complete(): void {
    mmkv.remove(PENDING_KEY);
  },
  getBroken(): BrokenBackup[] {
    try {
      return JSON.parse(mmkv.getString(BROKEN_KEY) ?? "[]");
    } catch {
      return [];
    }
  },
  setBroken(broken: BrokenBackup[]): void {
    mmkv.set(BROKEN_KEY, JSON.stringify(broken));
  },
};
