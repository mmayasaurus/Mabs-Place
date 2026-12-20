'use client';

import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { X } from '@/components/icons';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import type { TiebreakerEnrichedSession } from '@/lib/lists/tiebreaker';
import type { TiebreakerSessionRow } from '@/lib/types/domain';

const TiebreakerModal = dynamic(
  () =>
    import('@/components/lists/tiebreaker-modal').then(
      (mod) => mod.TiebreakerModal
    ),
  { ssr: false }
);

export interface TiebreakerBannerProps {
  currentUserId: string;
  partnerName?: string;
}

export function TiebreakerBanner({
  currentUserId,
  partnerName = 'Partner',
}: TiebreakerBannerProps) {
  const [sessions, setSessions] = useState<TiebreakerEnrichedSession[]>([]);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [modalSession, setModalSession] =
    useState<TiebreakerEnrichedSession | null>(null);

  const fetchPending = useCallback(async (): Promise<
    TiebreakerEnrichedSession[] | null
  > => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return null;
    }
    try {
      const response = await fetch(
        '/api/tiebreaker?status=awaiting_partner&for_me=1',
        { cache: 'no-store' }
      );
      if (!response.ok) return null;
      const body = (await response.json().catch(() => null)) as {
        sessions?: TiebreakerEnrichedSession[];
      } | null;
      return Array.isArray(body?.sessions) ? body.sessions : null;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase || !currentUserId) return;

    let active = true;

    const refresh = () => {
      void fetchPending().then((next) => {
        if (!active || !next) return;
        setSessions(next);
      });
    };

    refresh();

    const channel = supabase
      .channel(`tiebreaker:banner:${currentUserId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tiebreaker_sessions' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id?: string } | null)?.id;
            if (!deletedId) return;
            setSessions((prev) =>
              prev.filter((entry) => entry.id !== deletedId)
            );
            setModalSession((prev) =>
              prev?.id === deletedId && prev.status === 'awaiting_partner'
                ? {
                    ...prev,
                    status: 'cancelled',
                    resolved_at: new Date().toISOString(),
                  }
                : prev
            );
            return;
          }

          const row = payload.new as Partial<TiebreakerSessionRow> | null;
          if (!row?.id) return;

          if (
            row.status === 'awaiting_partner' &&
            row.chooser_id === currentUserId
          ) {
            refresh();
          } else {
            setSessions((prev) => prev.filter((entry) => entry.id !== row.id));
            setModalSession((prev) => {
              if (!prev || prev.id !== row.id || prev.status !== 'awaiting_partner') {
                return prev;
              }
              if (row.status === 'completed') {
                const winner =
                  prev.candidates.find((c) => c.id === row.winner_item_id) ??
                  prev.winner ??
                  null;
                return {
                  ...prev,
                  status: 'completed',
                  winner_item_id: row.winner_item_id ?? null,
                  winner,
                  resolved_at: row.resolved_at ?? new Date().toISOString(),
                };
              }
              return {
                ...prev,
                status: 'cancelled',
                resolved_at: row.resolved_at ?? new Date().toISOString(),
              };
            });
          }
        }
      )
      .subscribe();

    const handleOnline = () => refresh();
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
    }

    return () => {
      active = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
      }
      void supabase.removeChannel(channel);
    };
  }, [currentUserId, fetchPending]);

  const activeBannerSession = sessions.find(
    (entry) =>
      entry.status === 'awaiting_partner' && !dismissedIds.includes(entry.id)
  );

  function handleSessionChange(updated: TiebreakerEnrichedSession | null) {
    if (!updated) {
      if (modalSession) {
        setSessions((prev) =>
          prev.filter((entry) => entry.id !== modalSession.id)
        );
      }
      return;
    }

    if (updated.status !== 'awaiting_partner') {
      setSessions((prev) => prev.filter((entry) => entry.id !== updated.id));
      // Keep modal open on the celebratory winner card when completed; close on cancel.
      if (updated.status === 'completed') {
        setModalSession(updated);
      } else {
        setModalSession(null);
      }
      return;
    }

    setSessions((prev) => {
      const exists = prev.some((entry) => entry.id === updated.id);
      if (!exists) return [updated, ...prev];
      return prev.map((entry) => (entry.id === updated.id ? updated : entry));
    });
    setModalSession(updated);
  }

  return (
    <>
      {activeBannerSession && (
        <div
          role="region"
          aria-label="Tiebreaker waiting for your pick"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sage/40 bg-sage-soft px-4 py-2.5 text-sage-ink shadow-xs"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <MabelIllustration
              mood="peeking"
              size={34}
              className="shrink-0"
              label="Mabel peeking for your pick"
            />
            <p className="min-w-0 text-sm font-semibold text-ink">
              {activeBannerSession.creator_name} picked{' '}
              {activeBannerSession.candidates.length ||
                activeBannerSession.candidate_item_ids.length}{' '}
              on {activeBannerSession.list_name} — your turn!
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setModalSession(activeBannerSession)}
              className="inline-flex min-h-9 items-center justify-center rounded-full bg-sage-ink px-4 text-xs font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas"
            >
              Choose 1
            </button>
            <button
              type="button"
              aria-label="Hide tiebreaker banner for now"
              onClick={() =>
                setDismissedIds((prev) =>
                  prev.includes(activeBannerSession.id)
                    ? prev
                    : [...prev, activeBannerSession.id]
                )
              }
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition hover:bg-surface/60 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {modalSession && (
        <TiebreakerModal
          mode="choose"
          listId={modalSession.list_id}
          listName={modalSession.list_name}
          listType={modalSession.list_type}
          items={[]}
          currentUserId={currentUserId}
          partnerName={partnerName}
          activeSession={modalSession}
          onSessionChange={handleSessionChange}
          onClose={() => setModalSession(null)}
        />
      )}
    </>
  );
}
