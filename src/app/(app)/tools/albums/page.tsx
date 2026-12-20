import { redirect } from 'next/navigation';
import { AlbumsTool } from '@/components/tools/albums-tool';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type { AlbumPhotoRow, PhotoAlbumRow } from '@/lib/types/domain';

export const dynamic = 'force-dynamic';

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
      .select('*')
      .order('created_at', { ascending: false }),
  ]);

  return (
    <AlbumsTool
      currentUserId={auth.user.id}
      initialAlbums={
        (!albumsRes.error && Array.isArray(albumsRes.data)
          ? albumsRes.data
          : []) as PhotoAlbumRow[]
      }
      initialPhotos={
        (!photosRes.error && Array.isArray(photosRes.data)
          ? photosRes.data
          : []) as AlbumPhotoRow[]
      }
    />
  );
}
