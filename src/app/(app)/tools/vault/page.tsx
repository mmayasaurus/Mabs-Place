import { redirect } from 'next/navigation';
import { VaultTool } from '@/components/tools/vault-tool';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type { VaultItemRow } from '@/lib/types/domain';

export const dynamic = 'force-dynamic';

export default async function VaultPage() {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  const { data, error } = await auth.supabase
    .from('vault_items')
    .select('*')
    .order('is_pinned', { ascending: false })
    .order('created_at', { ascending: false });

  return (
    <VaultTool
      currentUserId={auth.user.id}
      initialItems={
        (!error && Array.isArray(data) ? data : []) as VaultItemRow[]
      }
    />
  );
}
