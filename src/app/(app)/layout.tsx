import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { AuthenticatedShell } from '@/components/layout/authenticated-shell';
import { resolveBackgroundStyle } from '@/lib/background-style';
import { resolveBorderStyle } from '@/lib/border-style';
import { resolveColorScheme } from '@/lib/color-schemes';
import {
  buildHouseholdMemberProfile,
  type HouseholdMemberProfile,
} from '@/lib/household/member-profiles';
import type { PersonKey } from '@/lib/household/partner-contact';
import { resolveLayoutStyle } from '@/lib/layout-style';
import { presignKeysSafe } from '@/lib/storage/server-presign';
import {
  getCachedHouseholdContactContext,
  getCachedHouseholdProfiles,
  requireHouseholdUser,
} from '@/lib/supabase/server';
import type {
  BackgroundStyle,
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
  let currentPersonKey: PersonKey = 'maya';
  let partnerPersonKey: PersonKey | undefined;
  let phone: string | null = null;
  let facetimeHandle: string | null = null;
  let initialBorderStyle: BoxBorderStyle = 'vines';
  let initialColorScheme: ColorSchemeId = 'wisteria';
  let initialLayoutStyle: LayoutStyle = 'bento';
  let initialBackgroundStyle: BackgroundStyle = 'solid';
  let initialThemeMode: ThemeMode = 'system';
  let initialMemberProfiles: Record<PersonKey, HouseholdMemberProfile> = {
    maya: buildHouseholdMemberProfile('maya', null, null),
    sheridan: buildHouseholdMemberProfile('sheridan', null, null),
  };
  let userIdToPersonKey: Record<string, PersonKey> = {
    [auth.user.id]: 'maya',
  };

  try {
    const [contactContext, profiles] = await Promise.all([
      getCachedHouseholdContactContext(),
      getCachedHouseholdProfiles(),
    ]);

    currentPersonKey = contactContext?.currentPersonKey ?? 'maya';

    if (contactContext) {
      partnerName = contactContext.partnerContact.displayName;
      partnerPersonKey = contactContext.partnerPersonKey;
      phone = contactContext.partnerContact.phone;
      facetimeHandle = contactContext.partnerContact.facetimeHandle;
      userIdToPersonKey = contactContext.userIdToPersonKey;

      const presigned = await presignKeysSafe(
        [
          contactContext.memberProfiles.maya.avatarKey,
          contactContext.memberProfiles.sheridan.avatarKey,
        ],
        4
      );
      initialMemberProfiles = {
        maya: {
          ...contactContext.memberProfiles.maya,
          avatarUrl: contactContext.memberProfiles.maya.avatarKey
            ? presigned[contactContext.memberProfiles.maya.avatarKey] ?? null
            : contactContext.memberProfiles.maya.avatarUrl,
        },
        sheridan: {
          ...contactContext.memberProfiles.sheridan,
          avatarUrl: contactContext.memberProfiles.sheridan.avatarKey
            ? presigned[contactContext.memberProfiles.sheridan.avatarKey] ?? null
            : contactContext.memberProfiles.sheridan.avatarUrl,
        },
      };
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
    initialBackgroundStyle = resolveBackgroundStyle(row?.background_style);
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
      currentPersonKey={currentPersonKey}
      partnerPersonKey={partnerPersonKey}
      partnerContact={{ partnerName, phone, facetimeHandle }}
      initialBorderStyle={initialBorderStyle}
      initialColorScheme={initialColorScheme}
      initialLayoutStyle={initialLayoutStyle}
      initialBackgroundStyle={initialBackgroundStyle}
      initialThemeMode={initialThemeMode}
      initialMemberProfiles={initialMemberProfiles}
      userIdToPersonKey={userIdToPersonKey}
    >
      {children}
    </AuthenticatedShell>
  );
}
