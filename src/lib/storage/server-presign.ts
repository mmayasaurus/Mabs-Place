import {
  createR2StorageProvider,
  isValidHouseholdObjectKey,
  StorageConfigError,
} from '@/lib/storage/r2';

/**
 * Safely pre-signs private R2 object keys during SSR.
 * Returns an empty map if R2 is unconfigured or any error occurs so pages never crash.
 */
export async function presignKeysSafe(
  keys: readonly (string | null | undefined)[],
  maxKeys = 40
): Promise<Record<string, string>> {
  const uniqueValid: string[] = [];
  const seen = new Set<string>();

  for (const raw of keys) {
    if (typeof raw !== 'string') continue;
    const key = raw.trim();
    if (!key || seen.has(key) || !isValidHouseholdObjectKey(key)) continue;
    seen.add(key);
    uniqueValid.push(key);
    if (uniqueValid.length >= maxKeys) break;
  }

  if (uniqueValid.length === 0) return {};

  try {
    const storage = createR2StorageProvider();
    const settled = await Promise.allSettled(
      uniqueValid.map(async (key) => ({
        key,
        url: await storage.createPresignedDownload(key),
      }))
    );

    const out: Record<string, string> = {};
    for (const entry of settled) {
      if (entry.status === 'fulfilled' && entry.value.url) {
        out[entry.value.key] = entry.value.url;
      }
    }
    return out;
  } catch (err) {
    if (err instanceof StorageConfigError) {
      return {};
    }
    console.error('Failed to SSR-presign media keys:', err);
    return {};
  }
}
