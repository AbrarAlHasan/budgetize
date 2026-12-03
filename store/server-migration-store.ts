/**
 * State of moving old backups to Drive. Kept outside the screen because signing
 * in leaves the app, and the app lock can rebuild the screen on the way back.
 */
import { create } from "zustand";

import { runServerMigration, ServerSignInNeeded } from "@/services/server-migration";
import { DriveError } from "@/services/drive/errors";
import { serverMigrationStorage, type BrokenBackup } from "@/storage/server-migration";
import { useAuthStore } from "@/store/auth-store";
import { useDriveStore } from "@/store/drive-store";
import { logError } from "@/utils/logger";

export type MigrationPhase = "idle" | "connecting" | "signing_in" | "moving" | "done" | "failed";

/** What the user has to do before another try can work. */
export type MigrationFix = "retry" | "server_sign_in" | "drive_sign_in";

interface ServerMigrationStore {
  /** True while the screen is open from a link inside the app. */
  isOpen: boolean;
  isPending: boolean;
  phase: MigrationPhase;
  progress: { current: number; total: number } | null;
  result: { found: number; moved: number } | null;
  error: { message: string; fix: MigrationFix } | null;
  broken: BrokenBackup[];
  /** Goes up after each finished move, so backup lists are read again. */
  completedRuns: number;
  open: () => void;
  /** Closes the screen. A move that is still running carries on. */
  close: () => void;
  refresh: () => void;
  connectDriveAndMove: () => Promise<void>;
  signInToServerAndMove: () => Promise<void>;
  move: () => Promise<void>;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Please try again.";
}

function readStored() {
  return {
    isPending: serverMigrationStorage.isPending(),
    broken: serverMigrationStorage.getBroken(),
  };
}

function isBusy(phase: MigrationPhase): boolean {
  return phase === "connecting" || phase === "signing_in" || phase === "moving";
}

export const useServerMigrationStore = create<ServerMigrationStore>((set, get) => ({
  isOpen: false,
  ...readStored(),
  phase: "idle",
  progress: null,
  result: null,
  error: null,
  completedRuns: 0,

  open: () => set({ ...readStored(), isOpen: true }),

  close: () => {
    set({ isOpen: false });
    if (!isBusy(get().phase)) {
      set({ phase: "idle", result: null, error: null, progress: null });
    }
  },

  refresh: () => set(readStored()),

  connectDriveAndMove: async () => {
    if (isBusy(get().phase)) {
      return;
    }
    set({ phase: "connecting", error: null });
    try {
      if (!(await useDriveStore.getState().connect())) {
        set({ phase: "idle" });
        return;
      }
    } catch (error) {
      logError("Could not connect Google Drive:", error);
      set({ phase: "failed", error: { message: messageOf(error), fix: "drive_sign_in" } });
      return;
    }
    // Without a server login there is nothing to move until the user signs in.
    set({ phase: "idle" });
    if (serverMigrationStorage.isPending()) {
      await get().move();
    }
  },

  signInToServerAndMove: async () => {
    if (isBusy(get().phase)) {
      return;
    }
    set({ phase: "signing_in", error: null });
    const { error } = await useAuthStore.getState().login();
    if (error) {
      if (/cancelled|dismiss/.test(error.message)) {
        set({ phase: "idle" });
        return;
      }
      logError("Old server sign-in failed:", error);
      set({
        phase: "failed",
        error: { message: "Could not sign in. Please try again.", fix: "server_sign_in" },
      });
      return;
    }
    serverMigrationStorage.setPending();
    set({ ...readStored(), phase: "idle" });
    await get().move();
  },

  move: async () => {
    if (isBusy(get().phase)) {
      return;
    }
    set({ phase: "moving", error: null, progress: null });
    try {
      const result = await runServerMigration((current, total) =>
        set({ progress: { current, total } }),
      );
      useAuthStore.getState().setSession(null);
      set((state) => ({
        ...readStored(),
        phase: "done",
        result: { found: result.found, moved: result.moved },
        completedRuns: state.completedRuns + 1,
      }));
    } catch (error) {
      logError("Could not move old backups:", error);
      const fix: MigrationFix =
        error instanceof ServerSignInNeeded
          ? "server_sign_in"
          : error instanceof DriveError &&
              (error.code === "signed_out" || error.code === "permission")
            ? "drive_sign_in"
            : "retry";
      set({ ...readStored(), phase: "failed", error: { message: messageOf(error), fix } });
    }
  },
}));
