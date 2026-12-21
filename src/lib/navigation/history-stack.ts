export const NAV_HISTORY_STORAGE_KEY = 'mabs-nav-history';
export const MAX_NAV_HISTORY = 50;

function isValidAppPath(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.startsWith('/') &&
    !value.startsWith('//')
  );
}

export function parseHistoryStack(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidAppPath).slice(-MAX_NAV_HISTORY);
  } catch {
    return [];
  }
}

export function pushHistoryEntry(
  stack: readonly string[],
  entry: string
): string[] {
  if (!isValidAppPath(entry)) return [...stack];
  if (stack.length > 0 && stack[stack.length - 1] === entry) {
    return [...stack];
  }
  const next = [...stack, entry];
  if (next.length > MAX_NAV_HISTORY) {
    return next.slice(-MAX_NAV_HISTORY);
  }
  return next;
}

export function popHistoryEntry(stack: readonly string[]): {
  nextStack: string[];
  target: string | null;
} {
  if (stack.length < 2) {
    return { nextStack: [...stack], target: null };
  }
  const nextStack = stack.slice(0, -1);
  return {
    nextStack,
    target: nextStack[nextStack.length - 1] ?? null,
  };
}

export function getFallbackBackHref(pathname: string | null): string | null {
  if (!pathname || pathname === '/') return null;
  if (pathname.startsWith('/tools/')) return '/tools';
  if (pathname.startsWith('/lists/')) return '/lists';
  return '/';
}

export function resolveBackHref(
  stack: readonly string[],
  pathname: string | null
): string | null {
  if (stack.length >= 2) {
    const current = stack[stack.length - 1];
    for (let i = stack.length - 2; i >= 0; i -= 1) {
      const candidate = stack[i];
      if (candidate && candidate !== current) {
        return candidate;
      }
    }
  }
  return getFallbackBackHref(pathname);
}
