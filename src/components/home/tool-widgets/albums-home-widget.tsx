'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ChevronRight,
  Image,
  MapPin,
} from '@/components/icons';
import { WidgetTitle } from '@/components/home/widget-title';
import { useLayoutStyle } from '@/components/layout/authenticated-shell';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import { PrivatePhoto } from '@/components/tools/private-photo';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import {
  useHomeRealtimeTable,
  type HomeRealtimePayload,
} from '@/components/home/home-realtime-context';
import type {
  AlbumPhotoRow,
  HomeWidgetSize,
  PhotoAlbumRow,
} from '@/lib/types/domain';

export interface AlbumsHomeWidgetProps {
  size: HomeWidgetSize;
  initialAlbums: PhotoAlbumRow[];
  initialPhotos: AlbumPhotoRow[];
  serverLoaded?: boolean;
}

export function AlbumsHomeWidget({
  size,
  initialAlbums,
  initialPhotos,
  serverLoaded = true,
}: AlbumsHomeWidgetProps) {
  const [albums, setAlbums] = useState<PhotoAlbumRow[]>(initialAlbums);
  const [photos, setPhotos] = useState<AlbumPhotoRow[]>(initialPhotos);
  const [selectedAlbumId, setSelectedAlbumId] = useState<string>('all');
  const [featuredIndex, setFeaturedIndex] = useState(0);

  useEffect(() => {
    if (serverLoaded) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    let cancelled = false;
    void (async () => {
      try {
        const [aRes, pRes] = await Promise.all([
          supabase.from('photo_albums').select('*').order('sort_order', { ascending: true }),
          supabase
            .from('album_photos')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(12),
        ]);
        if (!cancelled) {
          if (!aRes.error && Array.isArray(aRes.data)) {
            setAlbums(aRes.data as PhotoAlbumRow[]);
          }
          if (!pRes.error && Array.isArray(pRes.data)) {
            setPhotos(pRes.data as AlbumPhotoRow[]);
          }
        }
      } catch {
        // Ignore transient offline error.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [serverLoaded]);

  const handleRealtimeAlbum = (payload: HomeRealtimePayload) => {
    if (payload.eventType === 'INSERT') {
      const row = payload.new as PhotoAlbumRow;
      setAlbums((prev) =>
        prev.some((album) => album.id === row.id) ? prev : [...prev, row]
      );
    } else if (payload.eventType === 'UPDATE') {
      const row = payload.new as PhotoAlbumRow;
      setAlbums((prev) =>
        prev.map((album) => (album.id === row.id ? row : album))
      );
    } else if (payload.eventType === 'DELETE') {
      const id = (payload.old as { id?: string }).id;
      if (id) setAlbums((prev) => prev.filter((album) => album.id !== id));
    }
  };

  const handleRealtimePhoto = (payload: HomeRealtimePayload) => {
    if (payload.eventType === 'INSERT') {
      const row = payload.new as AlbumPhotoRow;
      setPhotos((prev) =>
        prev.some((photo) => photo.id === row.id) ? prev : [row, ...prev]
      );
    } else if (payload.eventType === 'UPDATE') {
      const row = payload.new as AlbumPhotoRow;
      setPhotos((prev) =>
        prev.map((photo) => (photo.id === row.id ? row : photo))
      );
    } else if (payload.eventType === 'DELETE') {
      const id = (payload.old as { id?: string }).id;
      if (id) setPhotos((prev) => prev.filter((photo) => photo.id !== id));
    }
  };

  const albumsMultiplexed = useHomeRealtimeTable(
    'photo_albums',
    handleRealtimeAlbum
  );
  const photosMultiplexed = useHomeRealtimeTable(
    'album_photos',
    handleRealtimePhoto
  );
  const isMultiplexed = albumsMultiplexed && photosMultiplexed;

  useEffect(() => {
    if (isMultiplexed) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('mabs-home-albums-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'photo_albums' },
        (payload) => handleRealtimeAlbum(payload as HomeRealtimePayload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'album_photos' },
        (payload) => handleRealtimePhoto(payload as HomeRealtimePayload)
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isMultiplexed]);

  const filteredPhotos = useMemo(() => {
    if (size === 'lg' && selectedAlbumId !== 'all') {
      return photos.filter((photo) => photo.album_id === selectedAlbumId);
    }
    return photos;
  }, [photos, selectedAlbumId, size]);

  const { layoutStyle } = useLayoutStyle();
  const isBento = layoutStyle === 'bento';

  const safeIndex =
    filteredPhotos.length > 0 ? featuredIndex % filteredPhotos.length : 0;
  const featured = filteredPhotos[safeIndex] ?? null;

  if (size === 'xs' || size === 'sm' || size === 'tall') {
    const isXs = size === 'xs';
    const isTall = size === 'tall';
    if (!featured) {
      return (
        <Link
          href="/tools/albums"
          className={`vine-box-sm flex h-full min-w-0 items-center justify-center gap-2 rounded-3xl bg-surface shadow-xs transition hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
            isXs
              ? 'min-h-[92px] flex-row p-2.5 text-left'
              : isTall
                ? 'min-h-[280px] flex-col p-3.5 text-center'
                : isBento
                  ? 'min-h-[138px] flex-col p-2.5 text-center'
                  : 'min-h-[172px] flex-col p-3.5 text-center'
          }`}
        >
          <MabelIllustration
            mood="peeking"
            size={isXs ? 36 : isTall ? 60 : isBento ? 46 : 56}
            label="Photo Albums"
          />
          <div className={isXs ? 'min-w-0 flex-1' : 'w-full min-w-0'}>
            <WidgetTitle as="p" className="text-xs font-bold text-ink">
              Photo Albums
            </WidgetTitle>
            <p className="truncate text-[10px] font-medium text-ink-muted">
              Add photos
            </p>
          </div>
        </Link>
      );
    }

    const subtitle =
      featured.caption.trim() ||
      (featured.people_tags.length > 0
        ? featured.people_tags.join(', ')
        : 'Photo Albums');

    return (
      <article
        className={`vine-box-sm relative flex h-full w-full min-w-0 overflow-hidden rounded-3xl bg-surface shadow-xs ${
          isXs
            ? 'min-h-[92px]'
            : isTall
              ? 'min-h-[280px]'
              : isBento
                ? 'aspect-square min-h-[138px]'
                : 'aspect-square min-h-[172px]'
        }`}
      >
        <Link
          href="/tools/albums"
          className="relative block h-full w-full overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sage"
        >
          <PrivatePhoto
            storageKey={featured.storage_key}
            alt={featured.caption || featured.file_name || 'Shared album photo'}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-2.5 pt-6 pb-2">
            <p className="truncate text-[11px] font-semibold text-white">
              {subtitle}
            </p>
            {isTall && (featured.people_tags.length > 0 || featured.location_tag) && (
              <div className="mt-1 flex flex-wrap items-center gap-1">
                {featured.people_tags.slice(0, 3).map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full bg-white/25 px-1.5 py-0.5 text-[9px] font-semibold text-white"
                  >
                    {tag}
                  </span>
                ))}
                {featured.location_tag && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-white/25 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                    <MapPin className="h-2.5 w-2.5" aria-hidden="true" />
                    {featured.location_tag}
                  </span>
                )}
              </div>
            )}
          </div>
        </Link>

        {!isXs && filteredPhotos.length > 1 && (
          <button
            type="button"
            onClick={() => setFeaturedIndex((prev) => prev + 1)}
            aria-label="Next photo"
            className="absolute top-2 right-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white transition hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </article>
    );
  }

  return (
    <article
      className={`vine-box flex h-full min-w-0 flex-col rounded-3xl bg-surface shadow-xs ${
        isBento ? 'p-3' : 'p-4 sm:p-5'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-blush-soft text-ink">
            <Image className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <WidgetTitle as="h3" className="text-base font-bold text-ink">
              Photo Albums
            </WidgetTitle>
            <p className="truncate text-[11px] font-medium text-ink-muted">
              {photos.length} {photos.length === 1 ? 'photo' : 'photos'} ·{' '}
              {albums.length} {albums.length === 1 ? 'album' : 'albums'}
            </p>
          </div>
        </div>

        <Link
          href="/tools/albums"
          className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold text-sage-ink transition hover:bg-sage-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
        >
          Open
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {size === 'lg' && albums.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              setSelectedAlbumId('all');
              setFeaturedIndex(0);
            }}
            className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
              selectedAlbumId === 'all'
                ? 'bg-sage-ink text-white dark:bg-sage dark:text-canvas'
                : 'bg-canvas text-ink-muted hover:bg-sage-soft hover:text-sage-ink'
            }`}
          >
            All
          </button>
          {albums.slice(0, 5).map((album) => (
            <button
              key={album.id}
              type="button"
              onClick={() => {
                setSelectedAlbumId(album.id);
                setFeaturedIndex(0);
              }}
              className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                selectedAlbumId === album.id
                  ? 'bg-sage-ink text-white dark:bg-sage dark:text-canvas'
                  : 'bg-canvas text-ink-muted hover:bg-sage-soft hover:text-sage-ink'
              }`}
            >
              {album.title}
            </button>
          ))}
        </div>
      )}

      {filteredPhotos.length === 0 ? (
        <div className="mt-3 flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border-subtle bg-canvas/60 px-3 py-5 text-center">
          <MabelIllustration mood="peeking" size={64} label="No photos yet" />
          <p className="text-xs text-ink-muted">
            No photos in this album yet.
          </p>
        </div>
      ) : size === 'md' ? (
        <div
          className={
            isBento
              ? 'mabs-rail mt-2.5 gap-2 pb-0.5'
              : 'mt-3 grid grid-cols-3 gap-2'
          }
        >
          {filteredPhotos.slice(0, isBento ? 6 : 3).map((photo) => (
            <Link
              key={photo.id}
              href="/tools/albums"
              className={`flex min-w-0 flex-col gap-1 rounded-2xl bg-canvas p-1 transition hover:bg-surface-muted ${
                isBento ? 'w-[104px] shrink-0 snap-start' : ''
              }`}
            >
              <div className="aspect-square w-full overflow-hidden rounded-xl bg-surface-muted">
                <PrivatePhoto
                  storageKey={photo.storage_key}
                  alt={photo.caption || photo.file_name || 'Shared photo'}
                  className="h-full w-full object-cover"
                />
              </div>
              <p className="truncate text-[11px] font-semibold text-ink">
                {photo.caption || photo.people_tags[0] || 'Memory'}
              </p>
              {photo.people_tags.length > 0 && (
                <p className="truncate text-[10px] text-ink-muted">
                  {photo.people_tags.slice(0, 2).join(', ')}
                </p>
              )}
            </Link>
          ))}
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-2.5">
          {featured && (
            <Link
              href="/tools/albums"
              className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl bg-surface-muted"
            >
              <PrivatePhoto
                storageKey={featured.storage_key}
                alt={featured.caption || featured.file_name || 'Featured photo'}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 flex flex-col gap-1 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-3 pt-8 pb-2.5 text-white">
                {featured.caption && (
                  <p className="line-clamp-1 text-sm font-bold">
                    {featured.caption}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-1.5">
                  {featured.people_tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-white/25 px-2 py-0.5 text-[10px] font-semibold"
                    >
                      {tag}
                    </span>
                  ))}
                  {featured.location_tag && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-white/25 px-2 py-0.5 text-[10px] font-semibold">
                      <MapPin className="h-2.5 w-2.5" aria-hidden="true" />
                      {featured.location_tag}
                    </span>
                  )}
                </div>
              </div>
            </Link>
          )}

          {filteredPhotos.length > 1 && (
            <div className="grid grid-cols-4 gap-2">
              {filteredPhotos.slice(0, 4).map((photo, idx) => (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => setFeaturedIndex(idx)}
                  aria-label={`Preview photo ${photo.caption || idx + 1}`}
                  aria-pressed={idx === safeIndex}
                  className={`aspect-square overflow-hidden rounded-xl border-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                    idx === safeIndex
                      ? 'border-sage shadow-xs'
                      : 'border-transparent opacity-80 hover:opacity-100'
                  }`}
                >
                  <PrivatePhoto
                    storageKey={photo.storage_key}
                    alt={photo.caption || photo.file_name || 'Album thumbnail'}
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
