import { NextResponse, type NextRequest } from 'next/server';
import {
  CLAUDE_DEFAULT_MODEL,
  callClaudeText,
  claudeErrorStatus,
  sanitizeAiImages,
} from '@/lib/ai/claude';
import { enforceAiQuota, releaseAiConcurrency } from '@/lib/ai/rate-limit';
import { readJsonBodyWithLimit } from '@/lib/http/read-json-body';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type { EchoMessageRow } from '@/lib/types/domain';

const ECHO_SYSTEM_PROMPT =
  "You are Echo, a concise, practical assistant inside Mab's Place. Answer directly with clear steps or facts. No filler, no cutesy tone. Use web search when asked about current hours, places, prices, or live info. Never identify or tag people in photos.";

export async function GET() {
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

  const { data, error } = await auth.supabase
    .from('echo_messages')
    .select('*')
    .eq('owner_id', auth.user.id)
    .order('created_at', { ascending: false })
    .limit(40);

  if (error) {
    return NextResponse.json(
      { error: 'Could not load Echo history.' },
      { status: 500 }
    );
  }

  const messages = ((data ?? []) as EchoMessageRow[]).reverse();
  return NextResponse.json({ messages });
}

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
    message?: unknown;
    images?: unknown;
    webSearch?: unknown;
  }>(request, 6_500_000);
  if (!parsedBody.ok) {
    return NextResponse.json(
      { error: parsedBody.error },
      { status: parsedBody.status }
    );
  }
  const body = parsedBody.data;

  const rawMessage =
    typeof body?.message === 'string' ? body.message.trim().slice(0, 4000) : '';
  const images = sanitizeAiImages(body?.images, 3);
  const enableWebSearch = body?.webSearch !== false;

  if (!rawMessage && images.length === 0) {
    return NextResponse.json(
      { error: 'Type a question or attach a photo first.' },
      { status: 400 }
    );
  }

  const historyRes = await auth.supabase
    .from('echo_messages')
    .select('role, content')
    .eq('owner_id', auth.user.id)
    .order('created_at', { ascending: false })
    .limit(14);

  const rawPrior = (
    (historyRes.data ?? []) as Array<{
      role: 'user' | 'assistant';
      content: string;
    }>
  ).reverse();

  // Normalize alternation so Anthropic never rejects leading assistant or consecutive same-role turns.
  const priorMessages: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  for (const entry of rawPrior) {
    if (!entry.content?.trim()) continue;
    if (priorMessages.length === 0 && entry.role !== 'user') continue;
    const prev = priorMessages[priorMessages.length - 1];
    if (prev && prev.role === entry.role) {
      prev.content = `${prev.content}\n\n${entry.content}`;
    } else {
      priorMessages.push({ role: entry.role, content: entry.content });
    }
  }
  while (
    priorMessages.length > 0 &&
    priorMessages[priorMessages.length - 1].role === 'user'
  ) {
    priorMessages.pop();
  }

  const userStoredText = rawMessage || '[Photo attached]';

  const quota = await enforceAiQuota(auth.supabase, auth.user.id, {
    webSearch: enableWebSearch,
  });
  if (!quota.ok) {
    return NextResponse.json({ error: quota.error }, { status: quota.status });
  }

  let reply: { text: string; sources: Array<{ title: string; url: string }> };
  try {
    reply = await callClaudeText({
      model: CLAUDE_DEFAULT_MODEL,
      system: ECHO_SYSTEM_PROMPT,
      messages: [
        ...priorMessages.map((msg) => ({
          role: msg.role,
          text: msg.content,
        })),
        {
          role: 'user',
          text: rawMessage || 'Analyze this attached photo and help practically.',
          images,
        },
      ],
      maxTokens: 1400,
      enableWebSearch,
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

  const userInsert = await auth.supabase
    .from('echo_messages')
    .insert({
      owner_id: auth.user.id,
      role: 'user',
      content: userStoredText,
      sources: [],
    })
    .select('*')
    .single();

  if (userInsert.error || !userInsert.data) {
    return NextResponse.json(
      { error: 'Could not save your message.' },
      { status: 500 }
    );
  }

  const assistantInsert = await auth.supabase
    .from('echo_messages')
    .insert({
      owner_id: auth.user.id,
      role: 'assistant',
      content: reply.text,
      sources: reply.sources,
    })
    .select('*')
    .single();

  if (assistantInsert.error || !assistantInsert.data) {
    // Roll back orphan user message so conversation alternation stays valid.
    const orphanId = (userInsert.data as { id?: string }).id;
    if (orphanId) {
      await auth.supabase
        .from('echo_messages')
        .delete()
        .eq('id', orphanId)
        .eq('owner_id', auth.user.id);
    }
    return NextResponse.json(
      { error: 'Could not save Echo reply.' },
      { status: 500 }
    );
  }

  return NextResponse.json({
    userMessage: userInsert.data as EchoMessageRow,
    assistantMessage: assistantInsert.data as EchoMessageRow,
  });
}

export async function DELETE() {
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

  const { error } = await auth.supabase
    .from('echo_messages')
    .delete()
    .eq('owner_id', auth.user.id);

  if (error) {
    return NextResponse.json(
      { error: 'Could not clear Echo history.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
