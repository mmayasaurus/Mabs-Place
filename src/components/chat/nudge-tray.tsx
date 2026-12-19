'use client';

import { WifiOff, X } from 'lucide-react';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import type { MabelMood } from '@/lib/types/domain';

export const MABEL_NUDGES: readonly {
  key: string;
  mood: MabelMood;
  label: string;
  message: string;
}[] = [
  {
    key: 'home',
    mood: 'nudge-home',
    label: 'Heading home',
    message: 'Heading home!',
  },
  {
    key: 'store',
    mood: 'nudge-store',
    label: 'Need anything from the store?',
    message: 'Need anything from the store?',
  },
  {
    key: 'lap',
    mood: 'nudge-lap',
    label: 'Mabel is on my lap, send water',
    message: 'Mabel is on my lap, send water',
  },
  {
    key: 'love',
    mood: 'nudge-love',
    label: 'Thinking of you',
    message: 'Thinking of you',
  },
  {
    key: 'dinner',
    mood: 'nudge-dinner',
    label: 'Dinner ideas?',
    message: 'Dinner ideas?',
  },
] as const;

export type MabelNudge = (typeof MABEL_NUDGES)[number];

export function getMabelNudgeByKey(
  key: string | null | undefined
): MabelNudge | undefined {
  if (!key) return undefined;
  return MABEL_NUDGES.find((nudge) => nudge.key === key);
}

export interface NudgeTrayProps {
  onSendNudge: (nudge: MabelNudge) => void | Promise<void>;
  onClose?: () => void;
  disabled?: boolean;
  isOffline?: boolean;
  busyKey?: string | null;
}

export function NudgeTray({
  onSendNudge,
  onClose,
  disabled = false,
  isOffline = false,
  busyKey = null,
}: NudgeTrayProps) {
  return (
    <div
      role="region"
      aria-label="Mabel nudges"
      className="rounded-3xl border border-border-subtle bg-surface p-3 shadow-sm"
    >
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <p className="text-xs font-bold tracking-tight text-ink">
          One-tap Mabel nudges
        </p>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Mabel nudges"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-surface-muted text-ink transition hover:bg-sage-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {isOffline && (
        <p
          role="status"
          className="mb-2 flex items-center gap-1.5 rounded-2xl border border-blush/50 bg-blush-soft px-3 py-2 text-xs font-medium text-ink"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Waiting for connection — nudges need internet to send.</span>
        </p>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {MABEL_NUDGES.map((nudge) => {
          const isSending = busyKey === nudge.key;
          return (
            <button
              key={nudge.key}
              type="button"
              onClick={() => void onSendNudge(nudge)}
              disabled={disabled || isOffline || Boolean(busyKey)}
              className="flex flex-col items-center gap-1.5 rounded-2xl border border-border-subtle bg-canvas px-2.5 py-2.5 text-center text-xs font-semibold leading-tight text-ink transition hover:border-sage/50 hover:bg-sage-soft/55 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
            >
              <MabelIllustration
                mood={nudge.mood}
                size={48}
              />
              <span>{isSending ? 'Sending…' : nudge.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
