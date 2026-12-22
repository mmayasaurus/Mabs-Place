/**
 * Schedules a low-priority preload callback when the browser is idle so
 * dynamically imported modals, trays, and maps open instantaneously on tap.
 */
export function scheduleIdlePreload(
  loader: () => void,
  timeoutMs = 2000
): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const w = window as Window & {
    requestIdleCallback?: (
      cb: () => void,
      options?: { timeout: number }
    ) => number;
    cancelIdleCallback?: (handle: number) => void;
  };

  if (typeof w.requestIdleCallback === 'function') {
    const id = w.requestIdleCallback(loader, { timeout: timeoutMs });
    return () => {
      w.cancelIdleCallback?.(id);
    };
  }

  const timer = window.setTimeout(loader, Math.min(timeoutMs, 1000));
  return () => {
    window.clearTimeout(timer);
  };
}
