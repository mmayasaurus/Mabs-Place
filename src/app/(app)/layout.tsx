import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { AuthenticatedShell } from '@/components/layout/authenticated-shell';
import { resolveHouseholdContactContext } from '@/lib/household/partner-contact';
import { requireHouseholdUser } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: ReactNode;
}) {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  let partnerName = 'Partner';
  let phone: string | null = null;
  let facetimeHandle: string | null = null;

  try {
    const { partnerContact } = await resolveHouseholdContactContext(
      auth.supabase,
      auth.user
    );
    partnerName = partnerContact.displayName;
    phone = partnerContact.phone;
    facetimeHandle = partnerContact.facetimeHandle;
  } catch {
    // Gracefully fall back if household contacts are not yet configured.
  }

  return (
    <AuthenticatedShell
      currentUserId={auth.user.id}
      partnerContact={{ partnerName, phone, facetimeHandle }}
    >
      {children}
    </AuthenticatedShell>
  );
}
