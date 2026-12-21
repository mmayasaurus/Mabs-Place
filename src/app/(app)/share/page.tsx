import { redirect } from 'next/navigation';
import { ShareIntakeClient } from '@/components/share/share-intake-client';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type { ListRow } from '@/lib/types/domain';

export const dynamic = 'force-dynamic';

export default async function SharePage({
  searchParams,
}: {
  searchParams?: Promise<{
    title?: string | string[];
    text?: string | string[];
    url?: string | string[];
  }>;
}) {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  const params = searchParams ? await searchParams : undefined;
  const pickString = (value: string | string[] | undefined) =>
    typeof value === 'string' ? value : Array.isArray(value) ? value[0] ?? '' : '';

  const listsRes = await auth.supabase
    .from('lists')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });

  const lists = (
    !listsRes.error && Array.isArray(listsRes.data) ? listsRes.data : []
  ) as ListRow[];

  return (
    <ShareIntakeClient
      currentUserId={auth.user.id}
      lists={lists}
      initialTitle={pickString(params?.title)}
      initialText={pickString(params?.text)}
      initialUrl={pickString(params?.url)}
    />
  );
}
