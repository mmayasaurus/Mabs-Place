import { redirect } from 'next/navigation';
import { ChatThread } from '@/components/chat/chat-thread';
import { presignKeysSafe } from '@/lib/storage/server-presign';
import {
  getCachedHouseholdContactContext,
  requireHouseholdUser,
} from '@/lib/supabase/server';
import type { ChatMessageRow } from '@/lib/types/domain';

const INITIAL_MESSAGE_LIMIT = 100;

export default async function ChatPage() {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  const [contactContext, profilesRes, messagesRes] = await Promise.all([
    getCachedHouseholdContactContext().catch(() => null),
    auth.supabase.from('profiles').select('id, display_name, email'),
    auth.supabase
      .from('chat_messages')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(INITIAL_MESSAGE_LIMIT),
  ]);

  const profilesById: Record<string, string> = {};
  const currentUserIdSet = new Set<string>(
    contactContext?.currentUserIds ?? [auth.user.id]
  );
  let currentUserName = 'You';
  let partnerId: string | null = contactContext?.partnerUserIds[0] ?? null;
  let partnerName = contactContext?.partnerContact.displayName?.trim() || 'Partner';

  if (!profilesRes.error && Array.isArray(profilesRes.data)) {
    for (const raw of profilesRes.data) {
      const row = raw as { id?: string; display_name?: string };
      if (typeof row.id !== 'string') continue;
      const displayName =
        typeof row.display_name === 'string' && row.display_name.trim()
          ? row.display_name.trim()
          : 'Household';
      profilesById[row.id] = displayName;
      if (row.id === auth.user.id) {
        currentUserName = displayName;
      } else if (!currentUserIdSet.has(row.id) && !partnerId) {
        partnerId = row.id;
        if (!contactContext?.partnerContact.displayName?.trim()) {
          partnerName = displayName;
        }
      }
    }
  }

  if (partnerId && partnerName && partnerName !== 'Partner') {
    profilesById[partnerId] = partnerName;
  }

  const serverLoaded = !messagesRes.error && Array.isArray(messagesRes.data);
  const initialMessages = serverLoaded
    ? ([...(messagesRes.data as ChatMessageRow[])].reverse())
    : [];

  const initialMediaUrls = await presignKeysSafe(
    initialMessages.map((msg) => msg.media_key)
  );

  return (
    <ChatThread
      initialMessages={initialMessages}
      initialMediaUrls={initialMediaUrls}
      currentUserId={auth.user.id}
      currentUserName={currentUserName}
      partnerId={partnerId}
      partnerName={partnerName}
      profilesById={profilesById}
      serverLoaded={serverLoaded}
    />
  );
}
