import { NextResponse, type NextRequest } from 'next/server';
import {
  createSupabaseServiceClient,
  requireHouseholdUser,
} from '@/lib/supabase/server';

const MAX_ENDPOINT_LENGTH = 2048;
const MAX_KEY_LENGTH = 512;
const MAX_USER_AGENT_LENGTH = 512;

type AuthenticatedContext = NonNullable<
  Awaited<ReturnType<typeof requireHouseholdUser>>
>;

async function authenticateRequest(): Promise<
  { auth: AuthenticatedContext } | { response: NextResponse }
> {
  try {
    const auth = await requireHouseholdUser();
    if (!auth) {
      return {
        response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
      };
    }
    return { auth };
  } catch {
    return {
      response: NextResponse.json(
        { error: 'Authentication is not configured.' },
        { status: 503 }
      ),
    };
  }
}

async function parseJsonBody(
  request: NextRequest
): Promise<Record<string, unknown> | null> {
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function validateHttpsEndpoint(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_ENDPOINT_LENGTH) return null;
  if (/[\s\u0000-\u001f\u007f]/.test(trimmed)) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (!host) return null;
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^\d+\.\d+\.\d+\.\d+$/.test(host) ||
      host.startsWith('[')
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function validateKey(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_KEY_LENGTH) return null;
  return trimmed;
}

export async function POST(request: NextRequest) {
  const result = await authenticateRequest();
  if ('response' in result) return result.response;
  const { user } = result.auth;
  const serviceClient = createSupabaseServiceClient();

  const body = await parseJsonBody(request);
  if (!body) {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const endpoint = validateHttpsEndpoint(body.endpoint);
  if (!endpoint) {
    return NextResponse.json(
      { error: 'Push endpoint must be a valid https:// URL.' },
      { status: 400 }
    );
  }

  const rawKeys =
    body.keys && typeof body.keys === 'object' && !Array.isArray(body.keys)
      ? (body.keys as Record<string, unknown>)
      : null;

  const p256dh = validateKey(rawKeys?.p256dh);
  const authKey = validateKey(rawKeys?.auth);
  if (!p256dh || !authKey) {
    return NextResponse.json(
      { error: 'Subscription keys.p256dh and keys.auth are required.' },
      { status: 400 }
    );
  }

  const rawUserAgent =
    typeof body.userAgent === 'string'
      ? body.userAgent
      : request.headers.get('user-agent');
  const userAgent =
    rawUserAgent && rawUserAgent.trim()
      ? rawUserAgent.trim().slice(0, MAX_USER_AGENT_LENGTH)
      : null;

  const { data, error } = await serviceClient
    .from('push_subscriptions')
    .upsert(
      {
        user_id: user.id,
        endpoint,
        p256dh,
        auth: authKey,
        user_agent: userAgent,
      },
      { onConflict: 'endpoint' }
    )
    .select('id')
    .single();

  if (error) {
    const status = error.code === '42501' ? 409 : 500;
    return NextResponse.json(
      { error: 'Failed to save push subscription.' },
      { status }
    );
  }

  return NextResponse.json(
    { ok: true, id: (data as { id?: string } | null)?.id ?? null },
    { status: 201 }
  );
}

export async function DELETE(request: NextRequest) {
  const result = await authenticateRequest();
  if ('response' in result) return result.response;
  const { user } = result.auth;
  const serviceClient = createSupabaseServiceClient();

  let rawEndpoint: unknown = new URL(request.url).searchParams.get('endpoint');
  if (!rawEndpoint) {
    const body = await parseJsonBody(request);
    rawEndpoint = body?.endpoint;
  }

  const endpoint = validateHttpsEndpoint(rawEndpoint);
  if (!endpoint) {
    return NextResponse.json(
      { error: 'A valid https:// endpoint is required.' },
      { status: 400 }
    );
  }

  const { error } = await serviceClient
    .from('push_subscriptions')
    .delete()
    .eq('user_id', user.id)
    .eq('endpoint', endpoint);

  if (error) {
    return NextResponse.json(
      { error: 'Failed to remove push subscription.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true }, { status: 200 });
}
