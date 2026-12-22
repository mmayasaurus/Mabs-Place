import { redirect } from 'next/navigation';
import { ProfilePageClient } from '@/components/profile/profile-page-client';
import {
  buildHouseholdMemberProfile,
  isPersonKeyParam,
  type HouseholdMemberProfile,
} from '@/lib/household/member-profiles';
import type { PersonKey } from '@/lib/household/partner-contact';
import { presignKeysSafe } from '@/lib/storage/server-presign';
import {
  getCachedHouseholdContactContext,
  requireHouseholdUser,
} from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function ProfileMemberPage({
  params,
}: {
  params: Promise<{ person: string }>;
}) {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  const { person } = await params;
  if (!isPersonKeyParam(person)) {
    redirect('/profile');
  }

  const contactCtx = await getCachedHouseholdContactContext().catch(() => null);
  const currentPersonKey: PersonKey = contactCtx?.currentPersonKey ?? 'maya';

  const baseProfiles: Record<PersonKey, HouseholdMemberProfile> = contactCtx
    ? contactCtx.memberProfiles
    : {
        maya: buildHouseholdMemberProfile('maya', null, null),
        sheridan: buildHouseholdMemberProfile('sheridan', null, null),
      };

  const avatarKeys = [baseProfiles.maya.avatarKey, baseProfiles.sheridan.avatarKey];
  const targetUserIds =
    person === currentPersonKey
      ? contactCtx?.currentUserIds ?? [auth.user.id]
      : contactCtx?.partnerUserIds ?? [];

  const [presignedMap, checkedRes, messagesRes, journalRes, recipesRes] =
    await Promise.all([
      presignKeysSafe(avatarKeys, 4),
      targetUserIds.length > 0
        ? auth.supabase
            .from('list_items')
            .select('id', { count: 'exact', head: true })
            .eq('is_checked', true)
            .in('checked_by', targetUserIds)
        : Promise.resolve({ count: 0, error: null }),
      targetUserIds.length > 0
        ? auth.supabase
            .from('chat_messages')
            .select('id', { count: 'exact', head: true })
            .in('sender_id', targetUserIds)
        : Promise.resolve({ count: 0, error: null }),
      targetUserIds.length > 0
        ? auth.supabase
            .from('journal_entries')
            .select('id', { count: 'exact', head: true })
            .in('author_id', targetUserIds)
        : Promise.resolve({ count: 0, error: null }),
      targetUserIds.length > 0
        ? auth.supabase
            .from('recipes')
            .select('id', { count: 'exact', head: true })
            .in('created_by', targetUserIds)
        : Promise.resolve({ count: 0, error: null }),
    ]);

  const initialProfiles: Record<PersonKey, HouseholdMemberProfile> = {
    maya: {
      ...baseProfiles.maya,
      avatarUrl: baseProfiles.maya.avatarKey
        ? presignedMap[baseProfiles.maya.avatarKey] ?? null
        : baseProfiles.maya.avatarUrl,
    },
    sheridan: {
      ...baseProfiles.sheridan,
      avatarUrl: baseProfiles.sheridan.avatarKey
        ? presignedMap[baseProfiles.sheridan.avatarKey] ?? null
        : baseProfiles.sheridan.avatarUrl,
    },
  };

  return (
    <ProfilePageClient
      viewedPersonKey={person}
      currentPersonKey={currentPersonKey}
      currentUserId={auth.user.id}
      initialProfiles={initialProfiles}
      stats={{
        completedItems: checkedRes.count ?? 0,
        messagesSent: messagesRes.count ?? 0,
        journalEntries: journalRes.count ?? 0,
        recipesAdded: recipesRes.count ?? 0,
      }}
    />
  );
}
