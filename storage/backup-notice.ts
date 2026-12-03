import { mmkv } from "./mmkv";

const SEEN_KEY = "backup_change_notice_seen";

/** The one-time notice about the move from server backup to Google Drive. */
export const backupNoticeStorage = {
  isSeen: (): boolean => mmkv.getBoolean(SEEN_KEY) ?? false,
  setSeen: (): void => {
    mmkv.set(SEEN_KEY, true);
  },
  reset: (): void => {
    mmkv.remove(SEEN_KEY);
  },
};
