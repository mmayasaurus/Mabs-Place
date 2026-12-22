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
    .select('*, list_items(*)')
    .in('type', ['bucket', 'place'])
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });

  const rawLists = (
    !listsRes.error && Array.isArray(listsRes.data) ? listsRes.data : []
  ) as Array<ListRow & { list_items?: ListItemRow[] }>;

  const initialLists: ListRow[] = [];
  const initialItems: ListItemRow[] = [];
  for (const raw of rawLists) {
    const { list_items: embeddedItems, ...listOnly } = raw;
    initialLists.push(listOnly);
    if (Array.isArray(embeddedItems)) {
      initialItems.push(...embeddedItems);
    }
  }
  initialItems.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));

  // Prioritize checked items' memory photos for SSR presigning so they paint instantly.
  const photoKeys: string[] = [];
  const sortedForPresign = [
    ...initialItems.filter((item) => item.is_checked),
    ...initialItems.filter((item) => !item.is_checked),
  ];
  for (const item of sortedForPresign) {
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
