import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { AuthenticatedShell } from '@/components/layout/authenticated-shell';
import { resolveBorderStyle } from '@/lib/border-style';
import { resolveColorScheme } from '@/lib/color-schemes';
import type { PersonKey } from '@/lib/household/partner-contact';
import { resolveLayoutStyle } from '@/lib/layout-style';
import {
  getCachedHouseholdContactContext,
  getCachedHouseholdProfiles,
  requireHouseholdUser,
} from '@/lib/supabase/server';
import type {
  BoxBorderStyle,
  ColorSchemeId,
  LayoutStyle,
  ThemeMode,
} from '@/lib/types/domain';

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
  let initialColorScheme: ColorSchemeId = 'wisteria';
  let initialLayoutStyle: LayoutStyle = 'bento';
  let initialThemeMode: ThemeMode = 'system';

  try {
    const [contactContext, profiles] = await Promise.all([
      getCachedHouseholdContactContext(),
      getCachedHouseholdProfiles(),
    ]);

    const currentPersonKey: PersonKey =
      contactContext?.currentPersonKey ?? 'maya';

    if (contactContext) {
      partnerName = contactContext.partnerContact.displayName;
      partnerPersonKey = contactContext.partnerPersonKey;
      phone = contactContext.partnerContact.phone;
      facetimeHandle = contactContext.partnerContact.facetimeHandle;
    }

    const row = profiles.find((p) => p.id === auth.user.id) ?? null;

    initialBorderStyle = resolveBorderStyle(
      row?.border_style,
      currentPersonKey
    );
    initialColorScheme = resolveColorScheme(
      row?.color_scheme,
      currentPersonKey
    );
    initialLayoutStyle = resolveLayoutStyle(row?.layout_style);
    if (
      row?.theme_mode === 'light' ||
      row?.theme_mode === 'dark' ||
      row?.theme_mode === 'system'
    ) {
      initialThemeMode = row.theme_mode;
    }
  } catch {
    // Gracefully fall back if household contacts or appearance columns are not yet configured.
  }

  return (
    <AuthenticatedShell
      currentUserId={auth.user.id}
      partnerPersonKey={partnerPersonKey}
      partnerContact={{ partnerName, phone, facetimeHandle }}
      initialBorderStyle={initialBorderStyle}
      initialColorScheme={initialColorScheme}
      initialLayoutStyle={initialLayoutStyle}
      initialThemeMode={initialThemeMode}
    >
      {children}
    </AuthenticatedShell>
  );
}
