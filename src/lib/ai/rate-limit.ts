const MAX_CONCURRENT_AI_PER_USER = 3;
const DEFAULT_DAILY_AI_LIMIT = 120;
const DEFAULT_DAILY_WEB_SEARCH_LIMIT = 40;

const inFlightByUser = new Map<string, number>();
const fallbackDailyUsage = new Map<
  string,
  { calls: number; webSearches: number }
>();

export interface AiQuotaSupabaseLike {
  rpc?: (
    fn: string,
    args: Record<string, unknown>
  ) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;
}

export type AiQuotaResult =
  | { ok: true }
  | { ok: false; status: 429; error: string };

function getUtcDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function checkFallbackQuota(
  userId: string,
  dailyLimit: number,
  webSearch: boolean,
  webSearchLimit: number
): boolean {
  const key = `${userId}:${getUtcDateKey()}`;
  const current = fallbackDailyUsage.get(key) ?? { calls: 0, webSearches: 0 };
  if (current.calls >= dailyLimit) return false;
  if (webSearch && current.webSearches >= webSearchLimit) return false;
  fallbackDailyUsage.set(key, {
    calls: current.calls + 1,
    webSearches: current.webSearches + (webSearch ? 1 : 0),
  });
  return true;
}

export function releaseAiConcurrency(userId: string): void {
  const active = inFlightByUser.get(userId) ?? 0;
  if (active <= 1) {
    inFlightByUser.delete(userId);
  } else {
    inFlightByUser.set(userId, active - 1);
  }
}

export async function enforceAiQuota(
  supabase: AiQuotaSupabaseLike,
  userId: string,
  options: {
    webSearch?: boolean;
    dailyLimit?: number;
    webSearchLimit?: number;
  } = {}
): Promise<AiQuotaResult> {
  const active = inFlightByUser.get(userId) ?? 0;
  if (active >= MAX_CONCURRENT_AI_PER_USER) {
    return {
      ok: false,
      status: 429,
      error: 'Too many AI requests in flight. Wait a moment and try again.',
    };
  }
  inFlightByUser.set(userId, active + 1);

  const dailyLimit = options.dailyLimit ?? DEFAULT_DAILY_AI_LIMIT;
  const webSearchLimit = options.webSearchLimit ?? DEFAULT_DAILY_WEB_SEARCH_LIMIT;
  const webSearch = Boolean(options.webSearch);

  try {
    if (typeof supabase.rpc === 'function') {
      const { data, error } = await supabase.rpc('consume_ai_quota', {
        p_user_id: userId,
        p_daily_limit: dailyLimit,
        p_web_search: webSearch,
        p_web_search_limit: webSearchLimit,
      });

      if (!error && data && typeof data === 'object') {
        const allowed = (data as { allowed?: unknown }).allowed !== false;
        if (!allowed) {
          releaseAiConcurrency(userId);
          return {
            ok: false,
            status: 429,
            error: webSearch
              ? 'Daily AI web search limit reached. Try again tomorrow.'
              : 'Daily AI limit reached. Try again tomorrow.',
          };
        }
        return { ok: true };
      }
    }

    // Fallback when RPC is unavailable (e.g. unit test mocks or fresh local DB).
    const allowed = checkFallbackQuota(
      userId,
      dailyLimit,
      webSearch,
      webSearchLimit
    );
    if (!allowed) {
      releaseAiConcurrency(userId);
      return {
        ok: false,
        status: 429,
        error: 'Daily AI limit reached. Try again tomorrow.',
      };
    }
    return { ok: true };
  } catch {
    // Do not hard-fail household AI solely on quota telemetry hiccup.
    return { ok: true };
  }
}

export async function withAiQuota<T>(
  supabase: AiQuotaSupabaseLike,
  userId: string,
  options: { webSearch?: boolean; dailyLimit?: number; webSearchLimit?: number },
  fn: () => Promise<T>
): Promise<{ ok: true; value: T } | { ok: false; status: 429; error: string }> {
  const quota = await enforceAiQuota(supabase, userId, options);
  if (!quota.ok) return quota;
  try {
    const value = await fn();
    return { ok: true, value };
  } finally {
    releaseAiConcurrency(userId);
  }
}
