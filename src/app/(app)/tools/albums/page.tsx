import { redirect } from 'next/navigation';
import { AlbumsTool } from '@/components/tools/albums-tool';
import { presignKeysSafe } from '@/lib/storage/server-presign';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type { AlbumPhotoRow, PhotoAlbumRow } from '@/lib/types/domain';

export const dynamic = 'force-dynamic';

const INITIAL_ALBUM_PHOTOS_LIMIT = 24;

export default async function AlbumsPage() {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  const [albumsRes, photosRes] = await Promise.all([
    auth.supabase
      .from('photo_albums')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    auth.supabase
      .from('album_photos')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .limit(INITIAL_ALBUM_PHOTOS_LIMIT),
  ]);

  const initialPhotos = (
    !photosRes.error && Array.isArray(photosRes.data) ? photosRes.data : []
  ) as AlbumPhotoRow[];
  const initialHasMore =
    typeof photosRes.count === 'number'
      ? photosRes.count > initialPhotos.length
      : initialPhotos.length >= INITIAL_ALBUM_PHOTOS_LIMIT;

  const initialMediaUrls = await presignKeysSafe(
    initialPhotos.map((photo) => photo.storage_key)
  );

  return (
    <AlbumsTool
      currentUserId={auth.user.id}
      initialAlbums={
        (!albumsRes.error && Array.isArray(albumsRes.data)
          ? albumsRes.data
          : []) as PhotoAlbumRow[]
      }
      initialPhotos={initialPhotos}
      initialMediaUrls={initialMediaUrls}
      initialHasMore={initialHasMore}
      initialLoadError={Boolean(albumsRes.error || photosRes.error)}
    />
  );
}
