import { NextResponse, type NextRequest } from 'next/server';
import { resolveHouseholdContactContext } from '@/lib/household/partner-contact';
import {
  buildTiebreakerPushPayload,
  isTiebreakerListType,
  pickRandomItem,
  validatePickThreeCandidates,
  type TiebreakerCandidateSummary,
  type TiebreakerEnrichedSession,
} from '@/lib/lists/tiebreaker';
import { sendHouseholdPush } from '@/lib/push/send-push';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type {
  ListType,
  PersonTag,
  TiebreakerMode,
  TiebreakerSessionRow,
  TiebreakerStatus,
} from '@/lib/types/domain';

const VALID_STATUSES: readonly TiebreakerStatus[] = [
  'awaiting_partner',
  'completed',
  'cancelled',
];

const VALID_MODES: readonly TiebreakerMode[] = ['random', 'pick_three'];

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

type AuthenticatedContext = NonNullable<
  Awaited<ReturnType<typeof requireHouseholdUser>>
>;

interface ListMetaRow {
  id: string;
  name: string;
  type: ListType;
}

interface CandidateItemRow {
  id: string;
  list_id: string;
  title: string;
  notes: string | null;
  person_tag: PersonTag | null;
  due_date: string | null;
  metadata: Record<string, unknown> | null;
  is_checked: boolean;
}

interface ProfileNameRow {
  id: string;
  display_name: string | null;
}

function toCandidateSummary(row: CandidateItemRow): TiebreakerCandidateSummary {
  return {
    id: row.id,
    title: row.title,
    notes: row.notes ?? null,
    person_tag: row.person_tag ?? null,
    due_date: row.due_date ?? null,
    metadata:
      row.metadata && typeof row.metadata === 'object' ? row.metadata : {},
  };
}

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

async function enrichSessions(
  supabase: AuthenticatedContext['supabase'],
  sessions: TiebreakerSessionRow[]
): Promise<TiebreakerEnrichedSession[]> {
  if (sessions.length === 0) return [];

  const listIds = Array.from(new Set(sessions.map((s) => s.list_id)));
  const itemIds = Array.from(
    new Set(
      sessions.flatMap((s) => [
        ...(Array.isArray(s.candidate_item_ids) ? s.candidate_item_ids : []),
        ...(s.winner_item_id ? [s.winner_item_id] : []),
      ])
    )
  );
  const profileIds = Array.from(
    new Set(
      sessions.flatMap((s) =>
        [s.created_by, s.chooser_id].filter(
          (id): id is string => typeof id === 'string' && id.length > 0
        )
      )
    )
  );

  const [listsRes, itemsRes, profilesRes] = await Promise.all([
    supabase.from('lists').select('id, name, type').in('id', listIds),
    itemIds.length > 0
      ? supabase
          .from('list_items')
          .select('id, list_id, title, notes, person_tag, due_date, metadata, is_checked')
          .in('id', itemIds)
      : Promise.resolve({ data: [] as CandidateItemRow[], error: null }),
    profileIds.length > 0
      ? supabase.from('profiles').select('id, display_name').in('id', profileIds)
      : Promise.resolve({ data: [] as ProfileNameRow[], error: null }),
  ]);

  if (listsRes.error || itemsRes.error || profilesRes.error) {
    throw new Error('Failed to load tiebreaker details.');
  }

  const listMap = new Map<string, ListMetaRow>();
  for (const row of (listsRes.data ?? []) as ListMetaRow[]) {
    listMap.set(row.id, row);
  }

  const itemMap = new Map<string, CandidateItemRow>();
  for (const row of (itemsRes.data ?? []) as CandidateItemRow[]) {
    itemMap.set(row.id, row);
  }

  const profileMap = new Map<string, string>();
  for (const row of (profilesRes.data ?? []) as ProfileNameRow[]) {
    profileMap.set(row.id, row.display_name?.trim() || 'Partner');
  }

  return sessions.map((session) => {
    const list = listMap.get(session.list_id);
    const candidateIds = Array.isArray(session.candidate_item_ids)
      ? session.candidate_item_ids
      : [];
    const candidates = candidateIds
      .map((id) => itemMap.get(id))
      .filter((row): row is CandidateItemRow => Boolean(row))
      .map(toCandidateSummary);
    const winnerRow = session.winner_item_id
      ? itemMap.get(session.winner_item_id)
      : undefined;

    return {
      ...session,
      list_name: list?.name ?? 'Shared List',
      list_type: list?.type ?? 'watch',
      creator_name:
        (session.created_by && profileMap.get(session.created_by)) || 'Partner',
      chooser_name:
        (session.chooser_id && profileMap.get(session.chooser_id)) || 'Partner',
      candidates,
      winner: winnerRow ? toCandidateSummary(winnerRow) : null,
    };
  });
}

async function tryEnrichSessions(
  supabase: AuthenticatedContext['supabase'],
  sessions: TiebreakerSessionRow[]
): Promise<
  { sessions: TiebreakerEnrichedSession[] } | { response: NextResponse }
> {
  try {
    return { sessions: await enrichSessions(supabase, sessions) };
  } catch {
    return {
      response: NextResponse.json(
        { error: 'Failed to load tiebreaker details.' },
        { status: 500 }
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

export async function GET(request: NextRequest) {
  const result = await authenticateRequest();
  if ('response' in result) return result.response;
  const { supabase, user } = result.auth;

  const { searchParams } = new URL(request.url);
  const listId = searchParams.get('list_id')?.trim() || null;
  const rawStatus = searchParams.get('status')?.trim() || 'awaiting_partner';
  const forMeParam = searchParams.get('for_me')?.trim();
  const forMe = forMeParam === '1' || forMeParam === 'true';

  if (listId && !isValidUuid(listId)) {
    return NextResponse.json(
      { error: 'list_id must be a valid UUID.' },
      { status: 400 }
    );
  }
  if (!(VALID_STATUSES as readonly string[]).includes(rawStatus)) {
    return NextResponse.json(
      { error: 'Invalid tiebreaker status filter.' },
      { status: 400 }
    );
  }

  let query = supabase
    .from('tiebreaker_sessions')
    .select('*')
    .eq('status', rawStatus);

  if (listId) {
    query = query.eq('list_id', listId);
  }
  if (forMe) {
    query = query.eq('chooser_id', user.id);
  }

  const { data, error } = await query
    .order('created_at', { ascending: false })
    .limit(10);

  if (error) {
    return NextResponse.json(
      { error: 'Failed to load tiebreaker sessions.' },
      { status: 500 }
    );
  }

  const enriched = await tryEnrichSessions(
    supabase,
    (data ?? []) as TiebreakerSessionRow[]
  );
  if ('response' in enriched) return enriched.response;
  return NextResponse.json({ sessions: enriched.sessions }, { status: 200 });
}

export async function POST(request: NextRequest) {
  const result = await authenticateRequest();
  if ('response' in result) return result.response;
  const { supabase, user } = result.auth;

  const body = await parseJsonBody(request);
  if (!body) {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const listId =
    typeof body.list_id === 'string' ? body.list_id.trim() : '';
  const mode = typeof body.mode === 'string' ? body.mode.trim() : '';

  if (!listId || !isValidUuid(listId)) {
    return NextResponse.json(
      { error: 'list_id must be a valid UUID.' },
      { status: 400 }
    );
  }
  if (!(VALID_MODES as readonly string[]).includes(mode)) {
    return NextResponse.json(
      { error: 'mode must be "random" or "pick_three".' },
      { status: 400 }
    );
  }

  const { data: listData, error: listError } = await supabase
    .from('lists')
    .select('id, name, type')
    .eq('id', listId)
    .maybeSingle();

  if (listError) {
    return NextResponse.json(
      { error: 'Failed to load list.' },
      { status: 500 }
    );
  }
  if (!listData) {
    return NextResponse.json({ error: 'List not found.' }, { status: 404 });
  }

  const list = listData as ListMetaRow;
  if (!isTiebreakerListType(list.type)) {
    return NextResponse.json(
      {
        error:
          'Tiebreaker is only available on watch, todo, place, and bucket lists.',
      },
      { status: 400 }
    );
  }

  const { data: uncheckedData, error: itemsError } = await supabase
    .from('list_items')
    .select('id, list_id, title, notes, person_tag, due_date, metadata, is_checked')
    .eq('list_id', listId)
    .eq('is_checked', false);

  if (itemsError) {
    return NextResponse.json(
      { error: 'Failed to load list items.' },
      { status: 500 }
    );
  }

  const uncheckedItems = (uncheckedData ?? []) as CandidateItemRow[];
  const uncheckedById = new Map(uncheckedItems.map((item) => [item.id, item]));
  const rawCandidateIds = body.candidate_item_ids;
  const nowIso = new Date().toISOString();

  if (mode === 'random') {
    if (
      rawCandidateIds !== undefined &&
      rawCandidateIds !== null &&
      !Array.isArray(rawCandidateIds)
    ) {
      return NextResponse.json(
        { error: 'candidate_item_ids must be an array.' },
        { status: 400 }
      );
    }
    let pool = uncheckedItems;
    if (Array.isArray(rawCandidateIds) && rawCandidateIds.length > 0) {
      const uniqueIds = new Set<string>();
      const filtered: CandidateItemRow[] = [];
      for (const raw of rawCandidateIds) {
        if (typeof raw !== 'string') {
          return NextResponse.json(
            { error: 'Candidate item IDs must be strings.' },
            { status: 400 }
          );
        }
        const id = raw.trim();
        if (!id || !isValidUuid(id) || uniqueIds.has(id) || !uncheckedById.has(id)) {
          return NextResponse.json(
            { error: 'All candidates must be distinct unchecked items from this list.' },
            { status: 400 }
          );
        }
        uniqueIds.add(id);
        filtered.push(uncheckedById.get(id)!);
      }
      pool = filtered;
    }

    const winner = pickRandomItem(pool);
    if (!winner) {
      return NextResponse.json(
        { error: 'Add at least one unchecked item before spinning.' },
        { status: 400 }
      );
    }

    const { data: inserted, error: insertError } = await supabase
      .from('tiebreaker_sessions')
      .insert({
        list_id: listId,
        mode: 'random',
        status: 'completed',
        candidate_item_ids: pool.map((item) => item.id),
        winner_item_id: winner.id,
        created_by: user.id,
        chooser_id: user.id,
        resolved_at: nowIso,
      })
      .select('*')
      .single();

    if (insertError || !inserted) {
      return NextResponse.json(
        { error: 'Failed to save tiebreaker result.' },
        { status: 500 }
      );
    }

    const enriched = await tryEnrichSessions(supabase, [
      inserted as TiebreakerSessionRow,
    ]);
    if ('response' in enriched) return enriched.response;
    const [session] = enriched.sessions;
    return NextResponse.json({ session }, { status: 201 });
  }

  // mode === 'pick_three'
  if (
    !Array.isArray(rawCandidateIds) ||
    !validatePickThreeCandidates(rawCandidateIds as string[])
  ) {
    return NextResponse.json(
      { error: 'Pick 2 to 3 distinct unchecked items.' },
      { status: 400 }
    );
  }

  const candidateIds = (rawCandidateIds as string[]).map((id) => id.trim());
  for (const id of candidateIds) {
    if (!isValidUuid(id) || !uncheckedById.has(id)) {
      return NextResponse.json(
        { error: 'All candidates must be unchecked items from this list.' },
        { status: 400 }
      );
    }
  }

  let partner: ProfileNameRow | undefined;
  let partnerUserIds: string[] = [];
  try {
    const contactCtx = await resolveHouseholdContactContext(supabase, user);
    partnerUserIds = contactCtx.partnerUserIds;
  } catch {
    // Fall back to direct profile lookup when allowlist tables are absent in mocks.
  }

  if (partnerUserIds.length > 0) {
    const { data: matchedRows, error: matchedError } = await supabase
      .from('profiles')
      .select('id, display_name')
      .in('id', partnerUserIds)
      .limit(1);
    if (matchedError) {
      return NextResponse.json(
        { error: 'Failed to look up your partner.' },
        { status: 500 }
      );
    }
    partner = ((matchedRows ?? []) as ProfileNameRow[])[0];
  } else {
    const { data: partnerRows, error: partnerError } = await supabase
      .from('profiles')
      .select('id, display_name')
      .neq('id', user.id)
      .limit(1);

    if (partnerError) {
      return NextResponse.json(
        { error: 'Failed to look up your partner.' },
        { status: 500 }
      );
    }
    partner = ((partnerRows ?? []) as ProfileNameRow[])[0];
  }
  if (!partner) {
    return NextResponse.json(
      {
        error:
          'Your partner needs to sign in once before sending a cross-device Pick 3. Try Pass Phone for now!',
      },
      { status: 409 }
    );
  }

  const { data: inserted, error: insertError } = await supabase
    .from('tiebreaker_sessions')
    .insert({
      list_id: listId,
      mode: 'pick_three',
      status: 'awaiting_partner',
      candidate_item_ids: candidateIds,
      winner_item_id: null,
      created_by: user.id,
      chooser_id: partner.id,
      resolved_at: null,
    })
    .select('*')
    .single();

  if (insertError || !inserted) {
    return NextResponse.json(
      { error: 'Failed to create tiebreaker session.' },
      { status: 500 }
    );
  }

  const enriched = await tryEnrichSessions(supabase, [
    inserted as TiebreakerSessionRow,
  ]);
  if ('response' in enriched) return enriched.response;
  const [session] = enriched.sessions;

  try {
    await sendHouseholdPush(
      buildTiebreakerPushPayload({
        recipientUserId: partner.id,
        sessionId: session.id,
        listId: list.id,
        listName: list.name,
        actorName: session.creator_name,
        mode: 'pick_three',
        candidateCount: candidateIds.length,
      })
    );
  } catch {
    // Push notification delivery is best-effort and never blocks session creation.
  }

  return NextResponse.json({ session }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const result = await authenticateRequest();
  if ('response' in result) return result.response;
  const { supabase, user } = result.auth;

  const body = await parseJsonBody(request);
  if (!body) {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const sessionId =
    typeof body.session_id === 'string' ? body.session_id.trim() : '';
  const action =
    typeof body.action === 'string' ? body.action.trim() : 'choose';

  if (!sessionId || !isValidUuid(sessionId)) {
    return NextResponse.json(
      { error: 'session_id must be a valid UUID.' },
      { status: 400 }
    );
  }

  const { data: existingData, error: fetchError } = await supabase
    .from('tiebreaker_sessions')
    .select('*')
    .eq('id', sessionId)
    .maybeSingle();

  if (fetchError) {
    return NextResponse.json(
      { error: 'Failed to load tiebreaker session.' },
      { status: 500 }
    );
  }
  if (!existingData) {
    return NextResponse.json(
      { error: 'Tiebreaker session not found.' },
      { status: 404 }
    );
  }

  const existing = existingData as TiebreakerSessionRow;
  if (existing.status !== 'awaiting_partner') {
    return NextResponse.json(
      { error: 'This tiebreaker session is no longer awaiting a pick.' },
      { status: 409 }
    );
  }

  const nowIso = new Date().toISOString();

  if (action === 'cancel') {
    if (existing.created_by !== user.id && existing.chooser_id !== user.id) {
      return NextResponse.json(
        { error: 'Only participants can cancel this tiebreaker.' },
        { status: 403 }
      );
    }

    const { data: updated, error: updateError } = await supabase
      .from('tiebreaker_sessions')
      .update({
        status: 'cancelled',
        resolved_at: nowIso,
      })
      .eq('id', sessionId)
      .eq('status', 'awaiting_partner')
      .select('*')
      .maybeSingle();

    if (updateError) {
      return NextResponse.json(
        { error: 'Failed to cancel tiebreaker session.' },
        { status: 500 }
      );
    }
    if (!updated) {
      return NextResponse.json(
        { error: 'This tiebreaker session is no longer awaiting a pick.' },
        { status: 409 }
      );
    }

    const enriched = await tryEnrichSessions(supabase, [
      updated as TiebreakerSessionRow,
    ]);
    if ('response' in enriched) return enriched.response;
    const [session] = enriched.sessions;
    return NextResponse.json({ session }, { status: 200 });
  }

  if (action !== 'choose') {
    return NextResponse.json(
      { error: 'Invalid action.' },
      { status: 400 }
    );
  }

  if (existing.chooser_id !== user.id) {
    return NextResponse.json(
      { error: 'Only the chosen partner can pick the winner.' },
      { status: 403 }
    );
  }

  const winnerItemId =
    typeof body.winner_item_id === 'string' ? body.winner_item_id.trim() : '';
  if (!winnerItemId || !isValidUuid(winnerItemId)) {
    return NextResponse.json(
      { error: 'winner_item_id must be a valid UUID.' },
      { status: 400 }
    );
  }

  if (
    !Array.isArray(existing.candidate_item_ids) ||
    !existing.candidate_item_ids.includes(winnerItemId)
  ) {
    return NextResponse.json(
      { error: 'Winner must be one of the candidate items.' },
      { status: 400 }
    );
  }

  const { data: updated, error: updateError } = await supabase
    .from('tiebreaker_sessions')
    .update({
      status: 'completed',
      winner_item_id: winnerItemId,
      resolved_at: nowIso,
    })
    .eq('id', sessionId)
    .eq('status', 'awaiting_partner')
    .select('*')
    .maybeSingle();

  if (updateError) {
    return NextResponse.json(
      { error: 'Failed to save your pick.' },
      { status: 500 }
    );
  }
  if (!updated) {
    return NextResponse.json(
      { error: 'This tiebreaker session is no longer awaiting a pick.' },
      { status: 409 }
    );
  }

  const enriched = await tryEnrichSessions(supabase, [
    updated as TiebreakerSessionRow,
  ]);
  if ('response' in enriched) return enriched.response;
  const [session] = enriched.sessions;

  if (existing.created_by && existing.created_by !== user.id) {
    try {
      await sendHouseholdPush(
        buildTiebreakerPushPayload({
          recipientUserId: existing.created_by,
          sessionId: session.id,
          listId: session.list_id,
          listName: session.list_name,
          actorName: session.chooser_name,
          mode: session.mode,
          candidateCount: session.candidate_item_ids.length,
          winnerTitle: session.winner?.title ?? null,
        })
      );
    } catch {
      // Best-effort notification.
    }
  }

  return NextResponse.json({ session }, { status: 200 });
}

export async function DELETE(request: NextRequest) {
  const result = await authenticateRequest();
  if ('response' in result) return result.response;
  const { supabase, user } = result.auth;

  let sessionId = new URL(request.url).searchParams.get('id')?.trim() || '';
  if (!sessionId) {
    const body = await parseJsonBody(request);
    if (body && typeof body.session_id === 'string') {
      sessionId = body.session_id.trim();
    }
  }

  if (!sessionId || !isValidUuid(sessionId)) {
    return NextResponse.json(
      { error: 'Session id must be a valid UUID.' },
      { status: 400 }
    );
  }

  const { data: existingData, error: fetchError } = await supabase
    .from('tiebreaker_sessions')
    .select('*')
    .eq('id', sessionId)
    .maybeSingle();

  if (fetchError) {
    return NextResponse.json(
      { error: 'Failed to load tiebreaker session.' },
      { status: 500 }
    );
  }
  if (!existingData) {
    return NextResponse.json(
      { error: 'Tiebreaker session not found.' },
      { status: 404 }
    );
  }

  const existing = existingData as TiebreakerSessionRow;
  if (existing.created_by !== user.id && existing.chooser_id !== user.id) {
    return NextResponse.json(
      { error: 'Only participants can cancel this tiebreaker.' },
      { status: 403 }
    );
  }
  if (existing.status !== 'awaiting_partner') {
    return NextResponse.json(
      { error: 'This tiebreaker session is no longer awaiting a pick.' },
      { status: 409 }
    );
  }

  const { data: updated, error: updateError } = await supabase
    .from('tiebreaker_sessions')
    .update({
      status: 'cancelled',
      resolved_at: new Date().toISOString(),
    })
    .eq('id', sessionId)
    .eq('status', 'awaiting_partner')
    .select('*')
    .maybeSingle();

  if (updateError) {
    return NextResponse.json(
      { error: 'Failed to cancel tiebreaker session.' },
      { status: 500 }
    );
  }
  if (!updated) {
    return NextResponse.json(
      { error: 'This tiebreaker session is no longer awaiting a pick.' },
      { status: 409 }
    );
  }

  const enriched = await tryEnrichSessions(supabase, [
    updated as TiebreakerSessionRow,
  ]);
  if ('response' in enriched) return enriched.response;
  const [session] = enriched.sessions;
  return NextResponse.json({ session }, { status: 200 });
}
