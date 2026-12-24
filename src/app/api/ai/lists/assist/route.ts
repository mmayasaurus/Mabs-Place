import { NextResponse, type NextRequest } from 'next/server';
import {
  CLAUDE_DEFAULT_MODEL,
  CLAUDE_FAST_MODEL,
  callClaudeJson,
  claudeErrorStatus,
} from '@/lib/ai/claude';
import { enforceAiQuota, releaseAiConcurrency } from '@/lib/ai/rate-limit';
import { readJsonBodyWithLimit } from '@/lib/http/read-json-body';
import { requireHouseholdUser } from '@/lib/supabase/server';

const ALLOWED_PERSON_TAGS = new Set(['maya', 'sheridan', 'both']);

export async function POST(request: NextRequest) {
  let auth: Awaited<ReturnType<typeof requireHouseholdUser>>;
  try {
    auth = await requireHouseholdUser();
  } catch {
    return NextResponse.json(
      { error: 'Authentication is not configured.' },
      { status: 503 }
    );
  }
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const parsedBody = await readJsonBodyWithLimit<{
    mode?: unknown;
    listName?: unknown;
    listType?: unknown;
    prompt?: unknown;
    items?: unknown;
  }>(request, 256_000);
  if (!parsedBody.ok) {
    return NextResponse.json(
      { error: parsedBody.error },
      { status: parsedBody.status }
    );
  }
  const body = parsedBody.data;

  const mode = body?.mode === 'braindump' ? 'braindump' : 'pick';
  const listName =
    typeof body?.listName === 'string' ? body.listName.trim().slice(0, 80) : 'List';
  const listType =
    typeof body?.listType === 'string' ? body.listType.trim().slice(0, 30) : 'basic';
  const prompt =
    typeof body?.prompt === 'string' ? body.prompt.trim().slice(0, 4000) : '';

  if (!prompt) {
    return NextResponse.json(
      {
        error:
          mode === 'braindump'
            ? 'Paste items or notes to split into list entries.'
            : 'Describe what you are in the mood for first.',
      },
      { status: 400 }
    );
  }

  if (mode === 'braindump') {
    const todayKey = new Date().toISOString().slice(0, 10);
    const quota = await enforceAiQuota(auth.supabase, auth.user.id);
    if (!quota.ok) {
      return NextResponse.json({ error: quota.error }, { status: quota.status });
    }
    try {
      const raw = await callClaudeJson<{
        items?: Array<{
          title?: unknown;
          dueDate?: unknown;
          personTag?: unknown;
          notes?: unknown;
        }>;
      }>({
        model: CLAUDE_FAST_MODEL,
        system: `Split messy pasted notes into clean, actionable items for a "${listName}" (${listType}) list. Reference date: ${todayKey}. Return ONLY valid JSON:
{
  "items": [
    {
      "title": "concise item title",
      "dueDate": "YYYY-MM-DD or null",
      "personTag": "maya" | "sheridan" | "both" | null,
      "notes": "string or null"
    }
  ]
}`,
        userText: prompt,
        maxTokens: 1200,
      });

      const items = Array.isArray(raw?.items)
        ? raw.items
            .map((entry) => {
              const title =
                typeof entry?.title === 'string'
                  ? entry.title.trim().slice(0, 160)
                  : '';
              if (!title) return null;
              const dueDate =
                typeof entry.dueDate === 'string' &&
                /^\d{4}-\d{2}-\d{2}$/.test(entry.dueDate.trim())
                  ? entry.dueDate.trim()
                  : null;
              const rawTag =
                typeof entry.personTag === 'string'
                  ? entry.personTag.trim().toLowerCase()
                  : '';
              const personTag = ALLOWED_PERSON_TAGS.has(rawTag)
                ? (rawTag as 'maya' | 'sheridan' | 'both')
                : null;
              const notes =
                typeof entry.notes === 'string' && entry.notes.trim()
                  ? entry.notes.trim().slice(0, 300)
                  : null;
              return { title, dueDate, personTag, notes };
            })
            .filter(
              (
                x
              ): x is {
                title: string;
                dueDate: string | null;
                personTag: 'maya' | 'sheridan' | 'both' | null;
                notes: string | null;
              } => Boolean(x)
            )
            .slice(0, 30)
        : [];

      return NextResponse.json({ items });
    } catch (error) {
      const mapped = claudeErrorStatus(error);
      return NextResponse.json(
        { error: mapped.message, code: mapped.code },
        { status: mapped.status }
      );
    } finally {
      releaseAiConcurrency(auth.user.id);
    }
  }

  const listItems = Array.isArray(body?.items)
    ? body.items
        .filter(
          (item): item is Record<string, unknown> =>
            Boolean(item) && typeof item === 'object'
        )
        .map((item) => ({
          id: typeof item.id === 'string' ? item.id : '',
          title: typeof item.title === 'string' ? item.title.slice(0, 140) : '',
          notes:
            typeof item.notes === 'string' ? item.notes.slice(0, 200) : null,
          metadata: item.metadata ?? {},
        }))
        .filter((item) => item.id && item.title)
        .slice(0, 60)
    : [];

  const quota = await enforceAiQuota(auth.supabase, auth.user.id);
  if (!quota.ok) {
    return NextResponse.json({ error: quota.error }, { status: quota.status });
  }

  try {
    const raw = await callClaudeJson<{
      picks?: Array<{ itemId?: unknown; title?: unknown; reason?: unknown }>;
      freshIdeas?: Array<{ title?: unknown; notes?: unknown }>;
    }>({
      model: CLAUDE_DEFAULT_MODEL,
      system: `Help two partners decide from their "${listName}" (${listType}) list. Be concise and direct, no cutesy tone. Return ONLY valid JSON:
{
  "picks": [
    { "itemId": "exact id from provided items", "title": "string", "reason": "1 concise sentence" }
  ],
  "freshIdeas": [
    { "title": "string", "notes": "1 concise sentence" }
  ]
}
Include up to 3 picks from the provided list and up to 3 freshIdeas not already on the list.`,
      userText: JSON.stringify({ request: prompt, savedItems: listItems }),
      maxTokens: 1000,
    });

    const validIds = new Set(listItems.map((i) => i.id));
    const picks = Array.isArray(raw?.picks)
      ? raw.picks
          .map((pick) => {
            const itemId = typeof pick?.itemId === 'string' ? pick.itemId.trim() : '';
            const title = typeof pick?.title === 'string' ? pick.title.trim() : '';
            const reason = typeof pick?.reason === 'string' ? pick.reason.trim() : '';
            if (!itemId || !validIds.has(itemId) || !title) return null;
            return { itemId, title, reason };
          })
          .filter(
            (x): x is { itemId: string; title: string; reason: string } => Boolean(x)
          )
          .slice(0, 3)
      : [];

    const freshIdeas = Array.isArray(raw?.freshIdeas)
      ? raw.freshIdeas
          .map((idea) => {
            const title =
              typeof idea?.title === 'string' ? idea.title.trim().slice(0, 140) : '';
            const notes =
              typeof idea?.notes === 'string' ? idea.notes.trim().slice(0, 220) : '';
            if (!title) return null;
            return { title, notes };
          })
          .filter((x): x is { title: string; notes: string } => Boolean(x))
          .slice(0, 3)
      : [];

    return NextResponse.json({ picks, freshIdeas });
  } catch (error) {
    const mapped = claudeErrorStatus(error);
    return NextResponse.json(
      { error: mapped.message, code: mapped.code },
      { status: mapped.status }
    );
  } finally {
    releaseAiConcurrency(auth.user.id);
  }
}
