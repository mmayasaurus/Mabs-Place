'use client';

import { memo, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Check, Pencil, Pin, Plus, Trash2, X } from '@/components/icons';
import { WidgetTitle } from '@/components/home/widget-title';
import {
  useHouseholdProfiles,
  useLayoutStyle,
} from '@/components/layout/authenticated-shell';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import { ProfileAvatar } from '@/components/profile/profile-avatar';
import {
  useHomeRealtimeTable,
  type HomeRealtimePayload,
} from '@/components/home/home-realtime-context';
import { useDialogA11y } from '@/hooks/use-dialog-a11y';
import {
  createClientUuid,
  formatShortTimestamp,
  tryCreateBrowserSupabaseClient,
} from '@/lib/home/client-utils';
import {
  mergeByUpdatedAt,
  readCache,
  writeCache,
} from '@/lib/offline/sync-engine';
import type { BulletinNoteRow, HomeWidgetSize } from '@/lib/types/domain';

export interface BulletinBoardProps {
  initialNotes: BulletinNoteRow[];
  currentUserId: string;
  profilesById: Record<string, string>;
  serverLoaded?: boolean;
  size?: HomeWidgetSize;
}

const NOTE_COLORS = [
  {
    key: 'cream',
    label: 'Cream',
    card: 'border-border-subtle bg-surface-muted/85 text-ink',
    swatch: 'bg-[#F2EDE4] border-[#C9BFAF]',
  },
  {
    key: 'sage',
    label: 'Sage',
    card: 'border-sage/35 bg-sage-soft/85 text-ink',
    swatch: 'bg-[#CBDCD7] border-[#5F8575]',
  },
  {
    key: 'blush',
    label: 'Blush',
    card: 'border-blush/50 bg-blush-soft/90 text-ink',
    swatch: 'bg-[#FCE5EA] border-[#E08A9D]',
  },
  {
    key: 'olive',
    label: 'Olive',
    card: 'border-olive/45 bg-olive/15 text-ink dark:bg-olive/20',
    swatch: 'bg-[#DCE3A6] border-[#8A9632]',
  },
  {
    key: 'butter',
    label: 'Butter',
    card: 'border-[#E6CE82] bg-[#FDF3D1] text-[#3A3540] dark:border-[#7A6830] dark:bg-[#3E3520] dark:text-[#F5F1F7]',
    swatch: 'bg-[#FDF3D1] border-[#D6B95E]',
  },
] as const;

type NoteColorKey = (typeof NOTE_COLORS)[number]['key'];

function getNoteColorStyle(color: string) {
  return NOTE_COLORS.find((entry) => entry.key === color) ?? NOTE_COLORS[0];
}

function sortNotes(notes: BulletinNoteRow[]): BulletinNoteRow[] {
  return [...notes].sort((a, b) => {
    if (a.is_pinned !== b.is_pinned) {
      return a.is_pinned ? -1 : 1;
    }
    return Date.parse(b.updated_at) - Date.parse(a.updated_at);
  });
}

function persistNotes(next: BulletinNoteRow[]) {
  void writeCache('bulletin_notes', next).catch(() => {});
}

export const BulletinBoard = memo(function BulletinBoard({
  initialNotes,
  currentUserId,
  profilesById,
  serverLoaded = true,
  size = 'lg',
}: BulletinBoardProps) {
  const householdProfiles = useHouseholdProfiles();
  const [notes, setNotes] = useState<BulletinNoteRow[]>(() =>
    sortNotes(initialNotes)
  );
  const notesRef = useRef<BulletinNoteRow[]>(notes);
  notesRef.current = notes;
  const mutatedRef = useRef(false);
  const [isComposing, setIsComposing] = useState(false);
  const [showAllMedium, setShowAllMedium] = useState(false);
  const [smallModalOpen, setSmallModalOpen] = useState(false);
  const smallModalRef = useRef<HTMLDivElement>(null);
  const composeModalRef = useRef<HTMLDivElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [color, setColor] = useState<NoteColorKey>('cream');
  const [isPinned, setIsPinned] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const sortedNotes = useMemo(() => sortNotes(notes), [notes]);

  const isCompactSize = size === 'xs' || size === 'sm' || size === 'tall';

  useDialogA11y({
    open: smallModalOpen,
    onClose: () => setSmallModalOpen(false),
    containerRef: smallModalRef,
  });

  useDialogA11y({
    open: isComposing && isCompactSize,
    onClose: resetForm,
    containerRef: composeModalRef,
  });

  useEffect(() => {
    let active = true;

    if (serverLoaded) {
      if (!mutatedRef.current) {
        persistNotes(notesRef.current);
      }
      return () => {
        active = false;
      };
    }

    readCache<BulletinNoteRow>('bulletin_notes')
      .then((cached) => {
        if (!active || mutatedRef.current) return;
        if (cached.length > 0) {
          const hydrated = sortNotes(cached);
          notesRef.current = hydrated;
          setNotes(hydrated);
        }
      })
      .catch(() => {});

    const supabase = tryCreateBrowserSupabaseClient();
    if (supabase) {
      void (async () => {
        try {
          const { data, error } = await supabase
            .from('bulletin_notes')
            .select('*')
            .order('is_pinned', { ascending: false })
            .order('updated_at', { ascending: false });
          if (!active || mutatedRef.current || error || !Array.isArray(data)) {
            return;
          }
          const fetched = sortNotes(data as BulletinNoteRow[]);
          notesRef.current = fetched;
          setNotes(fetched);
          persistNotes(fetched);
        } catch {
          // Ignore transient offline errors on self-hydration.
        }
      })();
    }

    return () => {
      active = false;
    };
  }, [serverLoaded]);

  const handleRealtimeNote = (payload: HomeRealtimePayload) => {
    mutatedRef.current = true;
    const prev = notesRef.current;
    let next: BulletinNoteRow[];
    if (payload.eventType === 'DELETE') {
      const deletedId = (payload.old as { id?: string } | null)?.id;
      if (!deletedId) return;
      next = prev.filter((note) => note.id !== deletedId);
    } else {
      const incoming = payload.new as BulletinNoteRow;
      if (!incoming?.id) return;
      next = sortNotes(mergeByUpdatedAt(prev, [incoming]));
    }
    notesRef.current = next;
    setNotes(next);
    persistNotes(next);
  };

  const isMultiplexed = useHomeRealtimeTable('bulletin_notes', handleRealtimeNote);

  useEffect(() => {
    if (isMultiplexed) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('home:bulletin_notes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bulletin_notes' },
        (payload) => handleRealtimeNote(payload as HomeRealtimePayload)
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isMultiplexed]);

  function resetForm() {
    setTitle('');
    setBody('');
    setColor('cream');
    setIsPinned(false);
    setEditingId(null);
    setIsComposing(false);
    setStatusError(null);
  }

  function openNewNote() {
    setTitle('');
    setBody('');
    setColor('butter');
    setIsPinned(false);
    setEditingId(null);
    setConfirmDeleteId(null);
    setStatusError(null);
    setIsComposing(true);
  }

  function openEditNote(note: BulletinNoteRow) {
    const matchedColor = getNoteColorStyle(note.color).key;
    setTitle(note.title);
    setBody(note.body);
    setColor(matchedColor);
    setIsPinned(note.is_pinned);
    setEditingId(note.id);
    setConfirmDeleteId(null);
    setStatusError(null);
    setIsComposing(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedBody = body.trim();
    if (!trimmedTitle && !trimmedBody) {
      setStatusError('Add a title or note before saving.');
      return;
    }

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setStatusError("Couldn't connect right now. Try again when online.");
      return;
    }

    setIsSaving(true);
    setStatusError(null);
    mutatedRef.current = true;
    const nowIso = new Date().toISOString();
    const previous = notesRef.current;

    try {
      if (editingId) {
        const existing = notesRef.current.find((note) => note.id === editingId);
        if (!existing) {
          resetForm();
          return;
        }
        const optimistic: BulletinNoteRow = {
          ...existing,
          title: trimmedTitle,
          body: trimmedBody,
          color,
          is_pinned: isPinned,
          updated_by: currentUserId || null,
          updated_at: nowIso,
        };
        const nextList = sortNotes(
          notesRef.current.map((note) => (note.id === editingId ? optimistic : note))
        );
        notesRef.current = nextList;
        setNotes(nextList);
        persistNotes(nextList);

        const { data, error } = await supabase
          .from('bulletin_notes')
          .update({
            title: trimmedTitle,
            body: trimmedBody,
            color,
            is_pinned: isPinned,
            updated_by: currentUserId || null,
          })
          .eq('id', editingId)
          .select()
          .single();

        if (error) throw error;
        if (data) {
          const saved = data as BulletinNoteRow;
          const synced = sortNotes(
            notesRef.current.map((note) => (note.id === saved.id ? saved : note))
          );
          notesRef.current = synced;
          setNotes(synced);
          persistNotes(synced);
        }
      } else {
        const noteId = createClientUuid();
        const optimistic: BulletinNoteRow = {
          id: noteId,
          title: trimmedTitle,
          body: trimmedBody,
          color,
          is_pinned: isPinned,
          created_by: currentUserId || null,
          updated_by: currentUserId || null,
          created_at: nowIso,
          updated_at: nowIso,
        };
        const nextList = sortNotes([optimistic, ...notesRef.current]);
        notesRef.current = nextList;
        setNotes(nextList);
        persistNotes(nextList);

        const { data, error } = await supabase
          .from('bulletin_notes')
          .insert({
            id: noteId,
            title: trimmedTitle,
            body: trimmedBody,
            color,
            is_pinned: isPinned,
            created_by: currentUserId || null,
            updated_by: currentUserId || null,
          })
          .select()
          .single();

        if (error) throw error;
        if (data) {
          const saved = data as BulletinNoteRow;
          const synced = sortNotes(
            notesRef.current.map((note) => (note.id === saved.id ? saved : note))
          );
          notesRef.current = synced;
          setNotes(synced);
          persistNotes(synced);
        }
      }

      resetForm();
    } catch {
      notesRef.current = previous;
      setNotes(previous);
      persistNotes(previous);
      setStatusError("Couldn't save that note right now — try again when online.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleTogglePin(note: BulletinNoteRow) {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setStatusError("Couldn't update pin while offline.");
      return;
    }

    setStatusError(null);
    mutatedRef.current = true;
    const previous = notesRef.current;
    const nextPinned = !note.is_pinned;
    const nextList = sortNotes(
      previous.map((entry) =>
        entry.id === note.id
          ? {
              ...entry,
              is_pinned: nextPinned,
              updated_by: currentUserId || null,
              updated_at: new Date().toISOString(),
            }
          : entry
      )
    );
    notesRef.current = nextList;
    setNotes(nextList);
    persistNotes(nextList);

    try {
      const { data, error } = await supabase
        .from('bulletin_notes')
        .update({
          is_pinned: nextPinned,
          updated_by: currentUserId || null,
        })
        .eq('id', note.id)
        .select('*')
        .single();
      if (error) throw error;
      if (data) {
        const saved = data as BulletinNoteRow;
        const synced = sortNotes(
          notesRef.current.map((entry) => (entry.id === saved.id ? saved : entry))
        );
        notesRef.current = synced;
        setNotes(synced);
        persistNotes(synced);
      }
    } catch {
      const rolledBack = sortNotes(
        notesRef.current.map((entry) => (entry.id === note.id ? note : entry))
      );
      notesRef.current = rolledBack;
      setNotes(rolledBack);
      persistNotes(rolledBack);
      setStatusError("Couldn't update pin right now — try again when online.");
    }
  }

  async function handleDelete(noteId: string) {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setStatusError("Couldn't delete while offline.");
      return;
    }

    setStatusError(null);
    mutatedRef.current = true;
    const previous = notesRef.current;
    const nextList = previous.filter((note) => note.id !== noteId);
    notesRef.current = nextList;
    setNotes(nextList);
    setConfirmDeleteId(null);
    persistNotes(nextList);

    const removedNote = previous.find((note) => note.id === noteId) ?? null;
    try {
      const { error } = await supabase
        .from('bulletin_notes')
        .delete()
        .eq('id', noteId);
      if (error) throw error;
    } catch {
      if (removedNote) {
        const rolledBack = sortNotes(
          notesRef.current.some((n) => n.id === removedNote.id)
            ? notesRef.current
            : [...notesRef.current, removedNote]
        );
        notesRef.current = rolledBack;
        setNotes(rolledBack);
        persistNotes(rolledBack);
      }
      setStatusError("Couldn't delete that note right now — try again when online.");
    }
  }

  const { layoutStyle } = useLayoutStyle();
  const isBento = layoutStyle === 'bento';

  const composeFormElement = (
    <form
      onSubmit={handleSubmit}
      className={
        isCompactSize
          ? 'flex flex-col gap-3'
          : 'mt-4 rounded-2xl border border-border-subtle bg-canvas p-4'
      }
    >
      <div className="flex flex-col gap-3">
        <div>
          <label
            htmlFor="bulletin-note-title"
            className="mb-1 block text-xs font-semibold text-ink-muted"
          >
            Title (optional)
          </label>
          <input
            id="bulletin-note-title"
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Quick reminder…"
            className="w-full rounded-xl border border-border-control bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
          />
        </div>

        <div>
          <label
            htmlFor="bulletin-note-body"
            className="mb-1 block text-xs font-semibold text-ink-muted"
          >
            Note
          </label>
          <textarea
            id="bulletin-note-body"
            rows={3}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder="Write a sticky note for the house…"
            className="w-full resize-none rounded-xl border border-border-control bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Sticky note color"
            className="flex items-center gap-2"
          >
            {NOTE_COLORS.map((swatch) => {
              const selected = color === swatch.key;
              return (
                <button
                  key={swatch.key}
                  type="button"
                  onClick={() => setColor(swatch.key)}
                  aria-label={`${swatch.label} note color`}
                  aria-pressed={selected}
                  className={`flex h-7 w-7 items-center justify-center rounded-full border-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${swatch.swatch} ${
                    selected ? 'scale-110 ring-2 ring-sage/60' : 'opacity-85 hover:opacity-100'
                  }`}
                >
                  {selected && (
                    <Check
                      className="h-3.5 w-3.5 text-[#3A3540]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setIsPinned((prev) => !prev)}
            aria-pressed={isPinned}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
              isPinned
                ? 'border-sage bg-sage-soft text-sage-ink'
                : 'border-border-subtle bg-surface text-ink-muted hover:text-ink'
            }`}
          >
            <Pin filled={isPinned} className="h-3.5 w-3.5" aria-hidden="true" />
            {isPinned ? 'Pinned' : 'Pin note'}
          </button>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={resetForm}
            className="inline-flex min-h-9 items-center rounded-full border border-border-subtle bg-surface px-4 py-1.5 text-xs font-semibold text-ink-muted transition hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex min-h-9 items-center rounded-full bg-sage-ink px-4 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage disabled:cursor-not-allowed disabled:opacity-60 dark:bg-sage dark:text-canvas dark:hover:bg-sage-ink"
          >
            {isSaving ? 'Saving…' : editingId ? 'Save changes' : 'Post note'}
          </button>
        </div>
      </div>
    </form>
  );

  const compactComposeModal = isComposing && isCompactSize && (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 md:backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) resetForm();
      }}
    >
      <div
        ref={composeModalRef}
        role="dialog"
        aria-modal="true"
        aria-label={editingId ? 'Edit bulletin note' : 'New bulletin note'}
        className="flex max-h-[88dvh] w-full flex-col gap-3 overflow-y-auto rounded-t-3xl border border-border-subtle bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl sm:max-w-md sm:rounded-3xl sm:pb-5"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-ink">
            {editingId ? 'Edit note' : 'New note'}
          </h2>
          <button
            type="button"
            onClick={resetForm}
            aria-label="Close note editor"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-surface-muted text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {statusError && (
          <div
            role="alert"
            className="rounded-2xl border border-blush/50 bg-blush-soft px-3.5 py-2 text-xs font-medium text-ink"
          >
            {statusError}
          </div>
        )}
        {composeFormElement}
      </div>
    </div>
  );

  if (size === 'xs' || size === 'sm') {
    const isXs = size === 'xs';
    const topNote = sortedNotes[0] ?? null;
    const previewNotes = sortedNotes.slice(0, isXs ? 1 : 2);
    const pinnedCount = sortedNotes.filter((note) => note.is_pinned).length;
    const topStyle = topNote ? getNoteColorStyle(topNote.color) : null;

    return (
      <>
        <section
          aria-labelledby="bulletin-board-heading"
          className={`vine-box-sm flex h-full min-w-0 flex-col justify-between rounded-3xl bg-surface shadow-xs ${
            isXs
              ? 'min-h-[92px] p-2.5'
              : isBento
                ? 'min-h-[138px] p-2.5'
                : 'min-h-[172px] p-3.5'
          }`}
        >
          <button
            type="button"
            onClick={() => setSmallModalOpen(true)}
            aria-label={`Open Bulletin Board (${sortedNotes.length} notes)`}
            className={`flex h-full w-full flex-col justify-between rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
              isXs ? 'min-h-[70px]' : isBento ? 'min-h-[112px]' : 'min-h-[136px]'
            }`}
          >
            <div className="flex w-full min-w-0 items-center justify-between gap-1.5">
              <WidgetTitle
                as="h2"
                id="bulletin-board-heading"
                className="text-sm font-bold tracking-tight text-ink"
              >
                Bulletin
              </WidgetTitle>
              <span className="shrink-0 rounded-full bg-sage-soft px-1.5 py-0.5 text-[10px] font-semibold text-sage-ink">
                {isXs
                  ? sortedNotes.length
                  : pinnedCount > 0
                    ? `${pinnedCount} pinned`
                    : sortedNotes.length}
              </span>
            </div>

            {isXs ? (
              topNote && topStyle ? (
                <div
                  className={`mt-1.5 w-full rounded-xl border px-2 py-1.5 ${topStyle.card}`}
                >
                  <p className="truncate text-[11px] font-medium leading-tight">
                    {topNote.title || topNote.body}
                  </p>
                </div>
              ) : (
                <p className="mt-1.5 truncate text-[11px] font-medium text-ink-muted">
                  No notes yet
                </p>
              )
            ) : previewNotes.length > 0 ? (
              <div className="mt-2 flex w-full flex-1 flex-col gap-1.5">
                {previewNotes.map((note) => {
                  const st = getNoteColorStyle(note.color);
                  return (
                    <div
                      key={note.id}
                      className={`w-full rounded-2xl border px-2 py-1.5 ${st.card}`}
                    >
                      {note.title && (
                        <p className="truncate text-[11px] font-bold leading-snug">
                          {note.title}
                        </p>
                      )}
                      {note.body && (
                        <p className="truncate text-[11px] leading-snug opacity-90">
                          {note.body}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="mt-2 flex w-full flex-1 items-center justify-center rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-2.5 py-3 text-center">
                <p className="text-[11px] font-medium text-ink-muted">
                  No notes yet
                </p>
              </div>
            )}
          </button>
        </section>

        {smallModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 md:backdrop-blur-[2px] sm:items-center sm:p-4"
            onClick={(event) => {
              if (event.target === event.currentTarget) setSmallModalOpen(false);
            }}
          >
            <div
              ref={smallModalRef}
              role="dialog"
              aria-modal="true"
              aria-label="All bulletin notes"
              className="flex max-h-[82dvh] w-full flex-col rounded-t-3xl border border-border-subtle bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl sm:max-w-md sm:rounded-3xl sm:pb-5"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-ink">Bulletin Notes</h2>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSmallModalOpen(false);
                      openNewNote();
                    }}
                    className="inline-flex h-8 items-center gap-1 rounded-full bg-sage-ink px-3 text-xs font-semibold text-white transition hover:opacity-90 dark:bg-sage dark:text-canvas"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    New
                  </button>
                  <button
                    type="button"
                    onClick={() => setSmallModalOpen(false)}
                    aria-label="Close bulletin notes"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-surface-muted text-ink"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
              {sortedNotes.length === 0 ? (
                <div className="flex flex-col items-center py-6 text-center">
                  <MabelIllustration mood="peeking" size={76} label="Mabel peeking at empty bulletin" />
                  <p className="mt-2 text-xs text-ink-muted">No notes yet.</p>
                </div>
              ) : (
                <ul className="flex flex-col gap-2.5 overflow-y-auto">
                  {sortedNotes.map((note) => {
                    const st = getNoteColorStyle(note.color);
                    return (
                      <li key={note.id} className={`rounded-2xl border p-3 ${st.card}`}>
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSmallModalOpen(false);
                              openEditNote(note);
                            }}
                            className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                          >
                            {note.title && (
                              <p className="text-sm font-bold leading-snug">{note.title}</p>
                            )}
                            {note.body && (
                              <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed opacity-95">
                                {note.body}
                              </p>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleTogglePin(note)}
                            aria-label={note.is_pinned ? 'Unpin note' : 'Pin note'}
                            aria-pressed={note.is_pinned}
                            className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition ${
                              note.is_pinned
                                ? 'bg-sage-ink/15 text-ink dark:bg-sage/25'
                                : 'opacity-65 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10'
                            }`}
                          >
                            <Pin filled={note.is_pinned} className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        )}
        {compactComposeModal}
      </>
    );
  }

  if (size === 'tall') {
    const tallNotes = sortedNotes.slice(0, 4);
    return (
      <>
        <section
          aria-labelledby="bulletin-board-heading"
          className="vine-box-sm flex h-full min-h-[260px] min-w-0 flex-col rounded-3xl bg-surface p-2.5 shadow-xs"
        >
          <div className="flex min-w-0 items-center justify-between gap-1.5">
            <WidgetTitle
              as="h2"
              id="bulletin-board-heading"
              className="text-sm font-bold tracking-tight text-ink"
            >
              Bulletin
            </WidgetTitle>
            <button
              type="button"
              onClick={openNewNote}
              aria-label="New bulletin note"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sage-ink text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {tallNotes.length === 0 ? (
            <div className="mt-2 flex flex-1 items-center justify-center rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-2.5 py-4 text-center">
              <p className="text-[11px] font-medium text-ink-muted">No notes yet</p>
            </div>
          ) : (
            <ul className="mt-2 flex flex-1 flex-col gap-1.5">
              {tallNotes.map((note) => {
                const st = getNoteColorStyle(note.color);
                return (
                  <li key={note.id} className="min-w-0">
                    <button
                      type="button"
                      onClick={() => openEditNote(note)}
                      className={`w-full rounded-2xl border px-2.5 py-2 text-left transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${st.card}`}
                    >
                      {note.title && (
                        <p className="truncate text-xs font-bold leading-snug">
                          {note.title}
                        </p>
                      )}
                      {note.body && (
                        <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug opacity-90">
                          {note.body}
                        </p>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        {compactComposeModal}
      </>
    );
  }

  const displayedNotes =
    size === 'md' && !showAllMedium ? sortedNotes.slice(0, 2) : sortedNotes;

  return (
    <section
      aria-labelledby="bulletin-board-heading"
      className={`vine-box flex h-full min-w-0 flex-col rounded-3xl bg-surface shadow-xs ${
        isBento ? 'p-3' : 'p-4 sm:p-5'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <WidgetTitle
            as="h2"
            id="bulletin-board-heading"
            className={`font-bold tracking-tight text-ink ${
              isBento ? 'text-sm' : 'text-lg'
            }`}
          >
            Bulletin Board
          </WidgetTitle>
          {!isBento && (
            <p className="text-xs text-ink-muted">
              Shared notes &amp; reminders
            </p>
          )}
        </div>

        {!isComposing && (
          <button
            type="button"
            onClick={openNewNote}
            className={`inline-flex shrink-0 items-center gap-1 rounded-full bg-sage-ink font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas dark:hover:bg-sage-ink ${
              isBento ? 'h-8 px-3 text-[11px]' : 'min-h-10 gap-1.5 px-4 py-2 text-xs'
            }`}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New note
          </button>
        )}
      </div>

      {statusError && (
        <div
          role="alert"
          className="mt-3 rounded-2xl border border-blush/50 bg-blush-soft px-3.5 py-2 text-xs font-medium text-ink"
        >
          {statusError}
        </div>
      )}

      {isComposing && composeFormElement}

      {sortedNotes.length === 0 ? (
        <div className="mt-4 flex flex-col items-center rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-4 py-7 text-center">
          <MabelIllustration mood="peeking" size={72} label="Mabel peeking for sticky notes" />
          <p className="mt-2 text-sm font-medium text-ink">No sticky notes yet</p>
          <p className="mt-1 text-xs text-ink-muted">
            Pin a note or reminder for home.
          </p>
        </div>
      ) : (
        <ul
          className={`${isBento ? 'mt-2.5 gap-2' : 'mt-4 gap-3'} grid ${
            displayedNotes.length >= 2 ? 'grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {displayedNotes.map((note) => {
            const style = getNoteColorStyle(note.color);
            const authorId = note.updated_by ?? note.created_by;
            const authorName =
              (authorId && profilesById[authorId]) || 'Household';
            const confirmingDelete = confirmDeleteId === note.id;

            return (
              <li
                key={note.id}
                className={`flex flex-col justify-between rounded-2xl border shadow-2xs transition ${
                  isBento ? 'p-3' : 'p-4'
                } ${style.card}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      {note.title ? (
                        <h3 className="text-sm font-bold leading-snug">
                          {note.title}
                        </h3>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleTogglePin(note)}
                        aria-label={note.is_pinned ? 'Unpin note' : 'Pin note'}
                        aria-pressed={note.is_pinned}
                        title={note.is_pinned ? 'Unpin note' : 'Pin note'}
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                          note.is_pinned
                            ? 'bg-sage-ink/15 text-ink dark:bg-sage/25'
                            : 'opacity-70 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10'
                        }`}
                      >
                        <Pin
                          filled={note.is_pinned}
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditNote(note)}
                        aria-label={`Edit ${note.title || 'note'}`}
                        title="Edit note"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full opacity-70 transition hover:bg-black/5 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:hover:bg-white/10"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>

                      {confirmingDelete ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDelete(note.id)}
                            className="rounded-full bg-ink px-2 py-1 text-[11px] font-semibold text-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            aria-label="Cancel delete"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:hover:bg-white/10"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(note.id)}
                          aria-label={`Delete ${note.title || 'note'}`}
                          title="Delete note"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full opacity-70 transition hover:bg-black/5 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:hover:bg-white/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  {note.body ? (
                    <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed opacity-95">
                      {note.body}
                    </p>
                  ) : null}
                </div>

                <div
                  suppressHydrationWarning
                  className="mt-3 flex items-center gap-1.5 text-[11px] font-medium opacity-75"
                >
                  {authorId && householdProfiles.userIdToPersonKey[authorId] ? (
                    <ProfileAvatar
                      personKey={householdProfiles.userIdToPersonKey[authorId]}
                      profile={
                        householdProfiles.profiles[
                          householdProfiles.userIdToPersonKey[authorId]
                        ]
                      }
                      size="xs"
                      href={`/profile/${householdProfiles.userIdToPersonKey[authorId]}`}
                    />
                  ) : null}
                  <span>
                    {authorName}
                    {note.updated_at ? ` · ${formatShortTimestamp(note.updated_at)}` : ''}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {size === 'md' && sortedNotes.length > 2 && (
        <button
          type="button"
          onClick={() => setShowAllMedium((prev) => !prev)}
          className="mt-3 self-center rounded-full border border-border-subtle bg-canvas px-3.5 py-1.5 text-xs font-semibold text-sage-ink transition hover:bg-sage-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
        >
          {showAllMedium
            ? 'Show fewer'
            : `View all ${sortedNotes.length}`}
        </button>
      )}
    </section>
  );
});
