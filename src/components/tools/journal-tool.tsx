'use client';

import {
  Fragment,
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  Camera,
  NotebookPen,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from '@/components/icons';
import { useHouseholdProfiles } from '@/components/layout/authenticated-shell';
import { ProfileAvatar } from '@/components/profile/profile-avatar';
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
import {
  applyJournalFormat,
  countJournalWords,
  parseJournalBlocks,
  type JournalFormatAction,
  type JournalInlineSpan,
} from '@/lib/tools/journal-markdown';
import type {
  JournalEntryRow,
  JournalReplyRow,
  StoredPhotoRef,
} from '@/lib/types/domain';

export interface JournalToolProps {
  currentUserId: string;
  profilesById: Record<string, string>;
  initialEntries: JournalEntryRow[];
  initialReplies: JournalReplyRow[];
  initialMediaUrls?: Record<string, string>;
  initialHasMore?: boolean;
}

const JOURNAL_PAGE_SIZE = 15;

const TOOLBAR_ACTIONS: ReadonlyArray<{
  action: JournalFormatAction;
  label: string;
  ariaLabel: string;
  className?: string;
}> = [
  { action: 'bold', label: 'B', ariaLabel: 'Bold', className: 'font-bold' },
  { action: 'italic', label: 'I', ariaLabel: 'Italic', className: 'italic font-serif' },
  { action: 'heading', label: 'H', ariaLabel: 'Heading', className: 'font-bold' },
  { action: 'bullet', label: '• List', ariaLabel: 'Bullet list' },
  { action: 'checklist', label: '☐ Check', ariaLabel: 'Checklist item' },
  { action: 'quote', label: '❝ Quote', ariaLabel: 'Block quote' },
  { action: 'divider', label: '— Rule', ariaLabel: 'Horizontal rule' },
];

function sortEntriesList(list: JournalEntryRow[]): JournalEntryRow[] {
  return [...list].sort((a, b) => {
    const byDate = b.entry_date.localeCompare(a.entry_date);
    if (byDate !== 0) return byDate;
    return Date.parse(b.created_at) - Date.parse(a.created_at);
  });
}

function renderInlineSpans(spans: JournalInlineSpan[]) {
  return spans.map((span, idx) => {
    if (span.type === 'bold') {
      return (
        <strong key={idx} className="font-bold text-ink">
          {span.value}
        </strong>
      );
    }
    if (span.type === 'italic') {
      return (
        <em key={idx} className="italic">
          {span.value}
        </em>
      );
    }
    if (span.type === 'code') {
      return (
        <code
          key={idx}
          className="rounded bg-surface-muted px-1 py-0.5 font-mono text-[0.88em] text-ink"
        >
          {span.value}
        </code>
      );
    }
    return <Fragment key={idx}>{span.value}</Fragment>;
  });
}

const JournalMarkdownBody = memo(function JournalMarkdownBody({
  text,
}: {
  text: string;
}) {
  const blocks = useMemo(() => parseJournalBlocks(text), [text]);
  if (blocks.length === 0) return null;

  return (
    <div className="flex flex-col gap-2.5 text-sm leading-relaxed text-ink">
      {blocks.map((block, idx) => {
        if (block.type === 'divider') {
          return <hr key={idx} className="my-1 border-t border-border-subtle" />;
        }
        if (block.type === 'heading') {
          if (block.level === 1) {
            return (
              <h3 key={idx} className="text-lg font-bold tracking-tight text-ink">
                {renderInlineSpans(block.content)}
              </h3>
            );
          }
          if (block.level === 2) {
            return (
              <h4 key={idx} className="text-base font-bold tracking-tight text-ink">
                {renderInlineSpans(block.content)}
              </h4>
            );
          }
          return (
            <h5 key={idx} className="text-sm font-bold text-ink">
              {renderInlineSpans(block.content)}
            </h5>
          );
        }
        if (block.type === 'quote') {
          return (
            <blockquote
              key={idx}
              className="border-l-2 border-sage pl-3 text-ink-muted italic"
            >
              {renderInlineSpans(block.content)}
            </blockquote>
          );
        }
        if (block.type === 'bullet_list') {
          return (
            <ul key={idx} className="list-disc space-y-1 pl-5">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>{renderInlineSpans(item)}</li>
              ))}
            </ul>
          );
        }
        if (block.type === 'checklist') {
          return (
            <ul key={idx} className="space-y-1">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} className="flex items-start gap-2">
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] font-bold ${
                      item.checked
                        ? 'border-sage bg-sage-soft text-sage-ink'
                        : 'border-border-control bg-canvas text-transparent'
                    }`}
                  >
                    ✓
                  </span>
                  <span className={item.checked ? 'line-through text-ink-muted' : ''}>
                    {renderInlineSpans(item.content)}
                  </span>
                </li>
              ))}
            </ul>
          );
        }
        return <p key={idx}>{renderInlineSpans(block.content)}</p>;
      })}
    </div>
  );
});

export function JournalTool({
  currentUserId,
  profilesById,
  initialEntries,
  initialReplies,
  initialMediaUrls,
  initialHasMore = false,
}: JournalToolProps) {
  const householdProfiles = useHouseholdProfiles();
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
  const [editorMode, setEditorMode] = useState<'write' | 'preview'>('write');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [entryDate, setEntryDate] = useState(() => getLocalDateKey());
  const [photos, setPhotos] = useState<StoredPhotoRef[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replySubmitting, setReplySubmitting] = useState<Record<string, boolean>>({});
  const [lightboxKey, setLightboxKey] = useState<string | null>(null);
  const [pendingDeleteEntry, setPendingDeleteEntry] = useState<JournalEntryRow | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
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
        entry.body.toLowerCase().includes(q)
      );
    });
  }, [entries, search, authorFilter]);

  const composerWordCount = useMemo(() => countJournalWords(body), [body]);

  function resetComposer() {
    setEditingId(null);
    setEditorMode('write');
    setTitle('');
    setBody('');
    setEntryDate(getLocalDateKey());
    setPhotos([]);
    setNotice(null);
  }

  function startEdit(entry: JournalEntryRow) {
    setEditingId(entry.id);
    setEditorMode('write');
    setTitle(entry.title);
    setBody(entry.body);
    setEntryDate(entry.entry_date);
    setPhotos(Array.isArray(entry.photos) ? entry.photos : []);
    setComposerOpen(true);
    setNotice(null);
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function handleFormat(action: JournalFormatAction) {
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? body.length;
    const end = textarea?.selectionEnd ?? body.length;
    const next = applyJournalFormat(body, start, end, action);
    setEditorMode('write');
    setBody(next.text);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(next.selectionStart, next.selectionEnd);
      }
    });
  }

  function handleEditorKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!(event.metaKey || event.ctrlKey)) return;
    const key = event.key.toLowerCase();
    if (key === 'b') {
      event.preventDefault();
      handleFormat('bold');
    } else if (key === 'i') {
      event.preventDefault();
      handleFormat('italic');
    }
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
    if (!title.trim() && !body.trim()) {
      setNotice('Add a title or text before saving.');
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
            mood: null,
            prompt: null,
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
            mood: null,
            prompt: null,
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
        subtitle="Shared word processor & notes"
        icon={<NotebookPen className="h-6 w-6" aria-hidden="true" />}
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
          className="vine-box flex flex-col overflow-hidden rounded-3xl bg-surface shadow-xs"
        >
          {/* Document Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle px-4 py-3 sm:px-5">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Untitled"
              aria-label="Journal entry title"
              className="min-w-0 flex-1 bg-transparent text-lg font-bold tracking-tight text-ink placeholder:text-ink-muted/60 focus-visible:outline-none sm:text-xl"
            />
            <div className="flex shrink-0 items-center gap-2">
              <span className="text-[11px] font-medium text-ink-muted tabular-nums">
                {composerWordCount} {composerWordCount === 1 ? 'word' : 'words'}
              </span>
              <input
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                aria-label="Journal entry date"
                className="rounded-lg border border-border-subtle bg-canvas px-2 py-1 text-xs font-medium text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
              />
            </div>
          </div>

          {/* Formatting Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle bg-canvas/70 px-3 py-2 sm:px-4">
            <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="Text formatting">
              {TOOLBAR_ACTIONS.map((item) => (
                <button
                  key={item.action}
                  type="button"
                  aria-label={item.ariaLabel}
                  onClick={() => handleFormat(item.action)}
                  className={`inline-flex h-7 items-center justify-center rounded-lg border border-border-subtle bg-surface px-2 text-[11px] text-ink transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                    item.className ?? 'font-semibold'
                  }`}
                >
                  {item.label}
                </button>
              ))}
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
                aria-label="Insert photo"
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-border-subtle bg-surface px-2 text-[11px] font-semibold text-ink transition hover:bg-surface-muted disabled:opacity-60"
              >
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                {uploading ? 'Uploading…' : 'Photo'}
              </button>
            </div>

            <div className="inline-flex items-center rounded-lg border border-border-subtle bg-surface p-0.5">
              <button
                type="button"
                aria-pressed={editorMode === 'write'}
                onClick={() => setEditorMode('write')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  editorMode === 'write'
                    ? 'bg-sage-soft text-sage-ink'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                Write
              </button>
              <button
                type="button"
                aria-pressed={editorMode === 'preview'}
                onClick={() => setEditorMode('preview')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  editorMode === 'preview'
                    ? 'bg-sage-soft text-sage-ink'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                Preview
              </button>
            </div>
          </div>

          {/* Writing Page */}
          <div className="px-4 py-3 sm:px-5 sm:py-4">
            {editorMode === 'write' ? (
              <textarea
                ref={textareaRef}
                rows={8}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                onKeyDown={handleEditorKeyDown}
                placeholder="Write here…"
                aria-label="Journal entry text"
                className="w-full resize-y bg-transparent text-sm leading-7 text-ink placeholder:text-ink-muted/60 focus-visible:outline-none sm:text-[15px]"
              />
            ) : (
              <div className="min-h-[224px] py-1">
                {body.trim() ? (
                  <JournalMarkdownBody text={body} />
                ) : (
                  <p className="text-sm text-ink-muted">Nothing to preview yet.</p>
                )}
              </div>
            )}

            {photos.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2 border-t border-border-subtle pt-3">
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
          </div>

          {/* Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle bg-canvas/50 px-4 py-2.5 sm:px-5">
            <span className="text-[11px] text-ink-muted">
              {editingId
                ? 'Editing shared entry'
                : 'Shared entry — either partner can co-edit'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  resetComposer();
                  setComposerOpen(false);
                }}
                className="inline-flex h-8 items-center rounded-full border border-border-subtle bg-surface px-3.5 text-xs font-semibold text-ink-muted hover:text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || uploading}
                className="inline-flex h-8 items-center rounded-full bg-sage-ink px-4 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 dark:bg-sage dark:text-canvas"
              >
                {saving ? 'Saving…' : editingId ? 'Save changes' : 'Save entry'}
              </button>
            </div>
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
            placeholder="Search entries…"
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
          <MabelIllustration mood="loaf" size={88} label="Mabel illustration" />
          <p className="mt-2 text-sm font-bold text-ink">
            {search.trim() || authorFilter !== 'all'
              ? 'No matching entries'
              : 'No entries yet'}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            {search.trim() || authorFilter !== 'all'
              ? 'Try clearing your search or author filter.'
              : 'Start a new entry to write together.'}
          </p>
          {(search.trim() || authorFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setAuthorFilter('all');
              }}
              className="mt-3 rounded-full border border-border-subtle bg-canvas px-4 py-1.5 text-xs font-semibold text-sage-ink hover:bg-sage-soft"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {filteredEntries.map((entry) => {
            const authorName =
              (entry.author_id && profilesById[entry.author_id]) || 'Household';
            const entryPersonKey = entry.author_id
              ? householdProfiles.userIdToPersonKey[entry.author_id] ?? null
              : null;
            const entryReplies = repliesByEntryId.get(entry.id) ?? [];
            const entryPhotos = Array.isArray(entry.photos) ? entry.photos : [];
            const wordCount = countJournalWords(entry.body);

            return (
              <article
                key={entry.id}
                className="mabs-feed-card vine-box flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-xs sm:p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-ink-muted">
                      {entryPersonKey && (
                        <ProfileAvatar
                          personKey={entryPersonKey}
                          profile={householdProfiles.profiles[entryPersonKey]}
                          size="xs"
                          href={`/profile/${entryPersonKey}`}
                        />
                      )}
                      <span className="rounded-full bg-sage-soft px-2 py-0.5 text-sage-ink">
                        {authorName}
                      </span>
                      <span>{entry.entry_date}</span>
                      <span>·</span>
                      <span className="tabular-nums">
                        {wordCount} {wordCount === 1 ? 'word' : 'words'}
                      </span>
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
                      aria-label={`Co-edit entry ${entry.title || entry.entry_date}`}
                      className="inline-flex h-8 items-center gap-1 rounded-full bg-surface-muted px-2.5 text-[11px] font-semibold text-ink hover:opacity-85"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Co-edit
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

                <JournalMarkdownBody text={entry.body} />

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

                {/* Replies */}
                <div className="border-t border-border-subtle pt-3">
                  {entryReplies.length > 0 && (
                    <ul className="mb-2 flex flex-col gap-1.5">
                      {entryReplies.map((r) => {
                        const replyPersonKey = r.author_id
                          ? householdProfiles.userIdToPersonKey[r.author_id] ?? null
                          : null;
                        return (
                          <li
                            key={r.id}
                            className="flex items-start gap-2 rounded-xl bg-canvas px-3 py-1.5 text-xs text-ink"
                          >
                            {replyPersonKey && (
                              <ProfileAvatar
                                personKey={replyPersonKey}
                                profile={
                                  householdProfiles.profiles[replyPersonKey]
                                }
                                size="xs"
                                href={`/profile/${replyPersonKey}`}
                              />
                            )}
                            <span className="min-w-0 flex-1">
                              <span className="font-bold text-sage-ink">
                                {(r.author_id && profilesById[r.author_id]) || 'Partner'}:{' '}
                              </span>
                              {r.body}
                            </span>
                          </li>
                        );
                      })}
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
                      placeholder="Write a reply…"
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
        </div>
      )}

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

      {lightboxKey && (
        <div
          ref={lightboxRef}
          role="dialog"
          aria-modal="true"
          aria-label="Journal photo preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightboxKey(null);
          }}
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
