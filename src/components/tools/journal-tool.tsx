'use client';

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  BookHeart,
  Camera,
  Pencil,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
  X,
} from '@/components/icons';
import { PrivatePhoto } from '@/components/tools/private-photo';
import { ToolBackHeader } from '@/components/tools/tool-back-header';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useDialogA11y } from '@/hooks/use-dialog-a11y';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import { getLocalDateKey } from '@/lib/date';
import {
  deleteStorageObject,
  fetchPresignedUrlsBatch,
  seedPresignedUrlCache,
  uploadHouseholdImage,
} from '@/lib/storage/client-upload';
import type {
  JournalEntryRow,
  JournalReplyRow,
  StoredPhotoRef,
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
];

export interface JournalToolProps {
  currentUserId: string;
  profilesById: Record<string, string>;
  initialEntries: JournalEntryRow[];
  initialReplies: JournalReplyRow[];
  initialMediaUrls?: Record<string, string>;
  initialHasMore?: boolean;
}

const JOURNAL_PAGE_SIZE = 15;

function sortEntriesList(list: JournalEntryRow[]): JournalEntryRow[] {
  return [...list].sort((a, b) => {
    const byDate = b.entry_date.localeCompare(a.entry_date);
    if (byDate !== 0) return byDate;
    return Date.parse(b.created_at) - Date.parse(a.created_at);
  });
}

export function JournalTool({
  currentUserId,
  profilesById,
  initialEntries,
  initialReplies,
  initialMediaUrls,
  initialHasMore = false,
}: JournalToolProps) {
  const [entries, setEntries] = useState<JournalEntryRow[]>(initialEntries);
  const [replies, setReplies] = useState<JournalReplyRow[]>(initialReplies);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    if (initialMediaUrls && Object.keys(initialMediaUrls).length > 0) {
      seedPresignedUrlCache(initialMediaUrls);
    }
  }, [initialMediaUrls]);
  const [search, setSearch] = useState('');
  const [authorFilter, setAuthorFilter] = useState<string>('all');

  const [composerOpen, setComposerOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [entryDate, setEntryDate] = useState(() => getLocalDateKey());
  const [mood, setMood] = useState<string>('Cozy');
  const [prompt, setPrompt] = useState<string | null>(null);
  const [promptIdx, setPromptIdx] = useState(0);
  const [photos, setPhotos] = useState<StoredPhotoRef[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replySubmitting, setReplySubmitting] = useState<Record<string, boolean>>({});
  const [lightboxKey, setLightboxKey] = useState<string | null>(null);
  const [pendingDeleteEntry, setPendingDeleteEntry] = useState<JournalEntryRow | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lightboxRef = useRef<HTMLDivElement>(null);

  useDialogA11y({
    open: Boolean(lightboxKey),
    onClose: () => setLightboxKey(null),
    containerRef: lightboxRef,
  });

  useEffect(() => {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('mabs-journal-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'journal_entries' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const row = payload.new as JournalEntryRow;
            setEntries((prev) =>
              prev.some((e) => e.id === row.id)
                ? prev
                : sortEntriesList([row, ...prev])
            );
          } else if (payload.eventType === 'UPDATE') {
            const row = payload.new as JournalEntryRow;
            setEntries((prev) =>
              sortEntriesList(prev.map((e) => (e.id === row.id ? row : e)))
            );
          } else if (payload.eventType === 'DELETE') {
            const id = (payload.old as { id?: string }).id;
            if (id) setEntries((prev) => prev.filter((e) => e.id !== id));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'journal_replies' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const row = payload.new as JournalReplyRow;
            setReplies((prev) =>
              prev.some((r) => r.id === row.id) ? prev : [...prev, row]
            );
          } else if (payload.eventType === 'DELETE') {
            const id = (payload.old as { id?: string }).id;
            if (id) setReplies((prev) => prev.filter((r) => r.id !== id));
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  const repliesByEntryId = useMemo(() => {
    const map = new Map<string, JournalReplyRow[]>();
    for (const r of replies) {
      const list = map.get(r.entry_id) ?? [];
      list.push(r);
      map.set(r.entry_id, list);
    }
    return map;
  }, [replies]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (authorFilter !== 'all' && entry.author_id !== authorFilter) return false;
      if (!q) return true;
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.body.toLowerCase().includes(q) ||
        (entry.mood ?? '').toLowerCase().includes(q)
      );
    });
  }, [entries, search, authorFilter]);

  function resetComposer() {
    setEditingId(null);
    setTitle('');
    setBody('');
    setEntryDate(getLocalDateKey());
    setMood('Cozy');
    setPrompt(null);
    setPhotos([]);
    setNotice(null);
  }

  function startEdit(entry: JournalEntryRow) {
    setEditingId(entry.id);
    setTitle(entry.title);
    setBody(entry.body);
    setEntryDate(entry.entry_date);
    setMood(entry.mood ?? 'Cozy');
    setPrompt(entry.prompt);
    setPhotos(Array.isArray(entry.photos) ? entry.photos : []);
    setComposerOpen(true);
  }

  async function handlePhotoPick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploading(true);
    setNotice(null);
    try {
      const uploaded = await uploadHouseholdImage(file);
      setPhotos((prev) => [
        ...prev,
        { key: uploaded.key, fileName: uploaded.fileName, mimeType: uploaded.mimeType },
      ]);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) {
      setNotice('Write a little note before saving.');
      return;
    }
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setNotice('Reconnect to save journal entries.');
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      if (editingId) {
        const { data, error } = await supabase
          .from('journal_entries')
          .update({
            title: title.trim(),
            body: body.trim(),
            entry_date: entryDate,
            mood,
            prompt,
            photos,
          })
          .eq('id', editingId)
          .select('*')
          .single();
        if (error || !data) throw error;
        const updated = data as JournalEntryRow;
        setEntries((prev) =>
          sortEntriesList(prev.map((x) => (x.id === updated.id ? updated : x)))
        );
      } else {
        const { data, error } = await supabase
          .from('journal_entries')
          .insert({
            title: title.trim(),
            body: body.trim(),
            entry_date: entryDate,
            mood,
            prompt,
            photos,
            author_id: currentUserId || null,
          })
          .select('*')
          .single();
        if (error || !data) throw error;
        const created = data as JournalEntryRow;
        setEntries((prev) =>
          prev.some((x) => x.id === created.id)
            ? prev
            : sortEntriesList([created, ...prev])
        );
      }
      resetComposer();
      setComposerOpen(false);
    } catch {
      setNotice("Couldn't save that entry right now.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteEntry(id: string) {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setNotice('Reconnect to delete journal entries.');
      return;
    }
    const target = entries.find((e) => e.id === id);
    const { error } = await supabase.from('journal_entries').delete().eq('id', id);
    if (error) {
      setNotice("Couldn't delete that entry right now.");
      return;
    }
    setEntries((prev) => prev.filter((e) => e.id !== id));
    if (target && Array.isArray(target.photos)) {
      for (const photo of target.photos) {
        if (photo?.key) void deleteStorageObject(photo.key);
      }
    }
  }

  async function handleAddReply(entryId: string, e: FormEvent) {
    e.preventDefault();
    if (replySubmitting[entryId]) return;
    const text = (replyDrafts[entryId] ?? '').trim();
    if (!text) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setNotice('Reconnect to post replies.');
      return;
    }
    setReplySubmitting((prev) => ({ ...prev, [entryId]: true }));
    setNotice(null);
    try {
      const { data, error } = await supabase
        .from('journal_replies')
        .insert({
          entry_id: entryId,
          body: text,
          author_id: currentUserId || null,
        })
        .select('*')
        .single();
      if (error || !data) {
        setNotice("Couldn't post that reply right now.");
        return;
      }
      const created = data as JournalReplyRow;
      setReplies((prev) =>
        prev.some((r) => r.id === created.id) ? prev : [...prev, created]
      );
      setReplyDrafts((prev) => ({ ...prev, [entryId]: '' }));
    } finally {
      setReplySubmitting((prev) => ({ ...prev, [entryId]: false }));
    }
  }

  async function handleLoadEarlierEntries() {
    if (loadingMore || !hasMore) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    setLoadingMore(true);
    try {
      const offset = entries.length;
      const { data, error } = await supabase
        .from('journal_entries')
        .select('*')
        .order('entry_date', { ascending: false })
        .order('created_at', { ascending: false })
        .range(offset, offset + JOURNAL_PAGE_SIZE - 1);
      if (error || !Array.isArray(data)) return;
      const nextEntries = data as JournalEntryRow[];
      setHasMore(nextEntries.length >= JOURNAL_PAGE_SIZE);
      if (nextEntries.length > 0) {
        const newIds = nextEntries.map((entry) => entry.id);
        const newPhotoKeys = nextEntries.flatMap((entry) =>
          Array.isArray(entry.photos)
            ? entry.photos.map((p) => p?.key).filter((k): k is string => Boolean(k))
            : []
        );
        if (newPhotoKeys.length > 0) {
          void fetchPresignedUrlsBatch(newPhotoKeys);
        }
        const { data: nextReplies } = await supabase
          .from('journal_replies')
          .select('*')
          .in('entry_id', newIds)
          .order('created_at', { ascending: true });
        setEntries((prev) => {
          const seen = new Set(prev.map((e) => e.id));
          return sortEntriesList([
            ...prev,
            ...nextEntries.filter((e) => !seen.has(e.id)),
          ]);
        });
        if (Array.isArray(nextReplies) && nextReplies.length > 0) {
          setReplies((prev) => {
            const seen = new Set(prev.map((r) => r.id));
            return [
              ...prev,
              ...(nextReplies as JournalReplyRow[]).filter((r) => !seen.has(r.id)),
            ];
          });
        }
      }
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ToolBackHeader
        title="Shared Journal"
        subtitle="Little memories, reflections & partner love notes"
        icon={<BookHeart className="h-6 w-6" aria-hidden="true" />}
        action={
          <button
            type="button"
            onClick={() => {
              if (composerOpen) {
                resetComposer();
                setComposerOpen(false);
              } else {
                setComposerOpen(true);
              }
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-sage-ink px-3.5 text-xs font-semibold text-white hover:opacity-90 dark:bg-sage dark:text-canvas"
          >
            {composerOpen ? (
              <>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Close
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                New Entry
              </>
            )}
          </button>
        }
      />

      {notice && (
        <p
          role="alert"
          className="rounded-2xl border border-blush bg-blush-soft px-3.5 py-2 text-xs font-medium text-ink"
        >
          {notice}
        </p>
      )}

      {composerOpen && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="vine-box flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-xs sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-ink">
              {editingId ? 'Edit entry' : 'Write a shared entry'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setPrompt(PROMPTS[promptIdx % PROMPTS.length]);
                setPromptIdx((i) => i + 1);
              }}
              className="inline-flex items-center gap-1 rounded-full bg-blush-soft px-3 py-1 text-[11px] font-semibold text-ink hover:opacity-90"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Cozy prompt
            </button>
          </div>

          {prompt && (
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-blush-soft/60 px-3 py-2 text-xs font-medium italic text-ink">
              <span>{prompt}</span>
              <button
                type="button"
                aria-label="Clear prompt"
                onClick={() => setPrompt(null)}
                className="text-ink-muted hover:text-ink"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title (optional)"
              aria-label="Journal entry title"
              className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink sm:col-span-2"
            />
            <input
              type="date"
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              aria-label="Journal entry date"
              className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {MOODS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMood(m)}
                className={`rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                  mood === m
                    ? 'border-sage bg-sage-soft text-sage-ink'
                    : 'border-border-subtle bg-canvas text-ink-muted hover:text-ink'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <textarea
            rows={4}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write whatever you want to remember together…"
            aria-label="Journal entry text"
            className="w-full resize-none rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-ink"
          />

          {photos.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {photos.map((photo) => (
                <div
                  key={photo.key}
                  className="relative h-16 w-16 overflow-hidden rounded-xl border border-border-subtle"
                >
                  <PrivatePhoto storageKey={photo.key} alt={photo.fileName} />
                  <button
                    type="button"
                    aria-label={`Remove ${photo.fileName}`}
                    onClick={() =>
                      setPhotos((prev) => prev.filter((p) => p.key !== photo.key))
                    }
                    className="absolute top-0.5 right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handlePhotoPick(e)}
                className="sr-only"
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-subtle bg-canvas px-3.5 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-60"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                {uploading ? 'Uploading…' : 'Add photo'}
              </button>
            </div>
            <button
              type="submit"
              disabled={saving || uploading}
              className="inline-flex h-9 items-center rounded-full bg-sage-ink px-5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 dark:bg-sage dark:text-canvas"
            >
              {saving ? 'Saving…' : editingId ? 'Save changes' : 'Post entry'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Author Filter */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search journal entries…"
            aria-label="Search journal"
            className="w-full rounded-full border border-border-subtle bg-surface py-2 pr-3 pl-9 text-sm text-ink"
          />
        </div>
        <button
          type="button"
          onClick={() => setAuthorFilter('all')}
          className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
            authorFilter === 'all'
              ? 'border-sage bg-sage-soft text-sage-ink'
              : 'border-border-subtle bg-surface text-ink-muted'
          }`}
        >
          All
        </button>
        {Object.entries(profilesById).map(([id, name]) => (
          <button
            key={id}
            type="button"
            onClick={() => setAuthorFilter(id)}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
              authorFilter === id
                ? 'border-sage bg-sage-soft text-sage-ink'
                : 'border-border-subtle bg-surface text-ink-muted'
            }`}
          >
            {name}
          </button>
        ))}
      </div>

      {/* Entries */}
      {filteredEntries.length === 0 ? (
        <div className="vine-box flex flex-col items-center rounded-3xl bg-surface p-8 text-center">
          <MabelIllustration mood="loaf" size={96} label="Mabel waiting for a journal note" />
          <p className="mt-2 text-sm font-bold text-ink">No journal entries yet</p>
          <p className="mt-1 text-xs text-ink-muted">
            Tap &ldquo;New Entry&rdquo; to start your shared scrapbook!
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {filteredEntries.map((entry) => {
            const authorName =
              (entry.author_id && profilesById[entry.author_id]) || 'Household';
            const entryReplies = repliesByEntryId.get(entry.id) ?? [];
            const entryPhotos = Array.isArray(entry.photos) ? entry.photos : [];

            return (
              <article
                key={entry.id}
                className="mabs-feed-card vine-box flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-xs sm:p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-ink-muted">
                      <span className="rounded-full bg-sage-soft px-2 py-0.5 text-sage-ink">
                        {authorName}
                      </span>
                      <span>{entry.entry_date}</span>
                      {entry.mood && (
                        <span className="rounded-full bg-blush-soft px-2 py-0.5 text-ink">
                          {entry.mood}
                        </span>
                      )}
                    </div>
                    {entry.title && (
                      <h2 className="mt-1.5 text-base font-bold text-ink sm:text-lg">
                        {entry.title}
                      </h2>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => startEdit(entry)}
                      aria-label={`Edit entry ${entry.title || entry.entry_date}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface-muted text-ink"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDeleteEntry(entry)}
                      aria-label={`Delete entry ${entry.title || entry.entry_date}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-blush-soft text-ink"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {entry.prompt && (
                  <p className="rounded-xl bg-canvas px-3 py-1.5 text-xs italic text-ink-muted">
                    Prompt: {entry.prompt}
                  </p>
                )}

                <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">
                  {entry.body}
                </p>

                {entryPhotos.length > 0 && (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {entryPhotos.map((photo) => (
                      <button
                        key={photo.key}
                        type="button"
                        onClick={() => setLightboxKey(photo.key)}
                        className="aspect-square overflow-hidden rounded-2xl border border-border-subtle"
                      >
                        <PrivatePhoto
                          storageKey={photo.key}
                          initialUrl={initialMediaUrls?.[photo.key]}
                          alt={photo.fileName}
                        />
                      </button>
                    ))}
                  </div>
                )}

                {/* Partner replies */}
                <div className="border-t border-border-subtle pt-3">
                  {entryReplies.length > 0 && (
                    <ul className="mb-2 flex flex-col gap-1.5">
                      {entryReplies.map((r) => (
                        <li
                          key={r.id}
                          className="rounded-2xl bg-canvas px-3 py-1.5 text-xs text-ink"
                        >
                          <span className="font-bold text-sage-ink">
                            {(r.author_id && profilesById[r.author_id]) || 'Partner'}:{' '}
                          </span>
                          {r.body}
                        </li>
                      ))}
                    </ul>
                  )}
                  <form
                    onSubmit={(e) => void handleAddReply(entry.id, e)}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      value={replyDrafts[entry.id] ?? ''}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({
                          ...prev,
                          [entry.id]: e.target.value,
                        }))
                      }
                      placeholder="Leave a little note…"
                      aria-label={`Reply to ${entry.title || entry.entry_date}`}
                      className="min-w-0 flex-1 rounded-full border border-border-subtle bg-canvas px-3 py-1.5 text-xs text-ink"
                    />
                    <button
                      type="submit"
                      aria-label="Send reply"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sage-soft text-sage-ink"
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </form>
                </div>
              </article>
            );
          })}
          {hasMore && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void handleLoadEarlierEntries()}
                className="min-h-10 rounded-full border border-border-subtle bg-surface px-5 text-xs font-semibold text-ink transition hover:bg-surface-muted disabled:opacity-60"
              >
                {loadingMore ? 'Loading…' : 'Load earlier entries'}
              </button>
            </div>
          )}
        </div>
      )}

      {lightboxKey && (
        <div
          ref={lightboxRef}
          role="dialog"
          aria-modal="true"
          aria-label="Journal photo preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))]"
          onClick={() => setLightboxKey(null)}
        >
          <button
            type="button"
            aria-label="Close photo"
            onClick={() => setLightboxKey(null)}
            className="absolute top-[calc(1rem+env(safe-area-inset-top))] right-4 inline-flex h-10 w-10 items-center justify-center rounded-full bg-surface text-ink"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          <div className="max-h-[85dvh] max-w-[92vw] overflow-hidden rounded-2xl">
            <PrivatePhoto
              storageKey={lightboxKey}
              alt="Journal attachment"
              className="max-h-[85dvh] max-w-[92vw] object-contain"
            />
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDeleteEntry)}
        title={`Delete "${pendingDeleteEntry?.title || pendingDeleteEntry?.entry_date || 'entry'}"?`}
        description="This permanently removes the journal entry and any attached photos."
        confirmLabel="Delete"
        tone="danger"
        onConfirm={() => {
          const target = pendingDeleteEntry;
          setPendingDeleteEntry(null);
          if (target) void handleDeleteEntry(target.id);
        }}
        onCancel={() => setPendingDeleteEntry(null)}
      />
    </div>
  );
}
