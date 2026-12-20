import { redirect } from 'next/navigation';
import { JournalTool } from '@/components/tools/journal-tool';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type { JournalEntryRow, JournalReplyRow } from '@/lib/types/domain';

export const dynamic = 'force-dynamic';

export default async function JournalPage() {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  const [profilesRes, entriesRes, repliesRes] = await Promise.all([
    auth.supabase.from('profiles').select('id, display_name'),
    auth.supabase
      .from('journal_entries')
      .select('*')
      .order('entry_date', { ascending: false })
      .order('created_at', { ascending: false }),
    auth.supabase
      .from('journal_replies')
      .select('*')
      .order('created_at', { ascending: true }),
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
      initialEntries={
        (!entriesRes.error && Array.isArray(entriesRes.data)
          ? entriesRes.data
          : []) as JournalEntryRow[]
      }
      initialReplies={
        (!repliesRes.error && Array.isArray(repliesRes.data)
          ? repliesRes.data
          : []) as JournalReplyRow[]
      }
    />
  );
}
