import { decryptSecret, encryptSecret } from '@/lib/crypto/tokens';
import { createSupabaseServiceClient } from '@/lib/supabase/server';

const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const TOKEN_KEY_REGEX = /^[0-9a-fA-F]{64}$/;
const EXPIRY_SKEW_MS = 60_000;

export class GoogleConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GoogleConfigError';
  }
}

export type ValidGoogleTokenResult =
  | { ok: true; accessToken: string }
  | { ok: false; code: 'NEEDS_RECONNECT' };

interface OAuthTokenRow {
  user_id: string;
  encrypted_access_token: string | null;
  encrypted_refresh_token: string | null;
  scopes: string[] | null;
  expires_at: string | null;
  needs_reconnect: boolean;
}

export interface GoogleTokenDeps {
  serviceClient?: ReturnType<typeof createSupabaseServiceClient>;
  fetchImpl?: typeof fetch;
  encryptionKey?: string;
  clientId?: string;
  clientSecret?: string;
  nowMs?: number;
}

const RECONNECT_OAUTH_ERRORS = new Set([
  'invalid_grant',
  'invalid_scope',
  'access_denied',
]);

export async function markGoogleNeedsReconnect(
  userId: string,
  reason: string,
  deps: Pick<GoogleTokenDeps, 'serviceClient'> = {}
): Promise<void> {
  const client = deps.serviceClient ?? createSupabaseServiceClient();
  await client
    .from('oauth_tokens')
    .update({
      needs_reconnect: true,
      last_error: reason.slice(0, 200),
    })
    .eq('user_id', userId);
}

export async function getValidGoogleAccessToken(
  userId: string,
  deps: GoogleTokenDeps = {}
): Promise<ValidGoogleTokenResult> {
  const client = deps.serviceClient ?? createSupabaseServiceClient();
  const encryptionKey = deps.encryptionKey ?? process.env.TOKEN_ENCRYPTION_KEY;
  const nowMs = deps.nowMs ?? Date.now();

  if (!encryptionKey || !TOKEN_KEY_REGEX.test(encryptionKey)) {
    throw new GoogleConfigError(
      'TOKEN_ENCRYPTION_KEY must be a 64-character hex string.'
    );
  }

  const { data, error } = await client
    .from('oauth_tokens')
    .select(
      'user_id, encrypted_access_token, encrypted_refresh_token, scopes, expires_at, needs_reconnect'
    )
    .eq('user_id', userId)
    .maybeSingle();

  if (error || !data) {
    return { ok: false, code: 'NEEDS_RECONNECT' };
  }

  const row = data as OAuthTokenRow;
  if (row.needs_reconnect) {
    return { ok: false, code: 'NEEDS_RECONNECT' };
  }

  const expiresMs = row.expires_at ? Date.parse(row.expires_at) : Number.NaN;
  if (
    row.encrypted_access_token &&
    Number.isFinite(expiresMs) &&
    expiresMs > nowMs + EXPIRY_SKEW_MS
  ) {
    try {
      const accessToken = decryptSecret(
        row.encrypted_access_token,
        encryptionKey
      );
      return { ok: true, accessToken };
    } catch {
      await markGoogleNeedsReconnect(userId, 'token_decrypt_failed', {
        serviceClient: client,
      });
      return { ok: false, code: 'NEEDS_RECONNECT' };
    }
  }

  if (!row.encrypted_refresh_token) {
    await markGoogleNeedsReconnect(userId, 'missing_refresh_token', {
      serviceClient: client,
    });
    return { ok: false, code: 'NEEDS_RECONNECT' };
  }

  let refreshToken: string;
  try {
    refreshToken = decryptSecret(row.encrypted_refresh_token, encryptionKey);
  } catch {
    await markGoogleNeedsReconnect(userId, 'token_decrypt_failed', {
      serviceClient: client,
    });
    return { ok: false, code: 'NEEDS_RECONNECT' };
  }

  const clientId = deps.clientId ?? process.env.GOOGLE_CLIENT_ID;
  const clientSecret = deps.clientSecret ?? process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new GoogleConfigError(
      'Missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET.'
    );
  }

  const fetchImpl = deps.fetchImpl ?? fetch;
  const form = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: clientId,
    client_secret: clientSecret,
  });

  let response: Response;
  try {
    response = await fetchImpl(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new Error('Google token refresh timed out or failed transiently.');
  }

  const payload = (await response.json().catch(() => null)) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  } | null;

  if (!response.ok || !payload?.access_token) {
    const oauthError =
      typeof payload?.error === 'string' ? payload.error : '';
    if (
      RECONNECT_OAUTH_ERRORS.has(oauthError) ||
      response.status === 401
    ) {
      await markGoogleNeedsReconnect(
        userId,
        oauthError || `oauth_refresh_${response.status}`,
        { serviceClient: client }
      );
      return { ok: false, code: 'NEEDS_RECONNECT' };
    }
    throw new Error(
      `Google token refresh failed with status ${response.status}.`
    );
  }

  const expiresInSeconds =
    typeof payload.expires_in === 'number' && payload.expires_in > 0
      ? payload.expires_in
      : 3600;
  const nextExpiresAt = new Date(
    nowMs + expiresInSeconds * 1000
  ).toISOString();

  const updatePayload: Record<string, unknown> = {
    encrypted_access_token: encryptSecret(payload.access_token, encryptionKey),
    expires_at: nextExpiresAt,
    needs_reconnect: false,
    last_error: null,
  };
  if (payload.refresh_token) {
    updatePayload.encrypted_refresh_token = encryptSecret(
      payload.refresh_token,
      encryptionKey
    );
  }

  const { error: updateError } = await client
    .from('oauth_tokens')
    .update(updatePayload)
    .eq('user_id', userId);
  if (updateError) {
    console.error('Failed to persist refreshed Google OAuth token:', updateError);
  }

  return { ok: true, accessToken: payload.access_token };
}
