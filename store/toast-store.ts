import { create } from "zustand";

export type ToastType = "success" | "error" | "info";

export interface ToastMessage {
  id: number;
  type: ToastType;
  title: string;
  message?: string;
}

interface ToastState {
  current: ToastMessage | null;
  /** With an id, does nothing if a newer toast has taken its place. */
  dismiss: (id?: number) => void;
  /** Holds the toast on screen, for example while it is being dragged. */
  pause: () => void;
  /** Restarts the countdown of the toast on screen. */
  resume: () => void;
}

const BASE_DURATION: Record<ToastType, number> = {
  success: 2200,
  info: 3000,
  error: 3500,
};
const MAX_DURATION = 9000;
/** Extra reading time for each character past a short sentence. */
const MS_PER_EXTRA_CHARACTER = 45;
const SHORT_TEXT_LENGTH = 40;

let nextId = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

function clearTimer() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
}

function startTimer({ type, title, message }: ToastMessage) {
  clearTimer();
  const length = title.length + (message?.length ?? 0);
  const extra = Math.max(0, length - SHORT_TEXT_LENGTH) * MS_PER_EXTRA_CHARACTER;
  timer = setTimeout(
    () => useToastStore.getState().dismiss(),
    Math.min(BASE_DURATION[type] + extra, MAX_DURATION),
  );
}

export const useToastStore = create<ToastState>((set, get) => ({
  current: null,
  dismiss: (id) => {
    if (id !== undefined && get().current?.id !== id) {
      return;
    }
    clearTimer();
    set({ current: null });
  },
  pause: clearTimer,
  resume: () => {
    const { current } = get();
    if (current) {
      startTimer(current);
    }
  },
}));

/** A new toast replaces the one on screen, so quick repeated actions never queue up. */
function show(type: ToastType, title: string, message?: string) {
  const next = { id: ++nextId, type, title, message };
  useToastStore.setState({ current: next });
  startTimer(next);
}

/** Non-blocking feedback. Can be called from anywhere, including outside components. */
export const toast = {
  success: (title: string, message?: string) => show("success", title, message),
  error: (title: string, message?: string) => show("error", title, message),
  info: (title: string, message?: string) => show("info", title, message),
};
