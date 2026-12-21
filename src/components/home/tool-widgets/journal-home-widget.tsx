'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowRight, BookHeart, Send, Sparkles } from '@/components/icons';
import { PrivatePhoto } from '@/components/tools/private-photo';
import { getLocalDateKey } from '@/lib/date';
import {
  useHomeRealtimeTable,
  type HomeRealtimePayload,
} from '@/components/home/home-realtime-context';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import type {
  HomeWidgetSize,
  JournalEntryRow,
  JournalReplyRow,
} from '@/lib/types/domain';

const MOODS = [
  'Cozy',
  'Grateful',
  'Silly',
  'Tired',
  'Proud',
  'Adventurous',
] as const;

const PROMPTS = [
  'What made you smile today?',
  'One tiny thing you want to remember about this week:',
  'Favorite thing Mabel did today:',
  'Something you appreciate about your partner right now:',
  'A meal, song, or show that hit the spot today:',
  'What would make tomorrow feel really good?',
] as const;

function getDailyPrompt(): string {
  const dayIndex = Math.floor(Date.now() / 86_400_000);
  return PROMPTS[Math.abs(dayIndex) % PROMPTS.length];
}

function sortEntries(entries: JournalEntryRow[]): JournalEntryRow[] {
  return [...entries].sort((a, b) => {
    const byDate = b.entry_date.localeCompare(a.entry_date);
    if (byDate !== 0) return byDate;
    return Date.parse(b.created_at) - Date.parse(a.created_at);
  });
}

function formatEntryDate(dateStr: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  if (!match) return dateStr;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  );
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export interface JournalHomeWidgetProps {
  size: HomeWidgetSize;
  currentUserId: string;
  profilesById: Record<string, string>;
  initialEntries: JournalEntryRow[];
  initialReplies: JournalReplyRow[];
}

export function JournalHomeWidget({
  size,
  currentUserId,
  profilesById,
  initialEntries,
  initialReplies,
}: JournalHomeWidgetProps) {
  const [entries, setEntries] = useState<JournalEntryRow[]>(() =>
    sortEntries(initialEntries)
  );
  const [replies, setReplies] = useState<JournalReplyRow[]>(initialReplies);
  const [quickText, setQuickText] = useState('');
  const [selectedMood, setSelectedMood] = useState<string>('Cozy');
  const [saving, setSaving] = useState(false);

  const dailyPrompt = useMemo(() => getDailyPrompt(), []);

  const handleRealtimeEntry = (payload: HomeRealtimePayload) => {
    if (payload.eventType === 'INSERT') {
      const row = payload.new as JournalEntryRow;
      setEntries((prev) =>
        prev.some((entry) => entry.id === row.id)
          ? prev
          : sortEntries([row, ...prev])
      );
    } else if (payload.eventType === 'UPDATE') {
      const row = payload.new as JournalEntryRow;
      setEntries((prev) =>
        sortEntries(prev.map((entry) => (entry.id === row.id ? row : entry)))
      );
    } else if (payload.eventType === 'DELETE') {
      const id = (payload.old as { id?: string }).id;
      if (id) setEntries((prev) => prev.filter((entry) => entry.id !== id));
    }
  };

  const handleRealtimeReply = (payload: HomeRealtimePayload) => {
    if (payload.eventType === 'INSERT') {
      const row = payload.new as JournalReplyRow;
      setReplies((prev) =>
        prev.some((reply) => reply.id === row.id) ? prev : [...prev, row]
      );
    } else if (payload.eventType === 'DELETE') {
      const id = (payload.old as { id?: string }).id;
      if (id) setReplies((prev) => prev.filter((reply) => reply.id !== id));
    }
  };

  const entriesMultiplexed = useHomeRealtimeTable(
    'journal_entries',
    handleRealtimeEntry
  );
  const repliesMultiplexed = useHomeRealtimeTable(
    'journal_replies',
    handleRealtimeReply
  );
  const isMultiplexed = entriesMultiplexed && repliesMultiplexed;

  useEffect(() => {
    if (isMultiplexed) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('mabs-home-journal-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'journal_entries' },
        (payload) => handleRealtimeEntry(payload as HomeRealtimePayload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'journal_replies' },
        (payload) => handleRealtimeReply(payload as HomeRealtimePayload)
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isMultiplexed]);

  const repliesByEntryId = useMemo(() => {
    const map = new Map<string, JournalReplyRow[]>();
    for (const reply of replies) {
      const group = map.get(reply.entry_id);
      if (group) group.push(reply);
      else map.set(reply.entry_id, [reply]);
    }
    return map;
  }, [replies]);

  async function handleQuickPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = quickText.trim();
    if (!trimmed) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    setSaving(true);
    try {
      const today = getLocalDateKey();
      const { data, error } = await supabase
        .from('journal_entries')
        .insert({
          title: '',
          body: trimmed,
          entry_date: today,
          mood: selectedMood,
          prompt: size === 'lg' ? dailyPrompt : null,
          photos: [],
          author_id: currentUserId || null,
        })
        .select('*')
        .single();

      if (!error && data) {
        const created = data as JournalEntryRow;
        setEntries((prev) =>
          prev.some((entry) => entry.id === created.id)
            ? prev
            : sortEntries([created, ...prev])
        );
        setQuickText('');
      }
    } finally {
      setSaving(false);
    }
  }

  const latest = entries[0] ?? null;

  if (size === 'sm') {
    return (
      <Link
        href="/tools/journal"
        className="vine-box-sm flex h-full min-h-[172px] min-w-0 flex-col justify-between rounded-3xl bg-surface p-3.5 shadow-xs transition hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
      >
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blush-soft text-ink">
              <BookHeart className="h-4 w-4" aria-hidden="true" />
            </span>
            <h3 className="truncate text-sm font-bold text-ink">Journal</h3>
          </div>
          {latest?.mood && (
            <span className="shrink-0 rounded-full bg-sage-soft px-2 py-0.5 text-[10px] font-semibold text-sage-ink">
              {latest.mood}
            </span>
          )}
        </div>

        {latest ? (
          <div className="mt-2.5 min-w-0">
            <p className="text-[10px] font-semibold text-ink-muted">
              {formatEntryDate(latest.entry_date)}
            </p>
            <p className="mt-0.5 line-clamp-3 text-xs leading-snug text-ink">
              {latest.title ? `${latest.title} — ` : ''}
              {latest.body}
            </p>
          </div>
        ) : (
          <div className="mt-2.5 rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-2.5 py-3 text-center">
            <p className="text-[11px] font-semibold text-ink-muted">
              Write today&apos;s entry
            </p>
          </div>
        )}
      </Link>
    );
  }

  const visibleEntries = size === 'lg' ? entries.slice(0, 3) : entries.slice(0, 1);

  return (
    <article className="vine-box flex h-full min-w-0 flex-col gap-3 rounded-3xl bg-surface p-4 shadow-xs sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-blush-soft text-ink">
            <BookHeart className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-base font-bold text-ink">
              Shared Journal
            </h3>
            <p className="truncate text-[11px] font-medium text-ink-muted">
              {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
            </p>
          </div>
        </div>

        <Link
          href="/tools/journal"
          className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold text-sage-ink transition hover:bg-sage-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
        >
          Open
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {size === 'lg' && (
        <div className="flex items-start gap-2 rounded-2xl bg-blush-soft/70 px-3 py-2.5">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-ink" aria-hidden="true" />
          <p className="text-xs font-medium text-ink">
            <span className="font-bold">Today&apos;s prompt:</span> {dailyPrompt}
          </p>
        </div>
      )}

      <form onSubmit={(event) => void handleQuickPost(event)} className="flex flex-col gap-2">
        <div className="flex gap-2">
          <input
            type="text"
            value={quickText}
            onChange={(event) => setQuickText(event.target.value)}
            aria-label="Quick journal note"
            placeholder="Write a quick journal note…"
            className="min-w-0 flex-1 rounded-full border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
          />
          <button
            type="submit"
            disabled={saving || !quickText.trim()}
            aria-label="Post journal note"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sage-ink text-white transition hover:opacity-90 disabled:opacity-50 dark:bg-sage dark:text-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {size === 'lg' && (
          <div className="flex flex-wrap gap-1.5">
            {MOODS.map((mood) => (
              <button
                key={mood}
                type="button"
                onClick={() => setSelectedMood(mood)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                  selectedMood === mood
                    ? 'bg-sage-soft text-sage-ink ring-1 ring-sage/40'
                    : 'bg-canvas text-ink-muted hover:bg-surface-muted'
                }`}
              >
                {mood}
              </button>
            ))}
          </div>
        )}
      </form>

      {visibleEntries.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border-subtle bg-canvas/60 px-3 py-4 text-center text-xs text-ink-muted">
          No journal entries yet — write your first memory above!
        </p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {visibleEntries.map((entry) => {
            const entryReplies = repliesByEntryId.get(entry.id) ?? [];
            const latestReply = entryReplies[entryReplies.length - 1] ?? null;
            const authorName =
              (entry.author_id && profilesById[entry.author_id]) || 'Household';
            const firstPhoto = entry.photos?.[0] ?? null;

            return (
              <li
                key={entry.id}
                className="flex flex-col gap-1.5 rounded-2xl border border-border-subtle bg-canvas/80 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold text-ink-muted">
                    <span className="truncate text-ink">{authorName}</span>
                    <span>·</span>
                    <span className="shrink-0">{formatEntryDate(entry.entry_date)}</span>
                  </div>
                  {entry.mood && (
                    <span className="shrink-0 rounded-full bg-sage-soft px-2 py-0.5 text-[10px] font-semibold text-sage-ink">
                      {entry.mood}
                    </span>
                  )}
                </div>

                <div className="flex items-start gap-2.5">
                  <div className="min-w-0 flex-1">
                    {entry.title && (
                      <p className="truncate text-sm font-bold text-ink">
                        {entry.title}
                      </p>
                    )}
                    <p className="line-clamp-3 text-xs leading-relaxed text-ink">
                      {entry.body}
                    </p>
                  </div>
                  {firstPhoto && (
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-surface-muted">
                      <PrivatePhoto
                        storageKey={firstPhoto.key}
                        alt={firstPhoto.fileName || 'Journal photo'}
                        className="h-full w-full object-cover"
                      />
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                  <span>
                    {entryReplies.length}{' '}
                    {entryReplies.length === 1 ? 'reply' : 'replies'}
                  </span>
                  {size === 'lg' && latestReply && (
                    <span className="truncate italic">
                      &ldquo;{latestReply.body}&rdquo;
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}
