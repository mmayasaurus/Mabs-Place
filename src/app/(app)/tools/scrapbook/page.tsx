import { redirect } from 'next/navigation';
import { ScrapbookTool } from '@/components/tools/scrapbook-tool';
import { normalizeMemoryPhotos } from '@/lib/lists/schemas';
import { presignKeysSafe } from '@/lib/storage/server-presign';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type { ListItemRow, ListRow } from '@/lib/types/domain';

export const dynamic = 'force-dynamic';

export default async function ScrapbookPage() {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  const listsRes = await auth.supabase
    .from('lists')
    .select('*')
    .in('type', ['bucket', 'place'])
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });

  const initialLists = (
    !listsRes.error && Array.isArray(listsRes.data) ? listsRes.data : []
  ) as ListRow[];

  let initialItems: ListItemRow[] = [];
  if (initialLists.length > 0) {
    const listIds = initialLists.map((l) => l.id);
    const itemsRes = await auth.supabase
      .from('list_items')
      .select('*')
      .in('list_id', listIds)
      .order('updated_at', { ascending: false });
    if (!itemsRes.error && Array.isArray(itemsRes.data)) {
      initialItems = itemsRes.data as ListItemRow[];
    }
  }

  const photoKeys: string[] = [];
  for (const item of initialItems) {
    for (const photo of normalizeMemoryPhotos(item.memory_photos)) {
      photoKeys.push(photo.key);
      if (photoKeys.length >= 48) break;
    }
    if (photoKeys.length >= 48) break;
  }

  const initialPhotoUrls =
    photoKeys.length > 0 ? await presignKeysSafe(photoKeys) : {};

  return (
    <ScrapbookTool
      initialLists={initialLists}
      initialItems={initialItems}
      initialPhotoUrls={initialPhotoUrls}
      currentUserId={auth.user.id}
    />
  );
}
