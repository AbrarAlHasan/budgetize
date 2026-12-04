import { logError } from '@/utils/logger';
import { confirm } from '@/store/confirm-store';
import { toast } from '@/store/toast-store';

export interface AppError {
  message: string;
  code?: string;
  details?: any;
}

export function handleError(error: unknown, defaultMessage = 'An error occurred'): void {
  let message = defaultMessage;

  if (error instanceof Error) {
    message = error.message;
  } else if (typeof error === 'string') {
    message = error;
  } else if (error && typeof error === 'object' && 'message' in error) {
    message = String(error.message);
  }

  logError('Error:', error);
  toast.error(message);
}

export function handleSuccess(message: string, onDismiss?: () => void): void {
  toast.success(message);
  onDismiss?.();
}

export function handleConfirm(
  title: string,
  message: string,
  onConfirm: () => void,
  onCancel?: () => void
): void {
  confirm({ title, message, destructive: true, onConfirm, onCancel });
}

