'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowRight, NotebookPen, Send } from '@/components/icons';
import { WidgetTitle } from '@/components/home/widget-title';
import { useLayoutStyle } from '@/components/layout/authenticated-shell';
import { PrivatePhoto } from '@/components/tools/private-photo';
import { getLocalDateKey } from '@/lib/date';
import {
  useHomeRealtimeTable,
  type HomeRealtimePayload,
} from '@/components/home/home-realtime-context';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import { stripJournalMarkdown } from '@/lib/tools/journal-markdown';
import type {
  HomeWidgetSize,
  JournalEntryRow,
  JournalReplyRow,
} from '@/lib/types/domain';

function sortEntries(entries: JournalEntryRow[]): JournalEntryRow[] {
  return [...entries].sort((a, b) => {
    const byDate = b.entry_date.localeCompare(a.entry_date);
    if (byDate !== 0) return byDate;
    return Date.parse(b.created_at) - Date.parse(a.created_at);
  });
}

const ENTRY_DATE_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

function formatEntryDate(dateStr: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  if (!match) return dateStr;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  );
  return ENTRY_DATE_FORMATTER.format(date);
}

export interface JournalHomeWidgetProps {
  size: HomeWidgetSize;
  currentUserId: string;
  profilesById: Record<string, string>;
  initialEntries: JournalEntryRow[];
  initialReplies: JournalReplyRow[];
  serverLoaded?: boolean;
}

export function JournalHomeWidget({
  size,
  currentUserId,
  profilesById,
  initialEntries,
  initialReplies,
  serverLoaded = true,
}: JournalHomeWidgetProps) {
  const [entries, setEntries] = useState<JournalEntryRow[]>(() =>
    sortEntries(initialEntries)
  );
  const [replies, setReplies] = useState<JournalReplyRow[]>(initialReplies);
  const [quickText, setQuickText] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (serverLoaded) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    let cancelled = false;
    void (async () => {
      try {
        const [eRes, rRes] = await Promise.all([
          supabase
            .from('journal_entries')
            .select('*')
            .order('entry_date', { ascending: false })
            .order('created_at', { ascending: false })
            .limit(10),
          supabase
            .from('journal_replies')
            .select('*')
            .order('created_at', { ascending: true })
            .limit(30),
        ]);
        if (!cancelled) {
          if (!eRes.error && Array.isArray(eRes.data)) {
            setEntries(sortEntries(eRes.data as JournalEntryRow[]));
          }
          if (!rRes.error && Array.isArray(rRes.data)) {
            setReplies(rRes.data as JournalReplyRow[]);
          }
        }
      } catch {
        // Ignore offline/transient error.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [serverLoaded]);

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
          mood: null,
          prompt: null,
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

  const { layoutStyle } = useLayoutStyle();
  const isBento = layoutStyle === 'bento';
  const latest = entries[0] ?? null;

  if (size === 'xs') {
    return (
      <Link
        href="/tools/journal"
        className="vine-box-sm flex h-full min-h-[92px] min-w-0 flex-col justify-between rounded-3xl bg-surface p-2.5 shadow-xs transition hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-blush-soft text-ink">
            <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <WidgetTitle as="h3" className="text-xs font-bold text-ink">
            Journal
          </WidgetTitle>
        </div>
        <p className="mt-1 truncate text-[11px] text-ink-muted">
          {latest
            ? latest.title || stripJournalMarkdown(latest.body)
            : 'No entries yet.'}
        </p>
      </Link>
    );
  }

  if (size === 'sm') {
    return (
      <Link
        href="/tools/journal"
        className={`vine-box-sm flex h-full min-w-0 flex-col justify-between rounded-3xl bg-surface shadow-xs transition hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
          isBento ? 'min-h-[138px] p-2.5' : 'min-h-[172px] p-3.5'
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blush-soft text-ink">
            <NotebookPen className="h-4 w-4" aria-hidden="true" />
          </span>
          <WidgetTitle as="h3" className="text-sm font-bold text-ink">
            Journal
          </WidgetTitle>
        </div>

        {latest ? (
          <div className="mt-2.5 min-w-0">
            <p className="text-[10px] font-semibold text-ink-muted">
              {formatEntryDate(latest.entry_date)}
            </p>
            <p className="mt-0.5 line-clamp-3 text-xs leading-snug text-ink">
              {latest.title ? `${latest.title} — ` : ''}
              {stripJournalMarkdown(latest.body)}
            </p>
          </div>
        ) : (
          <div className="mt-2.5 rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-2.5 py-3 text-center">
            <p className="text-[11px] font-semibold text-ink-muted">
              No entries yet.
            </p>
          </div>
        )}
      </Link>
    );
  }

  const isTall = size === 'tall';
  const visibleEntries =
    size === 'lg' || isTall ? entries.slice(0, 3) : entries.slice(0, 1);

  return (
    <article
      className={`flex h-full min-w-0 flex-col rounded-3xl bg-surface shadow-xs ${
        isTall
          ? 'vine-box-sm min-h-[260px] gap-2 p-2.5'
          : isBento
            ? 'vine-box gap-2 p-3'
            : 'vine-box gap-3 p-4 sm:p-5'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span
            className={`flex shrink-0 items-center justify-center bg-blush-soft text-ink ${
              isTall ? 'h-7 w-7 rounded-xl' : 'h-9 w-9 rounded-2xl'
            }`}
          >
            <NotebookPen className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <WidgetTitle
              as="h3"
              className={`font-bold text-ink ${
                isTall ? 'text-sm' : 'text-base'
              }`}
            >
              {isTall ? 'Journal' : 'Shared Journal'}
            </WidgetTitle>
            {!isTall && (
              <p className="truncate text-[11px] font-medium text-ink-muted">
                {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
              </p>
            )}
          </div>
        </div>

        <Link
          href="/tools/journal"
          className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-sage-ink transition hover:bg-sage-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
        >
          Open
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      <form
        onSubmit={(event) => void handleQuickPost(event)}
        className={isTall ? 'flex gap-1.5' : 'flex gap-2'}
      >
        <input
          type="text"
          value={quickText}
          onChange={(event) => setQuickText(event.target.value)}
          aria-label="Quick journal note"
          placeholder="Write an entry…"
          className={`min-w-0 flex-1 rounded-full border border-border-subtle bg-canvas text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40 ${
            isTall ? 'h-8 px-2.5 text-xs' : 'px-3.5 py-2 text-sm'
          }`}
        />
        <button
          type="submit"
          disabled={saving || !quickText.trim()}
          aria-label="Post journal note"
          className={`inline-flex shrink-0 items-center justify-center rounded-full bg-sage-ink text-white transition hover:opacity-90 disabled:opacity-50 dark:bg-sage dark:text-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
            isTall ? 'h-8 w-8' : 'h-10 w-10'
          }`}
        >
          <Send className={isTall ? 'h-3.5 w-3.5' : 'h-4 w-4'} aria-hidden="true" />
        </button>
      </form>

      {visibleEntries.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border-subtle bg-canvas/60 px-3 py-4 text-center text-xs text-ink-muted">
          No entries yet.
        </p>
      ) : (
        <ul className={`flex flex-col ${isTall ? 'gap-1.5' : 'gap-2.5'}`}>
          {visibleEntries.map((entry) => {
            const entryReplies = repliesByEntryId.get(entry.id) ?? [];
            const latestReply = entryReplies[entryReplies.length - 1] ?? null;
            const authorName =
              (entry.author_id && profilesById[entry.author_id]) || 'Household';
            const firstPhoto = entry.photos?.[0] ?? null;

            return (
              <li
                key={entry.id}
                className={`flex flex-col gap-1 rounded-2xl border border-border-subtle bg-canvas/80 ${
                  isTall ? 'p-2' : 'gap-1.5 p-3'
                }`}
              >
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted">
                  <span className="truncate text-ink">{authorName}</span>
                  <span>·</span>
                  <span className="shrink-0">{formatEntryDate(entry.entry_date)}</span>
                </div>

                <div className="flex items-start gap-2.5">
                  <div className="min-w-0 flex-1">
                    {entry.title && (
                      <p className="truncate text-sm font-bold text-ink">
                        {entry.title}
                      </p>
                    )}
                    <p className="line-clamp-3 text-xs leading-relaxed text-ink">
                      {stripJournalMarkdown(entry.body)}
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
