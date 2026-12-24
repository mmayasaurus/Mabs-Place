import { normalizeHostname } from '@/lib/ai/fetch-recipe-url';

const MAX_ENDPOINT_LENGTH = 2048;

const ALLOWED_PUSH_HOST_SUFFIXES = [
  'push.apple.com',
  'webpush.push.apple.com',
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'notify.windows.com',
  'push.web.edge.microsoft.com',
] as const;

export function validateHttpsEndpoint(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_ENDPOINT_LENGTH) return null;
  if (/[\s\u0000-\u001f\u007f]/.test(trimmed)) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const host = normalizeHostname(parsed.hostname);
    if (!host) return null;
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^\d+\.\d+\.\d+\.\d+$/.test(host) ||
      host.startsWith('[')
    ) {
      return null;
    }
    const matchesAllowedHost = ALLOWED_PUSH_HOST_SUFFIXES.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`)
    );
    if (!matchesAllowedHost) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}
