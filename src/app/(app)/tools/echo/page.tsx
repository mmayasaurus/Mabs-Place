import { redirect } from 'next/navigation';
import { EchoTool } from '@/components/tools/echo-tool';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type { EchoMessageRow } from '@/lib/types/domain';

export const dynamic = 'force-dynamic';

export default async function EchoPage() {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  const { data, error } = await auth.supabase
    .from('echo_messages')
    .select('*')
    .eq('owner_id', auth.user.id)
    .order('created_at', { ascending: false })
    .limit(40);

  const initialMessages = (
    !error && Array.isArray(data) ? (data as EchoMessageRow[]).reverse() : []
  );

  return <EchoTool initialMessages={initialMessages} />;
}
