import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { AuthenticatedShell } from '@/components/layout/authenticated-shell';
import { requireHouseholdUser } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

interface PartnerProfileRow {
  id: string;
  display_name: string | null;
  phone: string | null;
  facetime_handle: string | null;
}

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
    const { data, error } = await auth.supabase
      .from('profiles')
      .select('id, display_name, phone, facetime_handle')
      .neq('id', auth.user.id)
      .limit(1);

    if (!error && Array.isArray(data) && data.length > 0) {
      const partner = data[0] as PartnerProfileRow;
      partnerName = partner.display_name?.trim() || 'Partner';
      phone = partner.phone ?? null;
      facetimeHandle = partner.facetime_handle ?? null;
    }
  } catch {
    // Gracefully fall back if profiles are not yet configured.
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
