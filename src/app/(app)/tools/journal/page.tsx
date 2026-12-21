import { redirect } from 'next/navigation';
import { JournalTool } from '@/components/tools/journal-tool';
import { presignKeysSafe } from '@/lib/storage/server-presign';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type { JournalEntryRow, JournalReplyRow } from '@/lib/types/domain';

export const dynamic = 'force-dynamic';

const INITIAL_JOURNAL_LIMIT = 15;

export default async function JournalPage() {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  const [profilesRes, entriesRes] = await Promise.all([
    auth.supabase.from('profiles').select('id, display_name'),
    auth.supabase
      .from('journal_entries')
      .select('*', { count: 'exact' })
      .order('entry_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(INITIAL_JOURNAL_LIMIT),
  ]);

  const initialEntries = (
    !entriesRes.error && Array.isArray(entriesRes.data) ? entriesRes.data : []
  ) as JournalEntryRow[];
  const initialHasMore =
    typeof entriesRes.count === 'number'
      ? entriesRes.count > initialEntries.length
      : initialEntries.length >= INITIAL_JOURNAL_LIMIT;

  const entryIds = initialEntries.map((entry) => entry.id);
  const photoKeys = initialEntries.flatMap((entry) =>
    Array.isArray(entry.photos) ? entry.photos.map((p) => p?.key) : []
  );

  const [repliesRes, initialMediaUrls] = await Promise.all([
    entryIds.length > 0
      ? auth.supabase
          .from('journal_replies')
          .select('*')
          .in('entry_id', entryIds)
          .order('created_at', { ascending: true })
      : Promise.resolve({ data: [] as JournalReplyRow[], error: null }),
    presignKeysSafe(photoKeys),
  ]);

  const profilesById: Record<string, string> = {};
  if (!profilesRes.error && Array.isArray(profilesRes.data)) {
    for (const row of profilesRes.data as Array<{
      id: string;
      display_name: string | null;
    }>) {
      profilesById[row.id] = row.display_name?.trim() || 'Partner';
    }
  }

  return (
    <JournalTool
      currentUserId={auth.user.id}
      profilesById={profilesById}
      initialEntries={initialEntries}
      initialReplies={
        (!repliesRes.error && Array.isArray(repliesRes.data)
          ? repliesRes.data
          : []) as JournalReplyRow[]
      }
      initialMediaUrls={initialMediaUrls}
      initialHasMore={initialHasMore}
    />
  );
}
