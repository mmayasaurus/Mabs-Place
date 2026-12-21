/**
 * Validates post-auth redirect paths so they always stay strictly same-origin
 * relative paths and never loop back through /login or /auth/callback.
 */
export function sanitizeNextPath(
  raw: string | null,
  origin = 'https://mabs-place.invalid'
): string {
  if (!raw) return '/';
  const trimmed = raw.trim();
  if (
    !trimmed ||
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    /[\u0000-\u001f\u007f\\]/.test(trimmed)
  ) {
    return '/';
  }
  try {
    const parsed = new URL(trimmed, origin);
    if (parsed.origin !== origin) return '/';
    const normalized = parsed.pathname + parsed.search + parsed.hash;
    if (
      !normalized.startsWith('/') ||
      normalized.startsWith('//') ||
      normalized.startsWith('/login') ||
      normalized.startsWith('/auth/callback')
    ) {
      return '/';
    }
    return normalized;
  } catch {
    return '/';
  }
}
