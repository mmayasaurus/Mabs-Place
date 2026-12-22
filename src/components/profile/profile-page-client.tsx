'use client';

import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import Link from 'next/link';
import {
  Camera,
  Check,
  MessageCircleHeart,
  Pencil,
  Phone,
  PhoneCall,
  Plus,
  Trash2,
  Video,
  X,
} from '@/components/icons';
import { useHouseholdProfiles } from '@/components/layout/authenticated-shell';
import { buildCallHref } from '@/components/layout/partner-call-bar';
import { ProfileAvatar } from '@/components/profile/profile-avatar';
import {
  PROFILE_BANNER_ACCENTS,
  PROFILE_FAVORITE_SUGGESTIONS,
  getBannerAccentDefinition,
  normalizeFavorites,
  type HouseholdMemberProfile,
  type ProfileBannerAccent,
  type ProfileFavoriteItem,
} from '@/lib/household/member-profiles';
import type { PersonKey } from '@/lib/household/partner-contact';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import {
  deleteStorageObject,
  fetchPresignedUrl,
  uploadHouseholdImage,
} from '@/lib/storage/client-upload';

export interface ProfileStats {
  completedItems: number;
  messagesSent: number;
  journalEntries: number;
  recipesAdded: number;
}

export interface ProfilePageClientProps {
  viewedPersonKey: PersonKey;
  currentPersonKey: PersonKey;
  currentUserId: string;
  initialProfiles: Record<PersonKey, HouseholdMemberProfile>;
  stats: ProfileStats;
}

export function ProfilePageClient({
  viewedPersonKey,
  currentPersonKey,
  currentUserId,
  initialProfiles,
  stats,
}: ProfilePageClientProps) {
  const ctx = useHouseholdProfiles();
  const liveMaya = ctx.hasProvider ? ctx.profiles.maya : initialProfiles.maya;
  const liveSheridan = ctx.hasProvider
    ? ctx.profiles.sheridan
    : initialProfiles.sheridan;

  const [localProfiles, setLocalProfiles] =
    useState<Record<PersonKey, HouseholdMemberProfile>>(initialProfiles);
  const profiles: Record<PersonKey, HouseholdMemberProfile> = ctx.hasProvider
    ? { maya: liveMaya, sheridan: liveSheridan }
    : localProfiles;

  const viewed = profiles[viewedPersonKey];
  const isSelf = viewedPersonKey === currentPersonKey;
  const bannerDef = getBannerAccentDefinition(viewed.bannerAccent, viewedPersonKey);

  const [isEditing, setIsEditing] = useState(false);
  const [displayName, setDisplayName] = useState(viewed.displayName);
  const [pronouns, setPronouns] = useState(viewed.pronouns ?? '');
  const [statusText, setStatusText] = useState(viewed.statusText ?? '');
  const [bio, setBio] = useState(viewed.bio ?? '');
  const [bannerAccent, setBannerAccent] = useState<ProfileBannerAccent>(
    viewed.bannerAccent
  );
  const [favorites, setFavorites] = useState<ProfileFavoriteItem[]>(
    viewed.favorites
  );
  const [avatarKey, setAvatarKey] = useState<string | null>(viewed.avatarKey);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(
    viewed.avatarUrl
  );
  const [removedAvatarKeys, setRemovedAvatarKeys] = useState<string[]>([]);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  function openEditor() {
    setDisplayName(viewed.displayName);
    setPronouns(viewed.pronouns ?? '');
    setStatusText(viewed.statusText ?? '');
    setBio(viewed.bio ?? '');
    setBannerAccent(viewed.bannerAccent);
    setFavorites(viewed.favorites.map((item) => ({ ...item })));
    setAvatarKey(viewed.avatarKey);
    setAvatarPreviewUrl(viewed.avatarUrl);
    setRemovedAvatarKeys([]);
    setNotice(null);
    setIsEditing(true);
  }

  async function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setNotice({ kind: 'error', text: 'Select an image file.' });
      return;
    }

    setUploadingAvatar(true);
    setNotice(null);
    try {
      const uploaded = await uploadHouseholdImage(file);
      const signed = await fetchPresignedUrl(uploaded.key);
      if (avatarKey && avatarKey !== uploaded.key) {
        setRemovedAvatarKeys((prev) =>
          prev.includes(avatarKey) ? prev : [...prev, avatarKey]
        );
      }
      setAvatarKey(uploaded.key);
      setAvatarPreviewUrl(signed);
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not upload photo.',
      });
    } finally {
      setUploadingAvatar(false);
    }
  }

  function handleRemoveAvatar() {
    if (avatarKey) {
      setRemovedAvatarKeys((prev) =>
        prev.includes(avatarKey) ? prev : [...prev, avatarKey]
      );
    }
    setAvatarKey(null);
    setAvatarPreviewUrl(null);
  }

  function handleAddFavorite(suggestedLabel = '') {
    if (favorites.length >= 8) return;
    setFavorites((prev) => [...prev, { label: suggestedLabel, value: '' }]);
  }

  function handleFavoriteChange(
    index: number,
    field: 'label' | 'value',
    value: string
  ) {
    setFavorites((prev) =>
      prev.map((entry, idx) =>
        idx === index ? { ...entry, [field]: value } : entry
      )
    );
  }

  function handleRemoveFavorite(index: number) {
    setFavorites((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanName =
      displayName.trim() || (viewedPersonKey === 'sheridan' ? 'Sheridan' : 'Maya');
    const cleanFavorites = normalizeFavorites(favorites);
    const cleanPronouns = pronouns.trim().slice(0, 40) || null;
    const cleanStatus = statusText.trim().slice(0, 120) || null;
    const cleanBio = bio.trim().slice(0, 800) || null;

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setNotice({ kind: 'error', text: 'Reconnect to save profile changes.' });
      return;
    }

    setSaving(true);
    setNotice(null);
    try {
      const nowIso = new Date().toISOString();
      const { error } = await supabase
        .from('household_contacts')
        .upsert(
          {
            person_key: viewedPersonKey,
            display_name: cleanName,
            avatar_key: avatarKey,
            banner_accent: bannerAccent,
            bio: cleanBio,
            status_text: cleanStatus,
            pronouns: cleanPronouns,
            favorites: cleanFavorites,
            updated_by: currentUserId || null,
            updated_at: nowIso,
          },
          { onConflict: 'person_key' }
        );

      if (error) throw error;

      if (isSelf) {
        await supabase
          .from('profiles')
          .update({ display_name: cleanName })
          .eq('id', currentUserId);
      }

      const updated: HouseholdMemberProfile = {
        ...viewed,
        displayName: cleanName,
        avatarKey,
        avatarUrl: avatarKey ? avatarPreviewUrl : null,
        bannerAccent,
        bio: cleanBio,
        statusText: cleanStatus,
        pronouns: cleanPronouns,
        favorites: cleanFavorites,
        updatedAt: nowIso,
      };

      setLocalProfiles((prev) => ({ ...prev, [viewedPersonKey]: updated }));
      if (ctx.hasProvider) {
        ctx.updateMemberProfile(viewedPersonKey, updated);
      }

      for (const oldKey of removedAvatarKeys) {
        if (oldKey && oldKey !== avatarKey) {
          void deleteStorageObject(oldKey);
        }
      }
      setRemovedAvatarKeys([]);
      setIsEditing(false);
      setNotice({ kind: 'success', text: 'Profile saved.' });
    } catch {
      setNotice({
        kind: 'error',
        text: "Couldn't save profile changes right now.",
      });
    } finally {
      setSaving(false);
    }
  }

  const faceTimeTarget = viewed.facetimeHandle?.trim() || viewed.phone;
  const videoHref = buildCallHref('facetime', faceTimeTarget);
  const audioHref = buildCallHref('facetime-audio', faceTimeTarget);
  const phoneHref = buildCallHref('tel', viewed.phone);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      {/* Switcher pills */}
      <nav
        aria-label="Household profiles"
        className="flex flex-wrap items-center justify-between gap-2"
      >
        <div className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface p-1">
          {(['maya', 'sheridan'] as const).map((key) => {
            const member = profiles[key];
            const active = key === viewedPersonKey;
            return (
              <Link
                key={key}
                href={`/profile/${key}`}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex min-h-9 items-center gap-2 rounded-full pr-3 pl-1.5 text-xs font-bold transition ${
                  active
                    ? 'bg-sage-soft text-sage-ink'
                    : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
                }`}
              >
                <ProfileAvatar
                  personKey={key}
                  profile={member}
                  size="sm"
                  decorative
                />
                <span>{member.displayName}</span>
              </Link>
            );
          })}
        </div>

        {!isEditing && (
          <button
            type="button"
            onClick={openEditor}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-sage-ink px-4 text-xs font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            Edit profile
          </button>
        )}
      </nav>

      {notice && (
        <div
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={`rounded-2xl border px-4 py-2.5 text-xs font-medium ${
            notice.kind === 'error'
              ? 'border-blush/50 bg-blush-soft text-ink'
              : 'border-sage/35 bg-sage-soft text-sage-ink'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Hero Card */}
      <section className="vine-box overflow-hidden rounded-3xl bg-surface shadow-xs">
        <div
          className={`h-28 w-full bg-gradient-to-r sm:h-36 ${bannerDef.gradientClass}`}
        />
        <div className="px-4 pb-5 sm:px-6">
          <div className="-mt-12 flex flex-wrap items-end justify-between gap-3">
            <ProfileAvatar
              personKey={viewedPersonKey}
              displayName={isEditing ? displayName : viewed.displayName}
              avatarKey={isEditing ? avatarKey : viewed.avatarKey}
              avatarUrl={isEditing ? avatarPreviewUrl : viewed.avatarUrl}
              bannerAccent={isEditing ? bannerAccent : viewed.bannerAccent}
              size="xl"
              className="border-4 border-surface shadow-md"
            />
            {!isSelf && !isEditing && (
              <div className="flex flex-wrap items-center gap-1.5 pt-14 sm:pt-0">
                <Link
                  href="/chat"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-sage-soft px-3.5 text-xs font-semibold text-sage-ink hover:opacity-90"
                >
                  <MessageCircleHeart className="h-3.5 w-3.5" aria-hidden="true" />
                  Message
                </Link>
                {videoHref && (
                  <a
                    href={videoHref}
                    aria-label={`FaceTime Video ${viewed.displayName}`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle bg-canvas text-sage-ink hover:bg-sage-soft"
                  >
                    <Video className="h-4 w-4" aria-hidden="true" />
                  </a>
                )}
                {audioHref && (
                  <a
                    href={audioHref}
                    aria-label={`FaceTime Audio ${viewed.displayName}`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle bg-canvas text-sage-ink hover:bg-sage-soft"
                  >
                    <PhoneCall className="h-4 w-4" aria-hidden="true" />
                  </a>
                )}
                {phoneHref && (
                  <a
                    href={phoneHref}
                    aria-label={`Call ${viewed.displayName}`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle bg-canvas text-sage-ink hover:bg-sage-soft"
                  >
                    <Phone className="h-4 w-4" aria-hidden="true" />
                  </a>
                )}
              </div>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-baseline gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-ink">
              {viewed.displayName}
            </h1>
            {viewed.pronouns && (
              <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-semibold text-ink-muted">
                {viewed.pronouns}
              </span>
            )}
          </div>

          {viewed.statusText && (
            <p className="mt-1.5 inline-flex items-center rounded-full bg-sage-soft/75 px-3 py-1 text-xs font-medium text-sage-ink">
              {viewed.statusText}
            </p>
          )}
        </div>
      </section>

      {isEditing ? (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="vine-box flex flex-col gap-4 rounded-3xl bg-surface p-4 shadow-xs sm:p-6"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-ink">
              Customize {viewed.displayName}&apos;s profile
            </h2>
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              aria-label="Cancel editing"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-surface-muted text-ink hover:bg-sage-soft"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Photo upload */}
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border-subtle bg-canvas p-3">
            <ProfileAvatar
              personKey={viewedPersonKey}
              displayName={displayName}
              avatarKey={avatarKey}
              avatarUrl={avatarPreviewUrl}
              bannerAccent={bannerAccent}
              size="lg"
            />
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleAvatarChange(e)}
                className="sr-only"
                aria-label="Upload profile picture"
              />
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-sage-soft px-3.5 text-xs font-semibold text-sage-ink hover:opacity-90 disabled:opacity-60"
              >
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                {uploadingAvatar ? 'Uploading…' : avatarKey ? 'Change photo' : 'Upload photo'}
              </button>
              {avatarKey && (
                <button
                  type="button"
                  onClick={handleRemoveAvatar}
                  className="inline-flex min-h-9 items-center gap-1 rounded-full border border-border-subtle bg-surface px-3 text-xs font-semibold text-ink-muted hover:bg-blush-soft hover:text-ink"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Remove
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              Display name
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={60}
                className="rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink focus-visible:border-sage focus-visible:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              Pronouns (optional)
              <input
                type="text"
                value={pronouns}
                onChange={(e) => setPronouns(e.target.value)}
                maxLength={40}
                placeholder="e.g. she/her, he/him, they/them"
                className="rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink focus-visible:border-sage focus-visible:outline-none"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            Status line (optional)
            <input
              type="text"
              value={statusText}
              onChange={(e) => setStatusText(e.target.value)}
              maxLength={120}
              placeholder="Short note shown on your profile and chat header"
              className="rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink focus-visible:border-sage focus-visible:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            Description / Bio
            <textarea
              rows={4}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={800}
              placeholder="Write a short bio or whatever you want on your page"
              className="rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink focus-visible:border-sage focus-visible:outline-none"
            />
          </label>

          {/* Banner Accent Picker */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-ink">Banner color</span>
            <div
              role="radiogroup"
              aria-label="Profile banner color"
              className="flex flex-wrap gap-2"
            >
              {PROFILE_BANNER_ACCENTS.map((accent) => {
                const active = bannerAccent === accent.id;
                return (
                  <button
                    key={accent.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setBannerAccent(accent.id)}
                    className={`inline-flex min-h-9 items-center gap-2 rounded-full border px-3 text-xs font-semibold transition ${
                      active
                        ? 'border-sage bg-sage-soft text-sage-ink'
                        : 'border-border-subtle bg-canvas text-ink hover:bg-surface-muted'
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-black/15"
                      style={{ backgroundColor: accent.swatch }}
                      aria-hidden="true"
                    />
                    {accent.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Highlights / Favorites Editor */}
          <div className="flex flex-col gap-2.5 border-t border-border-subtle pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink">
                Highlights &amp; favorites ({favorites.length}/8)
              </span>
              <button
                type="button"
                disabled={favorites.length >= 8}
                onClick={() => handleAddFavorite('')}
                className="inline-flex min-h-8 items-center gap-1 rounded-full bg-surface-muted px-3 text-xs font-semibold text-ink hover:bg-sage-soft disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add field
              </button>
            </div>
            {favorites.length < 8 && (
              <div className="flex flex-wrap gap-1.5">
                {PROFILE_FAVORITE_SUGGESTIONS.filter(
                  (label) =>
                    !favorites.some(
                      (f) => f.label.toLowerCase() === label.toLowerCase()
                    )
                ).map((label) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => handleAddFavorite(label)}
                    className="rounded-full border border-border-subtle bg-canvas px-2.5 py-1 text-[11px] font-medium text-ink-muted hover:bg-surface-muted hover:text-ink"
                  >
                    + {label}
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-col gap-2">
              {favorites.map((item, idx) => (
                <div key={idx} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                  <input
                    type="text"
                    value={item.label}
                    onChange={(e) => handleFavoriteChange(idx, 'label', e.target.value)}
                    placeholder="Label"
                    maxLength={48}
                    aria-label={`Highlight ${idx + 1} label`}
                    className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink sm:w-44"
                  />
                  <input
                    type="text"
                    value={item.value}
                    onChange={(e) => handleFavoriteChange(idx, 'value', e.target.value)}
                    placeholder="Value"
                    maxLength={120}
                    aria-label={`Highlight ${idx + 1} value`}
                    className="min-w-0 flex-1 rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveFavorite(idx)}
                    aria-label={`Remove highlight ${idx + 1}`}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-muted text-ink-muted hover:bg-blush-soft hover:text-ink"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-border-subtle pt-3">
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="inline-flex min-h-9 items-center rounded-full border border-border-subtle bg-canvas px-4 text-xs font-semibold text-ink-muted hover:text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploadingAvatar}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-sage-ink px-5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 dark:bg-sage dark:text-canvas"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {saving ? 'Saving…' : 'Save profile'}
            </button>
          </div>
        </form>
      ) : (
        <>
          {/* Bio */}
          <section className="vine-box-sm rounded-3xl bg-surface p-4 shadow-xs sm:p-5">
            <h2 className="text-xs font-bold uppercase tracking-wide text-ink-muted">
              About
            </h2>
            {viewed.bio ? (
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink">
                {viewed.bio}
              </p>
            ) : (
              <p className="mt-2 text-sm text-ink-muted">
                No description yet. Tap Edit profile to add one.
              </p>
            )}
          </section>

          {/* Favorites */}
          {viewed.favorites.length > 0 && (
            <section className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {viewed.favorites.map((item, idx) => (
                <div
                  key={`${item.label}-${idx}`}
                  className="vine-box-sm rounded-2xl bg-surface p-3.5 shadow-xs"
                >
                  <p className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                    {item.label}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-ink">
                    {item.value || '—'}
                  </p>
                </div>
              ))}
            </section>
          )}

          {/* Household Activity Stats */}
          <section className="vine-box-sm grid grid-cols-2 gap-2.5 rounded-3xl bg-surface p-4 shadow-xs sm:grid-cols-4">
            <div className="rounded-2xl bg-canvas p-3">
              <p className="text-xl font-bold tabular-nums text-ink">
                {stats.completedItems}
              </p>
              <p className="text-[11px] font-medium text-ink-muted">
                Items checked
              </p>
            </div>
            <div className="rounded-2xl bg-canvas p-3">
              <p className="text-xl font-bold tabular-nums text-ink">
                {stats.messagesSent}
              </p>
              <p className="text-[11px] font-medium text-ink-muted">
                Messages sent
              </p>
            </div>
            <div className="rounded-2xl bg-canvas p-3">
              <p className="text-xl font-bold tabular-nums text-ink">
                {stats.journalEntries}
              </p>
              <p className="text-[11px] font-medium text-ink-muted">
                Journal entries
              </p>
            </div>
            <div className="rounded-2xl bg-canvas p-3">
              <p className="text-xl font-bold tabular-nums text-ink">
                {stats.recipesAdded}
              </p>
              <p className="text-[11px] font-medium text-ink-muted">
                Recipes added
              </p>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
