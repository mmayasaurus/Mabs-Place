import { NextResponse, type NextRequest } from 'next/server';
import {
  CLAUDE_DEFAULT_MODEL,
  callClaudeJson,
  claudeErrorStatus,
  sanitizeAiImages,
} from '@/lib/ai/claude';
import { enforceAiQuota, releaseAiConcurrency } from '@/lib/ai/rate-limit';
import { readJsonBodyWithLimit } from '@/lib/http/read-json-body';
import { requireHouseholdUser } from '@/lib/supabase/server';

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
    text?: unknown;
    images?: unknown;
    todayDateKey?: unknown;
    timeZone?: unknown;
  }>(request, 6_500_000);
  if (!parsedBody.ok) {
    return NextResponse.json(
      { error: parsedBody.error },
      { status: parsedBody.status }
    );
  }
  const body = parsedBody.data;

  const text =
    typeof body?.text === 'string' ? body.text.trim().slice(0, 6000) : '';
  const images = sanitizeAiImages(body?.images, 2);
  const todayDateKey =
    typeof body?.todayDateKey === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(body.todayDateKey)
      ? body.todayDateKey
      : new Date().toISOString().slice(0, 10);
  const timeZone =
    typeof body?.timeZone === 'string' && body.timeZone.trim()
      ? body.timeZone.trim().slice(0, 60)
      : 'America/New_York';

  if (!text && images.length === 0) {
    return NextResponse.json(
      { error: 'Paste event text or attach an appointment card/flyer photo.' },
      { status: 400 }
    );
  }

  const quota = await enforceAiQuota(auth.supabase, auth.user.id);
  if (!quota.ok) {
    return NextResponse.json({ error: quota.error }, { status: quota.status });
  }

  try {
    const raw = await callClaudeJson<{
      title?: unknown;
      startDate?: unknown;
      startTime?: unknown;
      endDate?: unknown;
      endTime?: unknown;
      allDay?: unknown;
      location?: unknown;
      description?: unknown;
      category?: unknown;
      reminderOffsets?: unknown;
    }>({
      model: CLAUDE_DEFAULT_MODEL,
      system: `Extract calendar event fields from pasted text (email, ticket, text message) or an attached appointment card/flyer image.
Today's reference date is ${todayDateKey} in timezone ${timeZone}.
Return ONLY valid JSON:
{
  "title": "concise event title",
  "startDate": "YYYY-MM-DD or null",
  "startTime": "HH:MM (24h) or null",
  "endDate": "YYYY-MM-DD or null",
  "endTime": "HH:MM (24h) or null",
  "allDay": boolean,
  "location": "string or null",
  "description": "string or null",
  "category": "string or null (e.g. Appointment, Travel, Dinner, Errand, Social, Household)",
  "reminderOffsets": [integer minutes before event, e.g. 60, 1440]
}`,
      userText:
        text ||
        'Extract the calendar event details from the attached flyer or appointment card.',
      images,
      maxTokens: 900,
    });

    const cleanDate = (val: unknown): string | null =>
      typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())
        ? val.trim()
        : null;
    const cleanTime = (val: unknown): string | null =>
      typeof val === 'string' && /^\d{2}:\d{2}$/.test(val.trim())
        ? val.trim()
        : null;

    const reminderOffsets = Array.isArray(raw?.reminderOffsets)
      ? raw.reminderOffsets
          .map((n) => Math.round(Number(n)))
          .filter((n) => Number.isFinite(n) && n >= 0 && n <= 40320)
          .slice(0, 4)
      : [];

    return NextResponse.json({
      event: {
        title:
          typeof raw?.title === 'string' ? raw.title.trim().slice(0, 160) : '',
        startDate: cleanDate(raw?.startDate),
        startTime: cleanTime(raw?.startTime),
        endDate: cleanDate(raw?.endDate),
        endTime: cleanTime(raw?.endTime),
        allDay: Boolean(raw?.allDay),
        location:
          typeof raw?.location === 'string' && raw.location.trim()
            ? raw.location.trim().slice(0, 240)
            : null,
        description:
          typeof raw?.description === 'string' && raw.description.trim()
            ? raw.description.trim().slice(0, 800)
            : null,
        category:
          typeof raw?.category === 'string' && raw.category.trim()
            ? raw.category.trim().slice(0, 60)
            : null,
        reminderOffsets,
      },
    });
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
