import { create } from "zustand";

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red confirm button, for actions that delete or replace data. */
  destructive?: boolean;
  onConfirm: () => void;
  onCancel?: () => void;
}

interface ConfirmState {
  request: ConfirmOptions | null;
  accept: () => void;
  cancel: () => void;
  /** Closes without running either callback. */
  clear: () => void;
}

export const useConfirmStore = create<ConfirmState>((set, get) => ({
  request: null,
  // The request is cleared before its callback runs, so a double tap cannot run
  // it twice and the callback may open another dialog.
  accept: () => {
    const { request } = get();
    set({ request: null });
    request?.onConfirm();
  },
  cancel: () => {
    const { request } = get();
    set({ request: null });
    request?.onCancel?.();
  },
  clear: () => set({ request: null }),
}));

/** Asks the user to confirm an action. Can be called from anywhere. */
export function confirm(options: ConfirmOptions): void {
  useConfirmStore.setState({ request: options });
}
