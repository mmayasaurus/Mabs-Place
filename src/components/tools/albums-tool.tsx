'use client';

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Image,
  MapPin,
  Plus,
  Search,
  Tag,
  Trash2,
  X,
} from '@/components/icons';
import { PrivatePhoto } from '@/components/tools/private-photo';
import { ToolBackHeader } from '@/components/tools/tool-back-header';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useDialogA11y } from '@/hooks/use-dialog-a11y';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import {
  deleteStorageObject,
  fetchPresignedUrlsBatch,
  seedPresignedUrlCache,
  uploadHouseholdImage,
} from '@/lib/storage/client-upload';
import type { AlbumPhotoRow, PhotoAlbumRow } from '@/lib/types/domain';

const QUICK_PEOPLE = ['Maya', 'Sheridan', 'Mabel'] as const;

export interface AlbumsToolProps {
  currentUserId: string;
  initialAlbums: PhotoAlbumRow[];
  initialPhotos: AlbumPhotoRow[];
  initialMediaUrls?: Record<string, string>;
  initialHasMore?: boolean;
  initialLoadError?: boolean;
}

const ALBUM_PAGE_SIZE = 24;

function normalizeTag(raw: string): string {
  return raw.trim();
}

export function AlbumsTool({
  currentUserId,
  initialAlbums,
  initialPhotos,
  initialMediaUrls,
  initialHasMore = false,
  initialLoadError = false,
}: AlbumsToolProps) {
  const [albums, setAlbums] = useState<PhotoAlbumRow[]>(initialAlbums);
  const [photos, setPhotos] = useState<AlbumPhotoRow[]>(initialPhotos);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState(initialLoadError);

  useEffect(() => {
    if (initialMediaUrls && Object.keys(initialMediaUrls).length > 0) {
      seedPresignedUrlCache(initialMediaUrls);
    }
  }, [initialMediaUrls]);
  const [activeAlbumId, setActiveAlbumId] = useState<string>('all');
  const [personFilter, setPersonFilter] = useState<string>('all');
  const [locationFilter, setLocationFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  // Create album form
  const [creatingAlbum, setCreatingAlbum] = useState(false);
  const [newAlbumTitle, setNewAlbumTitle] = useState('');
  const [newAlbumDesc, setNewAlbumDesc] = useState('');

  // Upload drawer
  const [uploadingOpen, setUploadingOpen] = useState(false);
  const [uploadAlbumId, setUploadAlbumId] = useState(
    initialAlbums[0]?.id ?? ''
  );
  const [uploadCaption, setUploadCaption] = useState('');
  const [uploadPeople, setUploadPeople] = useState<string[]>(['Mabel']);
  const [customPersonInput, setCustomPersonInput] = useState('');
  const [uploadLocation, setUploadLocation] = useState('');
  const [uploadTakenOn, setUploadTakenOn] = useState('');
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Lightbox + tag editor
  const [lightboxId, setLightboxId] = useState<string | null>(null);
  const [editingPhoto, setEditingPhoto] = useState(false);
  const [editCaption, setEditCaption] = useState('');
  const [editPeople, setEditPeople] = useState<string[]>([]);
  const [editCustomPerson, setEditCustomPerson] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [pendingDeletePhoto, setPendingDeletePhoto] = useState<AlbumPhotoRow | null>(null);
  const lightboxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('mabs-albums-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'photo_albums' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const row = payload.new as PhotoAlbumRow;
            setAlbums((prev) =>
              prev.some((a) => a.id === row.id) ? prev : [...prev, row]
            );
          } else if (payload.eventType === 'UPDATE') {
            const row = payload.new as PhotoAlbumRow;
            setAlbums((prev) => prev.map((a) => (a.id === row.id ? row : a)));
          } else if (payload.eventType === 'DELETE') {
            const id = (payload.old as { id?: string }).id;
            if (id) {
              setAlbums((prev) => prev.filter((a) => a.id !== id));
              setUploadAlbumId((cur) => (cur === id ? '' : cur));
            }
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'album_photos' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const row = payload.new as AlbumPhotoRow;
            setPhotos((prev) =>
              prev.some((p) => p.id === row.id) ? prev : [row, ...prev]
            );
          } else if (payload.eventType === 'UPDATE') {
            const row = payload.new as AlbumPhotoRow;
            setPhotos((prev) => prev.map((p) => (p.id === row.id ? row : p)));
          } else if (payload.eventType === 'DELETE') {
            const id = (payload.old as { id?: string }).id;
            if (id) setPhotos((prev) => prev.filter((p) => p.id !== id));
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  const allPeopleTags = useMemo(() => {
    const set = new Set<string>(QUICK_PEOPLE);
    for (const p of photos) {
      for (const tag of p.people_tags ?? []) {
        if (tag.trim()) set.add(tag.trim());
      }
    }
    return Array.from(set);
  }, [photos]);

  const allLocationTags = useMemo(() => {
    const set = new Set<string>();
    for (const p of photos) {
      if (p.location_tag?.trim()) set.add(p.location_tag.trim());
    }
    return Array.from(set);
  }, [photos]);

  const filteredPhotos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return photos.filter((photo) => {
      if (activeAlbumId !== 'all' && photo.album_id !== activeAlbumId) {
        return false;
      }
      if (
        personFilter !== 'all' &&
        !(photo.people_tags ?? []).some(
          (t) => t.toLowerCase() === personFilter.toLowerCase()
        )
      ) {
        return false;
      }
      if (
        locationFilter !== 'all' &&
        (photo.location_tag ?? '').toLowerCase() !== locationFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        photo.caption.toLowerCase().includes(q) ||
        (photo.location_tag ?? '').toLowerCase().includes(q) ||
        (photo.people_tags ?? []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [photos, activeAlbumId, personFilter, locationFilter, search]);

  const lightboxIndex = useMemo(
    () =>
      lightboxId ? filteredPhotos.findIndex((p) => p.id === lightboxId) : -1,
    [filteredPhotos, lightboxId]
  );
  const lightboxPhoto =
    lightboxIndex >= 0 ? filteredPhotos[lightboxIndex] : null;

  useDialogA11y({
    open: Boolean(lightboxPhoto) && !pendingDeletePhoto,
    onClose: () => setLightboxId(null),
    containerRef: lightboxRef,
  });

  useEffect(() => {
    if (!lightboxPhoto || pendingDeletePhoto) return;
    const handleArrowKeys = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (event.key === 'ArrowLeft' && lightboxIndex > 0) {
        event.preventDefault();
        openLightbox(filteredPhotos[lightboxIndex - 1]);
      } else if (
        event.key === 'ArrowRight' &&
        lightboxIndex < filteredPhotos.length - 1
      ) {
        event.preventDefault();
        openLightbox(filteredPhotos[lightboxIndex + 1]);
      }
    };
    window.addEventListener('keydown', handleArrowKeys);
    return () => window.removeEventListener('keydown', handleArrowKeys);
  }, [lightboxPhoto, lightboxIndex, filteredPhotos, pendingDeletePhoto]);

  function toggleTagInList(
    list: string[],
    tag: string,
    setter: (next: string[]) => void
  ) {
    const exists = list.some((t) => t.toLowerCase() === tag.toLowerCase());
    if (exists) {
      setter(list.filter((t) => t.toLowerCase() !== tag.toLowerCase()));
    } else {
      setter([...list, tag]);
    }
  }

  function addCustomTags(
    raw: string,
    current: string[],
    setter: (next: string[]) => void,
    clearInput: () => void
  ) {
    const pieces = raw
      .split(',')
      .map(normalizeTag)
      .filter(Boolean);
    if (pieces.length === 0) return;
    const next = [...current];
    for (const p of pieces) {
      if (!next.some((existing) => existing.toLowerCase() === p.toLowerCase())) {
        next.push(p);
      }
    }
    setter(next);
    clearInput();
  }

  async function handleCreateAlbum(e: FormEvent) {
    e.preventDefault();
    const title = newAlbumTitle.trim();
    if (!title) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    const maxSort = albums.reduce(
      (max, a) => (a.sort_order > max ? a.sort_order : max),
      0
    );
    const { data, error } = await supabase
      .from('photo_albums')
      .insert({
        title,
        description: newAlbumDesc.trim() || null,
        sort_order: maxSort + 1,
        created_by: currentUserId || null,
      })
      .select('*')
      .single();
    if (error || !data) {
      setNotice("Couldn't create album right now.");
      return;
    }
    const created = data as PhotoAlbumRow;
    setAlbums((prev) => (prev.some((a) => a.id === created.id) ? prev : [...prev, created]));
    setActiveAlbumId(created.id);
    setUploadAlbumId(created.id);
    setNewAlbumTitle('');
    setNewAlbumDesc('');
    setCreatingAlbum(false);
  }

  function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    setPendingFiles((prev) => [...prev, ...files]);
  }

  async function handleUploadSubmit(e: FormEvent) {
    e.preventDefault();
    if (pendingFiles.length === 0) {
      setNotice('Pick one or more photos first.');
      return;
    }
    const targetAlbumId = uploadAlbumId || albums[0]?.id;
    if (!targetAlbumId) {
      setNotice('Create an album first.');
      return;
    }
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setNotice('Reconnect to upload photos.');
      return;
    }

    const finalPeople = [...uploadPeople];
    if (customPersonInput.trim()) {
      for (const extra of customPersonInput.split(',').map(normalizeTag).filter(Boolean)) {
        if (!finalPeople.some((x) => x.toLowerCase() === extra.toLowerCase())) {
          finalPeople.push(extra);
        }
      }
    }

    setIsUploading(true);
    setNotice(null);
    const filesToUpload = [...pendingFiles];
    let uploadedCount = 0;
    try {
      for (const file of filesToUpload) {
        const up = await uploadHouseholdImage(file);
        const { data, error } = await supabase
          .from('album_photos')
          .insert({
            album_id: targetAlbumId,
            storage_key: up.key,
            file_name: up.fileName,
            caption: uploadCaption.trim(),
            people_tags: finalPeople,
            location_tag: uploadLocation.trim() || null,
            taken_on: uploadTakenOn || null,
            uploaded_by: currentUserId || null,
          })
          .select('*')
          .single();
        if (error || !data) throw error;
        const created = data as AlbumPhotoRow;
        uploadedCount += 1;
        setPhotos((prev) =>
          prev.some((p) => p.id === created.id) ? prev : [created, ...prev]
        );
        // Remove succeeded file immediately so retrying after a partial failure skips it.
        setPendingFiles((prev) => prev.filter((item) => item !== file));
      }

      setUploadCaption('');
      setCustomPersonInput('');
      setUploadLocation('');
      setUploadTakenOn('');
      setUploadingOpen(false);
      setNotice(
        `Uploaded ${uploadedCount} ${uploadedCount === 1 ? 'photo' : 'photos'}!`
      );
    } catch (err) {
      setNotice(
        uploadedCount > 0
          ? `Uploaded ${uploadedCount} photo${uploadedCount === 1 ? '' : 's'}, then hit an error: ${err instanceof Error ? err.message : 'Upload failed.'}`
          : err instanceof Error
            ? err.message
            : 'Upload failed.'
      );
    } finally {
      setIsUploading(false);
    }
  }

  function openLightbox(photo: AlbumPhotoRow) {
    setLightboxId(photo.id);
    setEditingPhoto(false);
    setEditCaption(photo.caption);
    setEditPeople(photo.people_tags ?? []);
    setEditCustomPerson('');
    setEditLocation(photo.location_tag ?? '');
  }

  async function handleSavePhotoMeta(e: FormEvent) {
    e.preventDefault();
    if (!lightboxPhoto) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    const finalPeople = [...editPeople];
    if (editCustomPerson.trim()) {
      for (const extra of editCustomPerson.split(',').map(normalizeTag).filter(Boolean)) {
        if (!finalPeople.some((x) => x.toLowerCase() === extra.toLowerCase())) {
          finalPeople.push(extra);
        }
      }
    }
    const { data, error } = await supabase
      .from('album_photos')
      .update({
        caption: editCaption.trim(),
        people_tags: finalPeople,
        location_tag: editLocation.trim() || null,
      })
      .eq('id', lightboxPhoto.id)
      .select('*')
      .single();
    if (!error && data) {
      const updated = data as AlbumPhotoRow;
      setPhotos((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setEditingPhoto(false);
    }
  }

  async function handleDeletePhoto(id: string) {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    const target = photos.find((p) => p.id === id);
    const { error } = await supabase.from('album_photos').delete().eq('id', id);
    if (error) {
      setNotice("Couldn't delete that photo right now.");
      return;
    }
    setPhotos((prev) => prev.filter((p) => p.id !== id));
    setLightboxId(null);
    if (target?.storage_key) {
      void deleteStorageObject(target.storage_key);
    }
  }

  async function handleLoadMorePhotos() {
    if (loadingMore || !hasMore) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    setLoadingMore(true);
    try {
      const offset = photos.length;
      const { data, error } = await supabase
        .from('album_photos')
        .select('*')
        .order('created_at', { ascending: false })
        .range(offset, offset + ALBUM_PAGE_SIZE - 1);
      if (error || !Array.isArray(data)) return;
      const batch = data as AlbumPhotoRow[];
      setHasMore(batch.length >= ALBUM_PAGE_SIZE);
      if (batch.length > 0) {
        void fetchPresignedUrlsBatch(batch.map((p) => p.storage_key));
        setPhotos((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...batch.filter((p) => !seen.has(p.id))];
        });
      }
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ToolBackHeader
        title="Shared Photo Albums"
        subtitle="Tag Maya, Sheridan, Mabel, friends & places"
        icon={<Image className="h-6 w-6" aria-hidden="true" />}
        action={
          <>
            <button
              type="button"
              onClick={() => setCreatingAlbum((v) => !v)}
              className="inline-flex h-9 items-center gap-1 rounded-full border border-border-subtle bg-canvas px-3 text-xs font-semibold text-ink hover:bg-surface-muted"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Album
            </button>
            <button
              type="button"
              onClick={() => setUploadingOpen((v) => !v)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-sage-ink px-3.5 text-xs font-semibold text-white hover:opacity-90 dark:bg-sage dark:text-canvas"
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              Upload
            </button>
          </>
        }
      />

      {notice && (
        <div
          role="status"
          className="rounded-2xl border border-sage/35 bg-sage-soft/60 px-4 py-2 text-xs font-medium text-ink"
        >
          {notice}
        </div>
      )}

      {/* Create Album Panel */}
      {creatingAlbum && (
        <form
          onSubmit={(e) => void handleCreateAlbum(e)}
          className="vine-box flex flex-col gap-2.5 rounded-3xl bg-surface p-4 shadow-xs"
        >
          <h2 className="text-sm font-bold text-ink">New shared album</h2>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              value={newAlbumTitle}
              onChange={(e) => setNewAlbumTitle(e.target.value)}
              placeholder="Album title (e.g. Trips, Summer 2026)"
              aria-label="New album title"
              className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink"
            />
            <input
              type="text"
              value={newAlbumDesc}
              onChange={(e) => setNewAlbumDesc(e.target.value)}
              placeholder="Short description (optional)"
              aria-label="New album description"
              className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreatingAlbum(false)}
              className="rounded-full border border-border-subtle bg-canvas px-3.5 py-1.5 text-xs font-semibold text-ink-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-full bg-sage-ink px-4 py-1.5 text-xs font-semibold text-white dark:bg-sage dark:text-canvas"
            >
              Create
            </button>
          </div>
        </form>
      )}

      {/* Upload Photos Panel */}
      {uploadingOpen && (
        <form
          onSubmit={(e) => void handleUploadSubmit(e)}
          className="vine-box flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-xs sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-ink">Upload photos</h2>
            <button
              type="button"
              aria-label="Close upload form"
              onClick={() => setUploadingOpen(false)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface-muted text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleFileSelect}
            className="sr-only"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex min-h-20 flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-sage/60 bg-canvas p-4 text-xs font-semibold text-sage-ink hover:bg-sage-soft/30"
          >
            <Camera className="h-6 w-6" aria-hidden="true" />
            <span>
              {pendingFiles.length > 0
                ? `${pendingFiles.length} ${pendingFiles.length === 1 ? 'photo' : 'photos'} selected — tap to add more`
                : 'Tap to choose photos from your phone'}
            </span>
          </button>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              Album
              <select
                value={uploadAlbumId}
                onChange={(e) => setUploadAlbumId(e.target.value)}
                className="rounded-2xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
              >
                {albums.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              Date taken (optional)
              <input
                type="date"
                value={uploadTakenOn}
                onChange={(e) => setUploadTakenOn(e.target.value)}
                className="rounded-2xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink sm:col-span-2">
              Caption
              <input
                type="text"
                value={uploadCaption}
                onChange={(e) => setUploadCaption(e.target.value)}
                placeholder="Add a caption (optional)"
                className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink sm:col-span-2">
              Location tag (optional)
              <input
                type="text"
                value={uploadLocation}
                onChange={(e) => setUploadLocation(e.target.value)}
                placeholder="e.g. Living Room, Prospect Park, Asheville"
                className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink"
              />
            </label>
          </div>

          <div className="flex flex-col gap-2">
            <p className="text-xs font-semibold text-ink">Tag people</p>
            <div className="flex flex-wrap gap-1.5">
              {allPeopleTags.map((person) => {
                const selected = uploadPeople.some(
                  (t) => t.toLowerCase() === person.toLowerCase()
                );
                return (
                  <button
                    key={person}
                    type="button"
                    onClick={() =>
                      toggleTagInList(uploadPeople, person, setUploadPeople)
                    }
                    className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                      selected
                        ? 'border-sage bg-sage-soft text-sage-ink'
                        : 'border-border-subtle bg-canvas text-ink-muted'
                    }`}
                  >
                    {person}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={customPersonInput}
                onChange={(e) => setCustomPersonInput(e.target.value)}
                placeholder="Add other names (comma-separated)…"
                className="min-w-0 flex-1 rounded-full border border-border-subtle bg-canvas px-3 py-1.5 text-xs text-ink"
              />
              <button
                type="button"
                onClick={() =>
                  addCustomTags(
                    customPersonInput,
                    uploadPeople,
                    setUploadPeople,
                    () => setCustomPersonInput('')
                  )
                }
                className="rounded-full bg-surface-muted px-3 py-1.5 text-xs font-semibold text-ink"
              >
                Add
              </button>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isUploading}
              className="rounded-full bg-sage-ink px-5 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 dark:bg-sage dark:text-canvas"
            >
              {isUploading ? 'Uploading…' : 'Save to album'}
            </button>
          </div>
        </form>
      )}

      {/* Album Pills */}
      <div className="flex min-w-0 items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setActiveAlbumId('all')}
          className={`min-h-9 shrink-0 rounded-full border px-3.5 text-xs font-bold ${
            activeAlbumId === 'all'
              ? 'border-sage bg-sage-soft text-sage-ink'
              : 'border-border-subtle bg-surface text-ink-muted'
          }`}
        >
          All Photos ({photos.length})
        </button>
        {albums.map((album) => {
          const count = photos.filter((p) => p.album_id === album.id).length;
          return (
            <button
              key={album.id}
              type="button"
              onClick={() => setActiveAlbumId(album.id)}
              className={`min-h-9 shrink-0 rounded-full border px-3.5 text-xs font-bold ${
                activeAlbumId === album.id
                  ? 'border-sage bg-sage-soft text-sage-ink'
                  : 'border-border-subtle bg-surface text-ink-muted'
              }`}
            >
              {album.title} ({count})
            </button>
          );
        })}
      </div>

      {/* Search & Tag Filters */}
      <div className="flex flex-col gap-2">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by person, place, or caption…"
            aria-label="Search photos"
            className="w-full rounded-full border border-border-subtle bg-surface py-2 pr-3 pl-9 text-sm text-ink"
          />
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <Tag className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
          <button
            type="button"
            onClick={() => setPersonFilter('all')}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
              personFilter === 'all'
                ? 'border-sage bg-sage-soft text-sage-ink'
                : 'border-border-subtle bg-surface text-ink-muted'
            }`}
          >
            Anyone
          </button>
          {allPeopleTags.map((person) => (
            <button
              key={person}
              type="button"
              onClick={() => setPersonFilter(person)}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                personFilter === person
                  ? 'border-sage bg-sage-soft text-sage-ink'
                  : 'border-border-subtle bg-surface text-ink-muted'
              }`}
            >
              {person}
            </button>
          ))}
          {allLocationTags.length > 0 && (
            <>
              <MapPin className="ml-2 h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
              <select
                aria-label="Filter by location"
                value={locationFilter}
                onChange={(e) => setLocationFilter(e.target.value)}
                className="rounded-full border border-border-subtle bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink"
              >
                <option value="all">Any place</option>
                {allLocationTags.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
      </div>

      {/* Photo Grid */}
      {loadError && photos.length === 0 ? (
        <div
          role="alert"
          className="vine-box flex flex-col items-center rounded-3xl bg-surface p-8 text-center"
        >
          <p className="text-sm font-bold text-ink">
            Couldn&apos;t load shared albums
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Check your connection and try loading again.
          </p>
          <button
            type="button"
            onClick={() => {
              setLoadError(false);
              if (typeof window !== 'undefined') {
                window.location.reload();
              }
            }}
            className="mt-3 min-h-10 rounded-full border border-border-control bg-canvas px-4 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted"
          >
            Retry
          </button>
        </div>
      ) : filteredPhotos.length === 0 ? (
        <div className="vine-box flex flex-col items-center rounded-3xl bg-surface p-8 text-center">
          <MabelIllustration mood="peeking" size={96} label="Mabel peeking for photos" />
          <p className="mt-2 text-sm font-bold text-ink">
            {photos.length === 0 ? 'No photos yet' : 'No matching photos'}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            {photos.length === 0
              ? 'Tap “Upload” to add photos.'
              : 'Try adjusting your album, person, place, or search filters.'}
          </p>
          {(activeAlbumId !== 'all' ||
            personFilter !== 'all' ||
            locationFilter !== 'all' ||
            search.trim().length > 0) && (
            <button
              type="button"
              onClick={() => {
                setActiveAlbumId('all');
                setPersonFilter('all');
                setLocationFilter('all');
                setSearch('');
              }}
              className="mt-3 rounded-full border border-border-subtle bg-canvas px-4 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {filteredPhotos.map((photo) => (
            <button
              key={photo.id}
              type="button"
              onClick={() => openLightbox(photo)}
              className="mabs-feed-card vine-box-sm group relative aspect-square overflow-hidden rounded-2xl bg-surface text-left shadow-xs"
            >
              <PrivatePhoto
                storageKey={photo.storage_key}
                initialUrl={initialMediaUrls?.[photo.storage_key]}
                alt={photo.caption || photo.file_name}
              />
              {(photo.caption || photo.location_tag) && (
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/35 to-transparent p-2 text-white">
                  {photo.caption && (
                    <p className="truncate text-[11px] font-semibold">
                      {photo.caption}
                    </p>
                  )}
                  {photo.location_tag && (
                    <p className="truncate text-[10px] opacity-90">
                      {photo.location_tag}
                    </p>
                  )}
                </div>
              )}
            </button>
          ))}
        </div>
      )}

      {hasMore && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void handleLoadMorePhotos()}
            className="min-h-10 rounded-full border border-border-subtle bg-surface px-5 text-xs font-semibold text-ink transition hover:bg-surface-muted disabled:opacity-60"
          >
            {loadingMore ? 'Loading…' : 'Load more photos'}
          </button>
        </div>
      )}

      {/* Lightbox */}
      {lightboxPhoto && (
        <div
          ref={lightboxRef}
          role="dialog"
          aria-modal="true"
          aria-label="Photo lightbox"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setLightboxId(null);
            }
          }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 p-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))]"
        >
          <button
            type="button"
            aria-label="Close lightbox"
            onClick={() => setLightboxId(null)}
            className="absolute top-[calc(1rem+env(safe-area-inset-top))] right-4 inline-flex h-10 w-10 items-center justify-center rounded-full bg-surface text-ink"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>

          <div className="flex w-full max-w-3xl items-center justify-center gap-2">
            {lightboxIndex > 0 && (
              <button
                type="button"
                aria-label="Previous photo"
                onClick={() => openLightbox(filteredPhotos[lightboxIndex - 1])}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface/90 text-ink"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
            <div className="max-h-[58dvh] overflow-hidden rounded-2xl">
              <PrivatePhoto
                storageKey={lightboxPhoto.storage_key}
                alt={lightboxPhoto.caption || lightboxPhoto.file_name}
                className="max-h-[58dvh] max-w-[78vw] object-contain"
              />
            </div>
            {lightboxIndex < filteredPhotos.length - 1 && (
              <button
                type="button"
                aria-label="Next photo"
                onClick={() => openLightbox(filteredPhotos[lightboxIndex + 1])}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface/90 text-ink"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="mt-3 w-full max-w-lg rounded-2xl bg-surface p-4 text-ink">
            {!editingPhoto ? (
              <div className="flex flex-col gap-2">
                {lightboxPhoto.caption && (
                  <p className="text-sm font-bold">{lightboxPhoto.caption}</p>
                )}
                <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                  {(lightboxPhoto.people_tags ?? []).map((t) => (
                    <span
                      key={t}
                      className="rounded-full bg-sage-soft px-2 py-0.5 text-sage-ink"
                    >
                      {t}
                    </span>
                  ))}
                  {lightboxPhoto.location_tag && (
                    <span className="rounded-full bg-blush-soft px-2 py-0.5 text-ink">
                      {lightboxPhoto.location_tag}
                    </span>
                  )}
                </div>
                <div className="mt-1 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingPhoto(true)}
                    className="rounded-full border border-border-subtle bg-canvas px-3 py-1.5 text-xs font-semibold"
                  >
                    Edit tags
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDeletePhoto(lightboxPhoto)}
                    className="inline-flex items-center gap-1 rounded-full bg-blush-soft px-3 py-1.5 text-xs font-semibold"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete
                  </button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={(e) => void handleSavePhotoMeta(e)}
                className="flex flex-col gap-2.5"
              >
                <input
                  type="text"
                  aria-label="Photo caption"
                  value={editCaption}
                  onChange={(e) => setEditCaption(e.target.value)}
                  placeholder="Caption"
                  className="rounded-xl border border-border-control bg-canvas px-3 py-1.5 text-sm"
                />
                <input
                  type="text"
                  aria-label="Photo location"
                  value={editLocation}
                  onChange={(e) => setEditLocation(e.target.value)}
                  placeholder="Location"
                  className="rounded-xl border border-border-control bg-canvas px-3 py-1.5 text-sm"
                />
                <div className="flex flex-wrap gap-1.5">
                  {allPeopleTags.map((person) => {
                    const active = editPeople.some(
                      (t) => t.toLowerCase() === person.toLowerCase()
                    );
                    return (
                      <button
                        key={person}
                        type="button"
                        onClick={() =>
                          toggleTagInList(editPeople, person, setEditPeople)
                        }
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          active
                            ? 'border-sage bg-sage-soft text-sage-ink'
                            : 'border-border-subtle bg-canvas text-ink-muted'
                        }`}
                      >
                        {person}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="text"
                  aria-label="Add more tagged names"
                  value={editCustomPerson}
                  onChange={(e) => setEditCustomPerson(e.target.value)}
                  placeholder="Add more names (comma-separated)…"
                  className="rounded-xl border border-border-control bg-canvas px-3 py-1.5 text-xs"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingPhoto(false)}
                    className="rounded-full bg-surface-muted px-3 py-1.5 text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-full bg-sage-ink px-4 py-1.5 text-xs font-semibold text-white dark:bg-sage dark:text-canvas"
                  >
                    Save
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDeletePhoto)}
        title="Delete this photo?"
        description="This permanently removes the photo from your shared album."
        confirmLabel="Delete"
        tone="danger"
        onConfirm={() => {
          const target = pendingDeletePhoto;
          setPendingDeletePhoto(null);
          if (target) void handleDeletePhoto(target.id);
        }}
        onCancel={() => setPendingDeletePhoto(null)}
      />
    </div>
  );
}
