import type {
  ListType,
  PersonTag,
  TiebreakerMode,
  TiebreakerSessionRow,
} from '@/lib/types/domain';

export const TIEBREAKER_LIST_TYPES: readonly ListType[] = [
  'watch',
  'todo',
  'place',
  'bucket',
] as const;

export function isTiebreakerListType(type: string): type is ListType {
  return (TIEBREAKER_LIST_TYPES as readonly string[]).includes(type);
}

/**
 * Picks one item from `items` using an injectable RNG (defaults to Math.random).
 * Returns null for an empty list and safely clamps out-of-range RNG values.
 */
export function pickRandomItem<T>(
  items: T[],
  rng: () => number = Math.random
): T | null {
  if (!Array.isArray(items) || items.length === 0) {
    return null;
  }

  const raw = rng();
  const normalized = Number.isFinite(raw) ? raw : 0;
  const clampedIndex = Math.min(
    items.length - 1,
    Math.max(0, Math.floor(normalized * items.length))
  );
  return items[clampedIndex] ?? null;
}

/**
 * Requires 2 to 3 distinct non-empty item IDs for the "one picks 3, other chooses 1" flow.
 */
export function validatePickThreeCandidates(candidateIds: string[]): boolean {
  if (!Array.isArray(candidateIds)) return false;
  if (candidateIds.length < 2 || candidateIds.length > 3) return false;

  const seen = new Set<string>();
  for (const raw of candidateIds) {
    if (typeof raw !== 'string') return false;
    const id = raw.trim();
    if (!id || seen.has(id)) return false;
    seen.add(id);
  }

  return true;
}

export interface TiebreakerCandidateSummary {
  id: string;
  title: string;
  notes: string | null;
  person_tag: PersonTag | null;
  due_date: string | null;
  metadata: Record<string, unknown>;
}

export interface TiebreakerEnrichedSession extends TiebreakerSessionRow {
  list_name: string;
  list_type: ListType;
  creator_name: string;
  chooser_name: string;
  candidates: TiebreakerCandidateSummary[];
  winner: TiebreakerCandidateSummary | null;
}

export interface TiebreakerPushNotificationInput {
  recipientUserId: string;
  sessionId: string;
  listId: string;
  listName: string;
  actorName: string;
  mode: TiebreakerMode;
  candidateCount: number;
  winnerTitle?: string | null;
}

export interface TiebreakerPushPayload {
  recipientUserIds: string[];
  category: 'tiebreaker';
  title: string;
  body: string;
  url: string;
  tag: string;
}

/**
 * Builds the pure client-safe Web Push payload for Tiebreaker handoffs and
 * completed picks. Server routes pass this directly to `sendHouseholdPush`.
 */
export function buildTiebreakerPushPayload(
  input: TiebreakerPushNotificationInput
): TiebreakerPushPayload {
  const safeListName = input.listName.trim() || 'Shared List';
  const safeActor = input.actorName.trim() || 'Your partner';
  const url = `/lists?list=${encodeURIComponent(input.listId)}`;

  if (input.winnerTitle && input.winnerTitle.trim()) {
    return {
      recipientUserIds: [input.recipientUserId],
      category: 'tiebreaker',
      title: `${safeActor} picked "${input.winnerTitle.trim()}"!`,
      body: `Resolved from ${safeListName} — let's do it.`,
      url,
      tag: `tiebreaker:${input.sessionId}:done`,
    };
  }

  return {
    recipientUserIds: [input.recipientUserId],
    category: 'tiebreaker',
    title: `${safeActor} sent you a Pick ${input.candidateCount}!`,
    body: `Choose the winner from ${safeListName}.`,
    url,
    tag: `tiebreaker:${input.sessionId}:pick`,
  };
}
