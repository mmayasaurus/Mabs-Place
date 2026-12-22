'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Check,
  Dices,
  Loader2,
  Plus,
  Send,
  Smartphone,
  Sparkles,
  WifiOff,
  X,
} from '@/components/icons';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import { useDialogA11y } from '@/hooks/use-dialog-a11y';
import { formatDueDateChip, formatPersonTag } from '@/lib/lists/schemas';
import {
  pickRandomItem,
  validatePickThreeCandidates,
  type TiebreakerCandidateSummary,
  type TiebreakerEnrichedSession,
} from '@/lib/lists/tiebreaker';
import type { ListItemRow, ListType } from '@/lib/types/domain';

export type TiebreakerModalTab = 'random' | 'pick_three' | 'pass_phone' | 'ask_echo';

export interface TiebreakerModalProps {
  mode?: 'picker' | 'choose';
  initialTab?: TiebreakerModalTab;
  listId: string;
  listName: string;
  listType: ListType;
  items: ListItemRow[];
  currentUserId: string;
  partnerName?: string;
  activeSession?: TiebreakerEnrichedSession | null;
  onSessionChange?: (session: TiebreakerEnrichedSession | null) => void;
  onSelectWinner?: (itemId: string) => void;
  onAddIdea?: (title: string, notes: string) => Promise<void>;
  onClose: () => void;
}

const SPIN_DURATION_MS = 720;
const SPIN_STEP_MS = 90;

function readIsOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

function itemToSummary(item: ListItemRow): TiebreakerCandidateSummary {
  return {
    id: item.id,
    title: item.title,
    notes: item.notes,
    person_tag: item.person_tag,
    due_date: item.due_date,
    metadata: item.metadata ?? {},
  };
}

export function TiebreakerModal({
  mode = 'picker',
  initialTab = 'random',
  listId,
  listName,
  listType,
  items,
  currentUserId,
  partnerName = 'Partner',
  activeSession = null,
  onSessionChange,
  onSelectWinner,
  onAddIdea,
  onClose,
}: TiebreakerModalProps) {
  const [isOnline, setIsOnline] = useState<boolean>(readIsOnline);
  const [tab, setTab] = useState<TiebreakerModalTab>(initialTab);
  const [session, setSession] = useState<TiebreakerEnrichedSession | null>(
    activeSession
  );

  // Random Spin state (works completely offline)
  const [isSpinning, setIsSpinning] = useState(false);
  const [spinPreviewTitle, setSpinPreviewTitle] = useState<string | null>(null);
  const [spinWinner, setSpinWinner] = useState<ListItemRow | null>(null);

  // Pick 3 cross-device & Pass Phone selection state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [passStep, setPassStep] = useState<'select' | 'handoff' | 'choose' | 'done'>(
    'select'
  );
  const [passWinner, setPassWinner] = useState<TiebreakerCandidateSummary | null>(
    null
  );

  // Choose mode resolved winner (kept visible even after banner removes active session)
  const [chosenWinner, setChosenWinner] =
    useState<TiebreakerCandidateSummary | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Ask Echo state
  const [echoPrompt, setEchoPrompt] = useState('');
  const [echoLoading, setEchoLoading] = useState(false);
  const [echoResult, setEchoResult] = useState<{
    picks: Array<{ itemId: string; title: string; reason: string }>;
    freshIdeas: Array<{ title: string; notes: string }>;
  } | null>(null);
  const [addedIdeaTitles, setAddedIdeaTitles] = useState<Set<string>>(new Set());

  async function handleAskEcho() {
    const q = echoPrompt.trim();
    if (!q || echoLoading) return;
    setEchoLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetch('/api/ai/lists/assist', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode: 'pick',
          listName,
          listType,
          prompt: q,
          items: uncheckedItems.map((i) => ({
            id: i.id,
            title: i.title,
            notes: i.notes,
            metadata: i.metadata ?? {},
          })),
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        picks?: Array<{ itemId: string; title: string; reason: string }>;
        freshIdeas?: Array<{ title: string; notes: string }>;
        error?: string;
      } | null;
      if (!res.ok) {
        setErrorMessage(body?.error || 'Could not reach Echo right now.');
        return;
      }
      setEchoResult({
        picks: Array.isArray(body?.picks) ? body.picks : [],
        freshIdeas: Array.isArray(body?.freshIdeas) ? body.freshIdeas : [],
      });
    } catch {
      setErrorMessage('Network error reaching Echo.');
    } finally {
      setEchoLoading(false);
    }
  }

  const spinTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogA11y({ open: true, onClose, containerRef: dialogRef });

  const uncheckedItems = useMemo(
    () => items.filter((item) => !item.is_checked),
    [items]
  );

  const selectedCandidates = useMemo(
    () =>
      selectedIds
        .map((id) => uncheckedItems.find((item) => item.id === id))
        .filter((item): item is ListItemRow => Boolean(item))
        .map(itemToSummary),
    [selectedIds, uncheckedItems]
  );

  useEffect(() => {
    setSession(activeSession);
    if (activeSession?.status === 'completed') {
      const winnerFromSession =
        activeSession.winner ??
        activeSession.candidates.find(
          (candidate) => candidate.id === activeSession.winner_item_id
        ) ??
        null;
      if (winnerFromSession) {
        setChosenWinner(winnerFromSession);
      }
    }
  }, [activeSession]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    return () => {
      for (const timer of spinTimersRef.current) {
        clearTimeout(timer);
      }
      spinTimersRef.current = [];
    };
  }, []);

  function clearSpinTimers() {
    for (const timer of spinTimersRef.current) {
      clearTimeout(timer);
    }
    spinTimersRef.current = [];
  }

  function handleRandomSpin() {
    if (uncheckedItems.length === 0 || isSpinning) return;
    clearSpinTimers();
    setErrorMessage(null);
    setSpinWinner(null);
    setIsSpinning(true);

    const winner = pickRandomItem(uncheckedItems);
    const steps = Math.max(1, Math.floor(SPIN_DURATION_MS / SPIN_STEP_MS));

    for (let i = 0; i < steps; i += 1) {
      const timer = setTimeout(() => {
        const preview = uncheckedItems[i % uncheckedItems.length];
        setSpinPreviewTitle(preview?.title ?? null);
      }, i * SPIN_STEP_MS);
      spinTimersRef.current.push(timer);
    }

    const doneTimer = setTimeout(() => {
      setIsSpinning(false);
      setSpinWinner(winner);
      setSpinPreviewTitle(winner?.title ?? null);
      spinTimersRef.current = [];
    }, SPIN_DURATION_MS);
    spinTimersRef.current.push(doneTimer);
  }

  function toggleCandidate(itemId: string) {
    setErrorMessage(null);
    setSelectedIds((prev) => {
      if (prev.includes(itemId)) {
        return prev.filter((id) => id !== itemId);
      }
      if (prev.length >= 3) {
        return prev;
      }
      return [...prev, itemId];
    });
  }

  async function handleSendPickThree() {
    if (!isOnline) {
      setErrorMessage(
        'Waiting for connection — try Pass Phone or Random Spin while offline.'
      );
      return;
    }
    if (!validatePickThreeCandidates(selectedIds)) {
      setErrorMessage('Pick 2 to 3 unchecked items to send.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await fetch('/api/tiebreaker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          list_id: listId,
          mode: 'pick_three',
          candidate_item_ids: selectedIds,
        }),
      });

      const body = (await response.json().catch(() => null)) as {
        session?: TiebreakerEnrichedSession;
        error?: string;
      } | null;

      if (!response.ok || !body?.session) {
        setErrorMessage(
          body?.error || "Couldn't send that tiebreaker right now."
        );
        return;
      }

      setSession(body.session);
      setSelectedIds([]);
      onSessionChange?.(body.session);
    } catch {
      setErrorMessage(
        'Waiting for connection — try again when online or switch to Pass Phone.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleChooseWinner(candidate: TiebreakerCandidateSummary) {
    if (!session) return;
    if (!isOnline) {
      setErrorMessage('Waiting for connection — reconnect to lock in your pick.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await fetch('/api/tiebreaker', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: session.id,
          winner_item_id: candidate.id,
        }),
      });

      const body = (await response.json().catch(() => null)) as {
        session?: TiebreakerEnrichedSession;
        error?: string;
      } | null;

      if (!response.ok || !body?.session) {
        setErrorMessage(body?.error || "Couldn't save your pick right now.");
        return;
      }

      const finalWinner = body.session.winner ?? candidate;
      setSession(body.session);
      setChosenWinner(finalWinner);
      onSessionChange?.(body.session);
    } catch {
      setErrorMessage('Waiting for connection — reconnect and try again.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCancelSession(closeAfter = false) {
    if (!session) return;
    if (!isOnline) {
      setErrorMessage('Waiting for connection — reconnect to cancel.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await fetch(
        `/api/tiebreaker?id=${encodeURIComponent(session.id)}`,
        { method: 'DELETE' }
      );
      const body = (await response.json().catch(() => null)) as {
        session?: TiebreakerEnrichedSession;
        error?: string;
      } | null;

      if (!response.ok) {
        setErrorMessage(body?.error || "Couldn't cancel that tiebreaker.");
        return;
      }

      setSession(null);
      setChosenWinner(null);
      onSessionChange?.(body?.session ?? null);
      if (closeAfter) {
        onClose();
      }
    } catch {
      setErrorMessage('Waiting for connection — reconnect to cancel.');
    } finally {
      setIsSubmitting(false);
    }
  }

  const isCancelledExternally = session?.status === 'cancelled';

  const resolvedWinner = useMemo<TiebreakerCandidateSummary | null>(() => {
    if (chosenWinner) return chosenWinner;
    if (session?.status !== 'completed') return null;
    if (session.winner) return session.winner;
    if (!session.winner_item_id) return null;
    const fromCandidates = session.candidates.find(
      (candidate) => candidate.id === session.winner_item_id
    );
    if (fromCandidates) return fromCandidates;
    const fromItems = uncheckedItems.find(
      (item) => item.id === session.winner_item_id
    );
    return fromItems ? itemToSummary(fromItems) : null;
  }, [chosenWinner, session, uncheckedItems]);

  const isCompletedWithoutWinner =
    session?.status === 'completed' && !resolvedWinner;

  const isChooserView =
    mode === 'choose' ||
    Boolean(resolvedWinner) ||
    isCompletedWithoutWinner ||
    Boolean(
      session &&
        session.status === 'awaiting_partner' &&
        session.chooser_id === currentUserId
    );

  const isWaitingForPartner =
    !isChooserView &&
    Boolean(
      session &&
        session.status === 'awaiting_partner' &&
        session.created_by === currentUserId
    );

  function renderWinnerAction(winner: TiebreakerCandidateSummary) {
    if (onSelectWinner) {
      return (
        <button
          type="button"
          onClick={() => onSelectWinner(winner.id)}
          className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-sage-ink px-4 text-sm font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas"
        >
          Open item
        </button>
      );
    }

    return (
      <Link
        href={`/lists/${listId}?item=${encodeURIComponent(winner.id)}`}
        onClick={onClose}
        className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-sage-ink px-4 text-sm font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas"
      >
        Open on list
      </Link>
    );
  }

  function renderCandidateSelector(ctaLabel: string, onConfirm: () => void, disabled: boolean) {
    if (uncheckedItems.length < 2) {
      return (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-border-subtle bg-canvas px-5 py-7 text-center">
          <MabelIllustration
            mood={listType === 'watch' ? 'popcorn' : 'peeking'}
            size={84}
            label="Mabel waiting for more items"
          />
          <p className="mt-2 text-sm font-semibold text-ink">
            Add at least 2 unchecked items to narrow it down
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Once you have a couple options, you can pick 2–3 together.
          </p>
        </div>
      );
    }

    const selectionReady = validatePickThreeCandidates(selectedIds);
    const atMax = selectedIds.length >= 3;

    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between text-xs font-medium text-ink-muted">
          <span>
            {selectedIds.length}/3 selected (pick 2–3)
          </span>
          {atMax && (
            <span className="font-semibold text-sage-ink">
              Max 3 picked — tap one to swap
            </span>
          )}
        </div>

        <ul className="flex max-h-60 flex-col gap-2 overflow-y-auto pr-1">
          {uncheckedItems.map((item) => {
            const selectedIndex = selectedIds.indexOf(item.id);
            const selected = selectedIndex >= 0;
            const lockedOut = atMax && !selected;
            const personLabel = formatPersonTag(item.person_tag);
            const dateChip = formatDueDateChip(item.due_date);

            return (
              <li key={item.id}>
                <button
                  type="button"
                  aria-pressed={selected}
                  disabled={lockedOut || isSubmitting}
                  onClick={() => toggleCandidate(item.id)}
                  className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage disabled:cursor-not-allowed disabled:opacity-45 ${
                    selected
                      ? 'border-sage bg-sage-soft/65 text-sage-ink'
                      : 'border-border-subtle bg-canvas text-ink hover:bg-surface-muted'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                        selected
                          ? 'border-sage bg-sage-ink text-white dark:bg-sage dark:text-canvas'
                          : 'border-border-subtle bg-surface text-ink-muted'
                      }`}
                    >
                      {selected ? (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        ''
                      )}
                    </span>
                    <span className="truncate text-sm font-semibold">
                      {item.title}
                    </span>
                  </span>

                  {(personLabel || dateChip) && (
                    <span className="flex shrink-0 items-center gap-1 text-[10px]">
                      {personLabel && (
                        <span className="rounded-full bg-surface-muted px-2 py-0.5 font-semibold text-ink">
                          {personLabel}
                        </span>
                      )}
                      {dateChip && (
                        <span className="rounded-full bg-sage-soft px-2 py-0.5 font-semibold text-sage-ink">
                          {dateChip}
                        </span>
                      )}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>

        <button
          type="button"
          disabled={!selectionReady || disabled || isSubmitting}
          onClick={onConfirm}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-sage-ink px-5 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas"
        >
          {ctaLabel}
        </button>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 md:backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tiebreaker-dialog-title"
        className="max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl border border-border-subtle bg-surface px-5 pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl sm:max-w-lg sm:rounded-3xl sm:pb-5"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border-subtle pb-3">
          <div className="min-w-0">
            <h2
              id="tiebreaker-dialog-title"
              className="flex items-center gap-2 text-base font-bold text-ink"
            >
              <Sparkles className="h-4 w-4 text-sage" aria-hidden="true" />
              <span>Tiebreaker</span>
            </h2>
            <p className="truncate text-xs text-ink-muted">{listName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tiebreaker"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-muted text-ink transition hover:bg-sage-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 rounded-2xl border border-blush/50 bg-blush-soft px-3.5 py-2.5 text-xs font-medium text-ink"
          >
            {errorMessage}
          </div>
        )}

        {/* External cancellation or completed-without-winner notice */}
        {isCancelledExternally &&
        (mode === 'choose' ||
          tab === 'pick_three' ||
          session?.chooser_id === currentUserId) ? (
          <div className="mt-5 flex flex-col items-center text-center">
            <MabelIllustration
              mood="peeking"
              size={100}
              label="Mabel letting you know this tiebreaker was cancelled"
            />
            <h3 className="mt-2 text-lg font-bold text-ink">
              This tiebreaker was cancelled
            </h3>
            <p className="mt-1 text-xs text-ink-muted">
              No worries — you can start a fresh Tiebreaker anytime.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-full bg-sage-ink px-5 text-sm font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas"
            >
              Close
            </button>
          </div>
        ) : isChooserView && resolvedWinner ? (
          <div className="mt-5 flex flex-col items-center text-center">
            <MabelIllustration
              mood="celebrating"
              size={116}
              label="Mabel celebrating your pick"
            />
            <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-sage-ink">
              Decision locked in
            </p>
            <h3 className="mt-1 text-xl font-bold text-ink">
              It&apos;s {resolvedWinner.title}!
            </h3>
            <div className="mt-5 flex w-full gap-2">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full border border-border-subtle bg-canvas px-4 text-sm font-semibold text-ink transition hover:bg-surface-muted"
              >
                Done
              </button>
              {renderWinnerAction(resolvedWinner)}
            </div>
          </div>
        ) : isChooserView && isCompletedWithoutWinner ? (
          <div className="mt-5 flex flex-col items-center text-center">
            <MabelIllustration
              mood="celebrating"
              size={104}
              label="Mabel celebrating completed tiebreaker"
            />
            <h3 className="mt-2 text-lg font-bold text-ink">
              This tiebreaker is complete
            </h3>
            <p className="mt-1 text-xs text-ink-muted">
              A winner was picked, though the item is no longer on this list.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-full bg-sage-ink px-5 text-sm font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas"
            >
              Close
            </button>
          </div>
        ) : isChooserView && session && session.candidates.length === 0 ? (
          <div className="mt-5 flex flex-col items-center gap-3 text-center">
            <MabelIllustration
              mood="peeking"
              size={96}
              label="Mabel peeking for removed items"
            />
            <div>
              <h3 className="text-base font-bold text-ink">
                Those picked items were removed
              </h3>
              <p className="mt-1 text-xs text-ink-muted">
                None of the choices for this tiebreaker are still on{' '}
                {session.list_name}.
              </p>
            </div>
            <div className="mt-2 flex w-full gap-2">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-10 flex-1 items-center justify-center rounded-full border border-border-subtle bg-canvas px-4 text-xs font-semibold text-ink hover:bg-surface-muted"
              >
                Dismiss
              </button>
              <button
                type="button"
                disabled={!isOnline || isSubmitting}
                onClick={() => void handleCancelSession(true)}
                className="inline-flex min-h-10 flex-1 items-center justify-center rounded-full border border-blush/50 bg-blush-soft px-4 text-xs font-semibold text-ink hover:opacity-90 disabled:opacity-50"
              >
                Cancel tiebreaker
              </button>
            </div>
          </div>
        ) : isChooserView && session ? (
          <div className="mt-4 flex flex-col gap-4">
            <div className="flex flex-col items-center text-center">
              <MabelIllustration
                mood="peeking"
                size={92}
                label="Mabel waiting for your choice"
              />
              <h3 className="mt-1 text-base font-bold text-ink">
                {session.creator_name} picked {session.candidates.length} — your turn!
              </h3>
              <p className="text-xs text-ink-muted">
                Tap the winner on {session.list_name}.
              </p>
            </div>

            {!isOnline && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-2xl border border-blush/50 bg-blush-soft px-3.5 py-2.5 text-xs font-medium text-ink"
              >
                <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Waiting for connection — reconnect to submit your pick.</span>
              </div>
            )}

            <ul className="flex flex-col gap-2.5">
              {session.candidates.map((candidate) => {
                const personLabel = formatPersonTag(candidate.person_tag);
                const dateChip = formatDueDateChip(candidate.due_date);
                return (
                  <li key={candidate.id}>
                    <button
                      type="button"
                      disabled={!isOnline || isSubmitting}
                      onClick={() => void handleChooseWinner(candidate)}
                      className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border border-border-subtle bg-canvas px-4 py-3 text-left transition hover:border-sage hover:bg-sage-soft/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold text-ink">
                          {candidate.title}
                        </span>
                        {candidate.notes && (
                          <span className="block truncate text-xs text-ink-muted">
                            {candidate.notes}
                          </span>
                        )}
                      </span>
                      {(personLabel || dateChip) && (
                        <span className="flex shrink-0 items-center gap-1 text-[10px]">
                          {personLabel && (
                            <span className="rounded-full bg-surface-muted px-2 py-0.5 font-semibold text-ink">
                              {personLabel}
                            </span>
                          )}
                          {dateChip && (
                            <span className="rounded-full bg-sage-soft px-2 py-0.5 font-semibold text-sage-ink">
                              {dateChip}
                            </span>
                          )}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-10 flex-1 items-center justify-center rounded-full border border-border-subtle bg-canvas px-4 text-xs font-semibold text-ink hover:bg-surface-muted"
              >
                Decide later
              </button>
              <button
                type="button"
                disabled={!isOnline || isSubmitting}
                onClick={() => void handleCancelSession(true)}
                className="inline-flex min-h-10 flex-1 items-center justify-center rounded-full border border-blush/50 bg-blush-soft px-4 text-xs font-semibold text-ink hover:opacity-90 disabled:opacity-50"
              >
                Cancel tiebreaker
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Mode Tabs */}
            <div
              role="tablist"
              aria-label="Tiebreaker modes"
              className="mt-4 grid grid-cols-4 gap-1 rounded-full border border-border-subtle bg-canvas p-1"
            >
              {(
                [
                  { id: 'random', label: 'Spin', Icon: Dices },
                  { id: 'pick_three', label: 'Pick 3', Icon: Send },
                  { id: 'pass_phone', label: 'Pass', Icon: Smartphone },
                  { id: 'ask_echo', label: 'Echo', Icon: Sparkles },
                ] as const
              ).map(({ id, label, Icon }) => {
                const selected = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => {
                      setTab(id);
                      setErrorMessage(null);
                      if (id === 'pass_phone') {
                        setPassStep('select');
                        setPassWinner(null);
                      }
                    }}
                    className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full px-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                      selected
                        ? 'bg-sage-soft text-sage-ink'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Tab 1: Random Spin */}
            {tab === 'random' && (
              <div className="mt-5 flex flex-col items-center text-center">
                {uncheckedItems.length === 0 ? (
                  <>
                    <MabelIllustration
                      mood="peeking"
                      size={104}
                      label="Mabel peeking for options"
                    />
                    <p className="mt-2 text-sm font-semibold text-ink">
                      Add an unchecked item first so Mabel can spin!
                    </p>
                  </>
                ) : (
                  <>
                    <div
                      className={
                        isSpinning
                          ? 'motion-safe:animate-bounce'
                          : ''
                      }
                    >
                      <MabelIllustration
                        mood={
                          spinWinner
                            ? 'celebrating'
                            : listType === 'watch'
                              ? 'popcorn'
                              : 'happy'
                        }
                        size={112}
                        label={
                          isSpinning
                            ? 'Mabel spinning the wheel'
                            : spinWinner
                              ? 'Mabel celebrating the winner'
                              : 'Mabel ready to spin'
                        }
                      />
                    </div>

                    <div className="mt-3 min-h-[4.5rem] w-full rounded-2xl border border-border-subtle bg-canvas px-4 py-3 flex flex-col items-center justify-center">
                      {isSpinning ? (
                        <p className="text-sm font-semibold text-ink-muted">
                          {spinPreviewTitle ?? 'Shuffling…'}
                        </p>
                      ) : spinWinner ? (
                        <>
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-sage-ink">
                            Mabel picked
                          </p>
                          <p className="mt-0.5 text-lg font-bold text-ink">
                            {spinWinner.title}
                          </p>
                        </>
                      ) : (
                        <p className="text-xs font-medium text-ink-muted">
                          {uncheckedItems.length}{' '}
                          {uncheckedItems.length === 1 ? 'option' : 'options'} ready
                          — works offline too!
                        </p>
                      )}
                    </div>

                    <div className="mt-4 flex w-full gap-2">
                      <button
                        type="button"
                        disabled={isSpinning}
                        onClick={handleRandomSpin}
                        className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full bg-sage-ink px-5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas"
                      >
                        <Dices className="h-4 w-4" aria-hidden="true" />
                        {spinWinner ? 'Spin again' : 'Spin'}
                      </button>
                      {spinWinner &&
                        renderWinnerAction(itemToSummary(spinWinner))}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Tab 2: Cross-Device Pick 3 */}
            {tab === 'pick_three' && (
              <div className="mt-4 flex flex-col gap-3">
                {isWaitingForPartner && session ? (
                  <div className="flex flex-col items-center gap-3 rounded-2xl border border-sage/35 bg-sage-soft/45 px-5 py-6 text-center">
                    <MabelIllustration
                      mood="peeking"
                      size={92}
                      label="Mabel waiting for your partner"
                    />
                    <div>
                      <h3 className="text-base font-bold text-ink">
                        Waiting for {session.chooser_name} to pick
                      </h3>
                      <p className="mt-1 text-xs text-ink-muted">
                        We&apos;ll update live as soon as they choose from your{' '}
                        {session.candidates.length} picks.
                      </p>
                    </div>
                    <ul className="flex w-full flex-col gap-1.5 text-left">
                      {session.candidates.map((candidate) => (
                        <li
                          key={candidate.id}
                          className="rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs font-semibold text-ink"
                        >
                          {candidate.title}
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      disabled={!isOnline || isSubmitting}
                      onClick={() => void handleCancelSession(false)}
                      className="inline-flex min-h-10 items-center justify-center rounded-full border border-border-subtle bg-surface px-4 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-50"
                    >
                      Cancel request
                    </button>
                  </div>
                ) : (
                  <>
                    {!isOnline && (
                      <div
                        role="status"
                        className="flex flex-col gap-2 rounded-2xl border border-blush/50 bg-blush-soft px-3.5 py-2.5 text-xs font-medium text-ink"
                      >
                        <div className="flex items-center gap-2">
                          <WifiOff
                            className="h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>
                            Waiting for connection — sending to {partnerName}{' '}
                            needs internet.
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setTab('pass_phone');
                            setErrorMessage(null);
                          }}
                          className="w-fit rounded-full bg-surface px-3 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted"
                        >
                          Switch to Pass Phone (works offline)
                        </button>
                      </div>
                    )}

                    <p className="text-xs text-ink-muted">
                      Narrow the list to 2–3 options and send them to{' '}
                      {partnerName} to pick the winner on their device.
                    </p>

                    {renderCandidateSelector(
                      isSubmitting
                        ? 'Sending…'
                        : `Send to ${partnerName}`,
                      () => void handleSendPickThree(),
                      !isOnline
                    )}
                  </>
                )}
              </div>
            )}

            {/* Tab 3: Pass the Phone (Instant Local Offline Mode) */}
            {tab === 'pass_phone' && (
              <div className="mt-4 flex flex-col gap-3">
                {passStep === 'select' && (
                  <>
                    <p className="text-xs text-ink-muted">
                      Pick 2–3 options locally, then hand the phone over — works
                      completely offline!
                    </p>
                    {renderCandidateSelector(
                      'Ready — pass the phone!',
                      () => {
                        if (validatePickThreeCandidates(selectedIds)) {
                          setPassStep('handoff');
                          setErrorMessage(null);
                        }
                      },
                      false
                    )}
                  </>
                )}

                {passStep === 'handoff' && (
                  <div className="flex flex-col items-center gap-3 rounded-2xl border border-border-subtle bg-canvas px-5 py-7 text-center">
                    <MabelIllustration
                      mood="peeking"
                      size={108}
                      label="Mabel hiding the choices"
                    />
                    <h3 className="text-base font-bold text-ink">
                      No peeking! Hand the phone over.
                    </h3>
                    <p className="text-xs text-ink-muted">
                      When {partnerName} is ready, tap below to see the{' '}
                      {selectedCandidates.length} choices.
                    </p>
                    <button
                      type="button"
                      onClick={() => setPassStep('choose')}
                      className="mt-1 inline-flex min-h-11 items-center justify-center rounded-full bg-sage-ink px-6 text-sm font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas"
                    >
                      Show choices
                    </button>
                  </div>
                )}

                {passStep === 'choose' && (
                  <div className="flex flex-col gap-3">
                    <p className="text-center text-sm font-semibold text-ink">
                      Your turn — pick one!
                    </p>
                    <ul className="flex flex-col gap-2.5">
                      {selectedCandidates.map((candidate) => (
                        <li key={candidate.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setPassWinner(candidate);
                              setPassStep('done');
                            }}
                            className="flex min-h-14 w-full items-center justify-between rounded-2xl border border-border-subtle bg-canvas px-4 py-3 text-left text-sm font-bold text-ink transition hover:border-sage hover:bg-sage-soft/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                          >
                            <span className="truncate">{candidate.title}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {passStep === 'done' && passWinner && (
                  <div className="flex flex-col items-center text-center">
                    <MabelIllustration
                      mood="celebrating"
                      size={112}
                      label="Mabel celebrating your pick"
                    />
                    <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-sage-ink">
                      Winner
                    </p>
                    <h3 className="mt-1 text-xl font-bold text-ink">
                      It&apos;s {passWinner.title}!
                    </h3>
                    <div className="mt-5 flex w-full gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedIds([]);
                          setPassWinner(null);
                          setPassStep('select');
                        }}
                        className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full border border-border-subtle bg-canvas px-4 text-sm font-semibold text-ink hover:bg-surface-muted"
                      >
                        Play again
                      </button>
                      {renderWinnerAction(passWinner)}
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'ask_echo' && (
              <div className="mt-4 flex flex-col gap-3">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={echoPrompt}
                    onChange={(e) => setEchoPrompt(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAskEcho();
                      }
                    }}
                    aria-label="Ask Echo to pick from list"
                    placeholder='e.g. "90-min comedy" or "low-energy outing"'
                    className="min-w-0 flex-1 rounded-full border border-border-subtle bg-canvas px-3.5 py-2 text-xs text-ink"
                  />
                  <button
                    type="button"
                    disabled={echoLoading || !echoPrompt.trim()}
                    onClick={() => void handleAskEcho()}
                    className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-sage-ink px-3.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-45 dark:bg-sage dark:text-canvas"
                  >
                    {echoLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Pick
                  </button>
                </div>

                {echoResult && (
                  <div className="flex max-h-72 flex-col gap-3 overflow-y-auto">
                    {echoResult.picks.length > 0 && (
                      <div className="flex flex-col gap-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                          From your list
                        </p>
                        {echoResult.picks.map((pick) => (
                          <button
                            key={pick.itemId}
                            type="button"
                            onClick={() => onSelectWinner?.(pick.itemId)}
                            className="flex flex-col items-start rounded-2xl border border-sage/35 bg-sage-soft/50 px-3 py-2 text-left transition hover:bg-sage-soft"
                          >
                            <span className="text-sm font-bold text-ink">
                              {pick.title}
                            </span>
                            {pick.reason && (
                              <span className="mt-0.5 text-xs text-ink-muted">
                                {pick.reason}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}

                    {echoResult.freshIdeas.length > 0 && (
                      <div className="flex flex-col gap-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                          New ideas
                        </p>
                        {echoResult.freshIdeas.map((idea) => {
                          const added = addedIdeaTitles.has(idea.title);
                          return (
                            <div
                              key={idea.title}
                              className="flex items-start justify-between gap-2 rounded-2xl border border-border-subtle bg-canvas px-3 py-2"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-ink">
                                  {idea.title}
                                </p>
                                {idea.notes && (
                                  <p className="mt-0.5 text-[11px] text-ink-muted">
                                    {idea.notes}
                                  </p>
                                )}
                              </div>
                              {onAddIdea && (
                                <button
                                  type="button"
                                  disabled={added}
                                  onClick={async () => {
                                    await onAddIdea(idea.title, idea.notes);
                                    setAddedIdeaTitles((prev) =>
                                      new Set(prev).add(idea.title)
                                    );
                                  }}
                                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-sage-soft px-2.5 text-[10px] font-bold text-sage-ink disabled:opacity-60"
                                >
                                  {added ? (
                                    <Check className="h-3 w-3" aria-hidden="true" />
                                  ) : (
                                    <Plus className="h-3 w-3" aria-hidden="true" />
                                  )}
                                  {added ? 'Added' : 'Add'}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
