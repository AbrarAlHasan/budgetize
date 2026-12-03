import { create } from "zustand";

interface RestoreStore {
  /** True while data is being replaced. The app is blocked and background work pauses. */
  isRestoring: boolean;
  setRestoring: (isRestoring: boolean) => void;
}

export const useRestoreStore = create<RestoreStore>((set) => ({
  isRestoring: false,
  setRestoring: (isRestoring) => set({ isRestoring }),
}));

export function isRestoreInProgress(): boolean {
  return useRestoreStore.getState().isRestoring;
}
