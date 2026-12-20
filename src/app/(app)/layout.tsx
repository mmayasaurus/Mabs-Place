import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { AuthenticatedShell } from '@/components/layout/authenticated-shell';
import { resolveBorderStyle } from '@/lib/border-style';
import type { PersonKey } from '@/lib/household/partner-contact';
import {
  getCachedHouseholdContactContext,
  requireHouseholdUser,
} from '@/lib/supabase/server';
import type { BoxBorderStyle } from '@/lib/types/domain';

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
  let partnerPersonKey: PersonKey | undefined;
  let phone: string | null = null;
  let facetimeHandle: string | null = null;
  let initialBorderStyle: BoxBorderStyle = 'vines';

  try {
    const [contactContext, profileRes] = await Promise.all([
      getCachedHouseholdContactContext(),
      auth.supabase
        .from('profiles')
        .select('border_style')
        .eq('id', auth.user.id)
        .maybeSingle(),
    ]);

    if (contactContext) {
      partnerName = contactContext.partnerContact.displayName;
      partnerPersonKey = contactContext.partnerPersonKey;
      phone = contactContext.partnerContact.phone;
      facetimeHandle = contactContext.partnerContact.facetimeHandle;
    }
    const savedBorderStyle =
      !profileRes.error && profileRes.data
        ? (profileRes.data as { border_style?: unknown }).border_style
        : null;
    initialBorderStyle = resolveBorderStyle(
      savedBorderStyle,
      contactContext?.currentPersonKey ?? 'maya'
    );
  } catch {
    // Gracefully fall back if household contacts or border_style are not yet configured.
  }

  return (
    <AuthenticatedShell
      currentUserId={auth.user.id}
      partnerPersonKey={partnerPersonKey}
      partnerContact={{ partnerName, phone, facetimeHandle }}
      initialBorderStyle={initialBorderStyle}
    >
      {children}
    </AuthenticatedShell>
  );
}
