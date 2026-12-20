import { redirect } from 'next/navigation';
import { ToolsHub } from '@/components/tools/tools-hub';
import { requireHouseholdUser } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function ToolsPage() {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  return <ToolsHub />;
}
