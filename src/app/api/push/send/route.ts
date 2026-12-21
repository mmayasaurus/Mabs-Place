import { NextResponse, type NextRequest } from 'next/server';
import { resolveHouseholdContactContext } from '@/lib/household/partner-contact';
import {
  MAX_PUSH_BODY_LENGTH,
  MAX_PUSH_TAG_LENGTH,
  MAX_PUSH_TITLE_LENGTH,
  isPushCategory,
  isSafeRelativePushUrl,
  sendHouseholdPush,
} from '@/lib/push/send-push';
import { requireHouseholdUser } from '@/lib/supabase/server';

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

type PersonTagResolution =
  | { status: 'ok'; recipientUserIds: string[] }
  | { status: 'error' };

async function resolvePersonTagRecipientIds(
  supabase: AuthenticatedContext['supabase'],
  personTag: 'maya' | 'sheridan',
  excludedUserIds: ReadonlySet<string>
): Promise<PersonTagResolution> {
  const { data: allowlistRows, error: allowlistError } = await supabase
    .from('household_allowlist')
    .select('email, person_key')
    .eq('person_key', personTag);

  if (allowlistError) {
    return { status: 'error' };
  }
  if (!allowlistRows || allowlistRows.length === 0) {
    return { status: 'ok', recipientUserIds: [] };
  }

  const seenEmails = new Set<string>();
  const targetEmails: string[] = [];
  for (const row of allowlistRows as Array<{ email?: unknown }>) {
    if (typeof row.email !== 'string') continue;
    const normalized = row.email.trim().toLowerCase();
    if (normalized && !seenEmails.has(normalized)) {
      seenEmails.add(normalized);
      targetEmails.push(normalized);
    }
  }

  if (targetEmails.length === 0) {
    return { status: 'ok', recipientUserIds: [] };
  }

  const { data: profileRows, error: profileError } = await supabase
    .from('profiles')
    .select('id')
    .in('email', targetEmails);

  if (profileError) {
    return { status: 'error' };
  }
  if (!profileRows || profileRows.length === 0) {
    return { status: 'ok', recipientUserIds: [] };
  }

  const seenIds = new Set<string>();
  const recipientUserIds: string[] = [];
  for (const row of profileRows as Array<{ id?: unknown }>) {
    if (typeof row.id !== 'string') continue;
    const id = row.id.trim();
    if (id && !excludedUserIds.has(id) && !seenIds.has(id)) {
      seenIds.add(id);
      recipientUserIds.push(id);
    }
  }

  return { status: 'ok', recipientUserIds };
}

export async function POST(request: NextRequest) {
  const result = await authenticateRequest();
  if ('response' in result) return result.response;
  const { supabase, user } = result.auth;

  const body = await parseJsonBody(request);
  if (!body) {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  if (!isPushCategory(body.category)) {
    return NextResponse.json(
      {
        error:
          'category must be one of: chat, nudge, calendar, list_tag, tiebreaker.',
      },
      { status: 400 }
    );
  }

  const rawTitle = typeof body.title === 'string' ? body.title.trim() : '';
  const rawBody = typeof body.body === 'string' ? body.body.trim() : '';
  if (!rawTitle) {
    return NextResponse.json({ error: 'title is required.' }, { status: 400 });
  }
  if (!rawBody) {
    return NextResponse.json({ error: 'body is required.' }, { status: 400 });
  }

  const title = rawTitle.slice(0, MAX_PUSH_TITLE_LENGTH);
  const messageBody = rawBody.slice(0, MAX_PUSH_BODY_LENGTH);

  let safeUrl = '/';
  if (body.url !== undefined && body.url !== null) {
    if (!isSafeRelativePushUrl(body.url)) {
      return NextResponse.json(
        { error: 'url must be a same-origin relative path starting with /.' },
        { status: 400 }
      );
    }
    safeUrl = body.url.trim();
  }

  const tag =
    typeof body.tag === 'string' && body.tag.trim()
      ? body.tag.trim().slice(0, MAX_PUSH_TAG_LENGTH)
      : undefined;

  const isGoogleSyncedEvent = body.isGoogleSyncedEvent === true;

  let currentUserIds: string[] = [user.id];
  try {
    const contactCtx = await resolveHouseholdContactContext(supabase, user);
    currentUserIds = contactCtx.currentUserIds;
  } catch {
    currentUserIds = [user.id];
  }
  const excludedSet = new Set(currentUserIds);

  let recipientUserIds: string[] | undefined;
  if (body.recipientUserIds !== undefined) {
    if (
      !Array.isArray(body.recipientUserIds) ||
      body.recipientUserIds.length > 2 ||
      body.recipientUserIds.some(
        (id) => typeof id !== 'string' || id.trim().length === 0
      )
    ) {
      return NextResponse.json(
        { error: 'recipientUserIds must be up to 2 non-empty user ID strings.' },
        { status: 400 }
      );
    }
    recipientUserIds = (body.recipientUserIds as string[]).map((id) => id.trim());
  } else if (body.personTag !== undefined && body.personTag !== null) {
    if (body.personTag === 'maya' || body.personTag === 'sheridan') {
      const resolved = await resolvePersonTagRecipientIds(
        supabase,
        body.personTag,
        excludedSet
      );
      if (resolved.status === 'error') {
        return NextResponse.json(
          { error: 'Failed to resolve recipient.' },
          { status: 500 }
        );
      }
      recipientUserIds = resolved.recipientUserIds;
    } else if (body.personTag !== 'both') {
      return NextResponse.json(
        { error: 'personTag must be one of: maya, sheridan, both.' },
        { status: 400 }
      );
    }
  }

  if (recipientUserIds && recipientUserIds.length === 0) {
    return NextResponse.json({ sent: 0, pruned: 0 }, { status: 200 });
  }

  try {
    const sendResult = await sendHouseholdPush({
      recipientUserIds,
      excludeUserId: user.id,
      excludeUserIds: currentUserIds,
      category: body.category,
      title,
      body: messageBody,
      url: safeUrl,
      tag,
      isGoogleSyncedEvent,
    });
    return NextResponse.json(sendResult, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: 'Failed to send push notification.' },
      { status: 500 }
    );
  }
}
