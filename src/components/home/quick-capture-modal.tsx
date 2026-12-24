'use client';

import { useRef, useState, type FormEvent } from 'react';
import { CalendarDays, ListChecks, X } from '@/components/icons';
import { useDialogA11y } from '@/hooks/use-dialog-a11y';
import type { ListRow, PersonTag } from '@/lib/types/domain';

export interface QuickCaptureModalProps {
  open: boolean;
  lists: ListRow[];
  onClose: () => void;
  onAddListItem: (
    list: ListRow,
    input: { title: string; dueDate: string | null; personTag: PersonTag | null }
  ) => Promise<boolean>;
  onCalendarEventCreated?: () => void;
}

export function QuickCaptureModal({
  open,
  lists,
  onClose,
  onAddListItem,
  onCalendarEventCreated,
}: QuickCaptureModalProps) {
  const [mode, setMode] = useState<'list' | 'event'>('list');
  const [selectedListId, setSelectedListId] = useState<string>(lists[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [personTag, setPersonTag] = useState<PersonTag | ''>('');
  const [startTime, setStartTime] = useState('');
  const [allDay, setAllDay] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useDialogA11y({
    open,
    onClose,
    containerRef,
  });

  if (!open) return null;

  const activeList =
    lists.find((list) => list.id === selectedListId) ?? lists[0] ?? null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Enter a title first.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      if (mode === 'list') {
        if (!activeList) {
          setError('Create a list first.');
          return;
        }
        const ok = await onAddListItem(activeList, {
          title: cleanTitle,
          dueDate: dueDate || null,
          personTag: personTag || null,
        });
        if (!ok) {
          setError("Couldn't save that item right now.");
          return;
        }
        setTitle('');
        setDueDate('');
        setPersonTag('');
        onClose();
        return;
      }

      const dateKey = dueDate || new Date().toISOString().slice(0, 10);
      let startAt = `${dateKey}T00:00:00.000Z`;
      let endAt = `${dateKey}T23:59:59.999Z`;
      if (!allDay && startTime) {
        const parsedStart = new Date(`${dateKey}T${startTime}:00`);
        if (Number.isNaN(parsedStart.getTime())) {
          setError('Enter a valid start time.');
          return;
        }
        startAt = parsedStart.toISOString();
        endAt = new Date(parsedStart.getTime() + 60 * 60_000).toISOString();
      }

      const response = await fetch('/api/calendar/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: cleanTitle,
          start_at: startAt,
          end_at: endAt,
          all_day: allDay || !startTime,
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        setError(data?.error || "Couldn't create calendar event.");
        return;
      }
      setTitle('');
      setDueDate('');
      setStartTime('');
      onCalendarEventCreated?.();
      onClose();
    } catch {
      setError('Unable to save right now. Check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-capture-title"
        className="w-full max-w-md rounded-t-3xl border border-border-control bg-surface p-5 shadow-xl sm:rounded-3xl"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id="quick-capture-title" className="text-base font-bold text-ink">
            Quick Add
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick add"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-surface-muted text-ink hover:bg-sage-soft"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Quick add type"
          className="mt-3 grid grid-cols-2 gap-1 rounded-full border border-border-subtle bg-canvas p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'list'}
            onClick={() => {
              setMode('list');
              setError(null);
            }}
            className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition ${
              mode === 'list'
                ? 'bg-sage-soft text-sage-ink'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
            List Item
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'event'}
            onClick={() => {
              setMode('event');
              setError(null);
            }}
            className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition ${
              mode === 'event'
                ? 'bg-sage-soft text-sage-ink'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
            Calendar Event
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 flex flex-col gap-3">
          {error && (
            <p
              role="alert"
              className="rounded-2xl border border-blush/50 bg-blush-soft px-3 py-2 text-xs font-medium text-ink"
            >
              {error}
            </p>
          )}

          {mode === 'list' && (
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              List
              <select
                value={activeList?.id ?? ''}
                onChange={(e) => setSelectedListId(e.target.value)}
                className="min-h-11 rounded-2xl border border-border-control bg-canvas px-3 text-sm font-normal text-ink"
              >
                {lists.map((list) => (
                  <option key={list.id} value={list.id}>
                    {list.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            {mode === 'list' ? 'Item title' : 'Event title'}
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                mode === 'list' ? 'Milk, movie, errand…' : 'Dentist, dinner…'
              }
              required
              autoFocus
              className="min-h-11 rounded-2xl border border-border-control bg-canvas px-3.5 text-sm font-normal text-ink placeholder:text-ink-muted/70"
            />
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              {mode === 'list' ? 'Due date (optional)' : 'Date'}
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="min-h-11 rounded-2xl border border-border-control bg-canvas px-3 text-sm font-normal text-ink"
              />
            </label>

            {mode === 'list' ? (
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Tag (optional)
                <select
                  value={personTag}
                  onChange={(e) => setPersonTag(e.target.value as PersonTag | '')}
                  className="min-h-11 rounded-2xl border border-border-control bg-canvas px-3 text-sm font-normal text-ink"
                >
                  <option value="">Unassigned</option>
                  <option value="maya">Maya</option>
                  <option value="sheridan">Sheridan</option>
                  <option value="both">Both</option>
                </select>
              </label>
            ) : (
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Start time
                <input
                  type="time"
                  value={startTime}
                  disabled={allDay}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="min-h-11 rounded-2xl border border-border-control bg-canvas px-3 text-sm font-normal text-ink disabled:opacity-50"
                />
              </label>
            )}
          </div>

          {mode === 'event' && (
            <label className="flex items-center gap-2 text-xs font-semibold text-ink">
              <input
                type="checkbox"
                checked={allDay}
                onChange={(e) => setAllDay(e.target.checked)}
                className="h-4 w-4 rounded accent-sage"
              />
              All-day event
            </label>
          )}

          <div className="mt-1 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 rounded-full border border-border-subtle bg-surface px-4 text-xs font-semibold text-ink hover:bg-surface-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-11 rounded-full bg-sage-ink px-5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 dark:bg-sage dark:text-canvas"
            >
              {submitting ? 'Saving…' : mode === 'list' ? 'Add item' : 'Create event'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
