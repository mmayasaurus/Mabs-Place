'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { X } from '@/components/icons';

export type ToastTone = 'info' | 'success' | 'error';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  message: string;
  tone?: ToastTone;
  action?: ToastAction;
  durationMs?: number;
}

interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
  action?: ToastAction;
}

export interface ToastContextValue {
  showToast: (options: ToastOptions) => string;
  dismissToast: (id: string) => void;
}

const DEFAULT_TOAST_CONTEXT: ToastContextValue = {
  showToast: () => '',
  dismissToast: () => {},
};

const ToastContext = createContext<ToastContextValue>(DEFAULT_TOAST_CONTEXT);

const DEFAULT_DURATION_MS = 5000;
const MAX_VISIBLE_TOASTS = 4;

let toastCounter = 0;

function makeToastId(): string {
  toastCounter += 1;
  return `mabs-toast-${toastCounter}`;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const clearTimer = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
  }, []);

  const dismissToast = useCallback(
    (id: string) => {
      clearTimer(id);
      setToasts((prev) => prev.filter((item) => item.id !== id));
    },
    [clearTimer]
  );

  const showToast = useCallback(
    ({ message, tone = 'info', action, durationMs = DEFAULT_DURATION_MS }: ToastOptions) => {
      const id = makeToastId();
      setToasts((prev) => {
        const next = [...prev, { id, message, tone, action }];
        if (next.length <= MAX_VISIBLE_TOASTS) return next;
        const removed = next.slice(0, next.length - MAX_VISIBLE_TOASTS);
        for (const old of removed) {
          clearTimer(old.id);
        }
        return next.slice(-MAX_VISIBLE_TOASTS);
      });

      if (durationMs > 0) {
        const timer = setTimeout(() => {
          dismissToast(id);
        }, durationMs);
        timersRef.current.set(id, timer);
      }
      return id;
    },
    [clearTimer, dismissToast]
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({ showToast, dismissToast }),
    [showToast, dismissToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-4 z-50 flex max-w-sm flex-col gap-2 sm:left-auto md:bottom-6"
      >
        {toasts.map((toast) => {
          const toneClasses =
            toast.tone === 'error'
              ? 'border-blush bg-blush-soft text-ink'
              : toast.tone === 'success'
                ? 'border-sage/50 bg-surface text-ink'
                : 'border-border-subtle bg-surface text-ink';

          return (
            <div
              key={toast.id}
              className={`pointer-events-auto flex items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5 text-sm shadow-lg ${toneClasses}`}
            >
              <span className="min-w-0 flex-1 font-medium leading-snug">
                {toast.message}
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                {toast.action && (
                  <button
                    type="button"
                    onClick={() => {
                      toast.action?.onClick();
                      dismissToast(toast.id);
                    }}
                    className="min-h-8 rounded-full bg-sage-soft px-3 py-1 text-xs font-semibold text-sage-ink transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                  >
                    {toast.action.label}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  aria-label="Dismiss notification"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}
