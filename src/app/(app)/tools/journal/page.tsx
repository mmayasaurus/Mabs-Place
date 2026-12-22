import { redirect } from 'next/navigation';
import { JournalTool } from '@/components/tools/journal-tool';
import { presignKeysSafe } from '@/lib/storage/server-presign';
import {
  getCachedHouseholdProfiles,
  requireHouseholdUser,
} from '@/lib/supabase/server';
import type { JournalEntryRow, JournalReplyRow } from '@/lib/types/domain';

export const dynamic = 'force-dynamic';

const INITIAL_JOURNAL_LIMIT = 15;

export default async function JournalPage() {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  const [profiles, entriesRes] = await Promise.all([
    getCachedHouseholdProfiles(),
    auth.supabase
      .from('journal_entries')
      .select('*, journal_replies(*)', { count: 'exact' })
      .order('entry_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(INITIAL_JOURNAL_LIMIT),
  ]);

  const rawEntries = (
    !entriesRes.error && Array.isArray(entriesRes.data) ? entriesRes.data : []
  ) as Array<JournalEntryRow & { journal_replies?: JournalReplyRow[] }>;

  const initialEntries: JournalEntryRow[] = [];
  const initialReplies: JournalReplyRow[] = [];
  for (const raw of rawEntries) {
    const { journal_replies: embeddedReplies, ...entry } = raw;
    initialEntries.push(entry);
    if (Array.isArray(embeddedReplies)) {
      initialReplies.push(...embeddedReplies);
    }
  }
  initialReplies.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));

  const initialHasMore =
    typeof entriesRes.count === 'number'
      ? entriesRes.count > initialEntries.length
      : initialEntries.length >= INITIAL_JOURNAL_LIMIT;

  const photoKeys = initialEntries.flatMap((entry) =>
    Array.isArray(entry.photos) ? entry.photos.map((p) => p?.key) : []
  );
  const initialMediaUrls = await presignKeysSafe(photoKeys);

  const profilesById: Record<string, string> = {};
  for (const row of profiles) {
    profilesById[row.id] = row.display_name?.trim() || 'Partner';
  }

  return (
    <JournalTool
      currentUserId={auth.user.id}
      profilesById={profilesById}
      initialEntries={initialEntries}
      initialReplies={initialReplies}
      initialMediaUrls={initialMediaUrls}
      initialHasMore={initialHasMore}
    />
  );
}
