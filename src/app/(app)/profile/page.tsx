import { redirect } from 'next/navigation';
import {
  getCachedHouseholdContactContext,
  requireHouseholdUser,
} from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function ProfileIndexPage() {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }
  const contactCtx = await getCachedHouseholdContactContext().catch(() => null);
  const targetPerson = contactCtx?.currentPersonKey ?? 'maya';
  redirect(`/profile/${targetPerson}`);
}
