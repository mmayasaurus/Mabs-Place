import { redirect } from 'next/navigation';
import { TimersTool } from '@/components/tools/timers-tool';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type { SharedTimerRow } from '@/lib/types/domain';

export const dynamic = 'force-dynamic';

export default async function TimersPage() {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  const { data, error } = await auth.supabase
    .from('shared_timers')
    .select('*')
    .order('created_at', { ascending: false });

  return (
    <TimersTool
      currentUserId={auth.user.id}
      initialTimers={
        (!error && Array.isArray(data) ? data : []) as SharedTimerRow[]
      }
    />
  );
}
