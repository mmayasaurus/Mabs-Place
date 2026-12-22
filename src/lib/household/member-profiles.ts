import type { PersonKey } from '@/lib/household/partner-contact';

export type ProfileBannerAccent =
  | 'wisteria'
  | 'slate'
  | 'forest'
  | 'indigo'
  | 'plum'
  | 'ocean';

export interface ProfileFavoriteItem {
  label: string;
  value: string;
}

export interface HouseholdMemberProfile {
  personKey: PersonKey;
  displayName: string;
  avatarKey: string | null;
  avatarUrl: string | null;
  bannerAccent: ProfileBannerAccent;
  bio: string | null;
  statusText: string | null;
  pronouns: string | null;
  favorites: ProfileFavoriteItem[];
  phone: string | null;
  facetimeHandle: string | null;
  cashappHandle: string | null;
  paypalHandle: string | null;
  updatedAt: string | null;
}

export interface ProfileBannerAccentDefinition {
  id: ProfileBannerAccent;
  label: string;
  gradientClass: string;
  avatarFallbackClass: string;
  swatch: string;
}

export const PROFILE_BANNER_ACCENTS: readonly ProfileBannerAccentDefinition[] = [
  {
    id: 'wisteria',
    label: 'Wisteria',
    gradientClass:
      'from-[#6374B8] via-[#8A7AC7] to-[#C88AD8] dark:from-[#3A4478] dark:via-[#4F4280] dark:to-[#6F4485]',
    avatarFallbackClass:
      'bg-[#E1E5F7] text-[#3E4D8A] dark:bg-[#2E3152] dark:text-[#C5D2FB]',
    swatch: '#7B74C4',
  },
  {
    id: 'slate',
    label: 'Slate',
    gradientClass:
      'from-[#4B6B94] via-[#5F7EA3] to-[#8D7BC7] dark:from-[#2C3F59] dark:via-[#354B66] dark:to-[#4F4578]',
    avatarFallbackClass:
      'bg-[#DCE6F2] text-[#2F496B] dark:bg-[#28364A] dark:text-[#BDD4F0]',
    swatch: '#57759B',
  },
  {
    id: 'forest',
    label: 'Evergreen',
    gradientClass:
      'from-[#2D6A54] via-[#437860] to-[#5F9EA0] dark:from-[#1D4235] dark:via-[#264D3E] dark:to-[#2B5759]',
    avatarFallbackClass:
      'bg-[#D5E9E0] text-[#2B5744] dark:bg-[#253D34] dark:text-[#AEDBC6]',
    swatch: '#3E7560',
  },
  {
    id: 'indigo',
    label: 'Indigo',
    gradientClass:
      'from-[#3B4FA0] via-[#4D66B8] to-[#7B6AE0] dark:from-[#222D63] dark:via-[#2B3A75] dark:to-[#443A82]',
    avatarFallbackClass:
      'bg-[#DCE3F9] text-[#32468A] dark:bg-[#27325C] dark:text-[#C2D2FD]',
    swatch: '#4D66B8',
  },
  {
    id: 'plum',
    label: 'Plum',
    gradientClass:
      'from-[#6E4998] via-[#8956A8] to-[#5E8FC2] dark:from-[#3F2959] dark:via-[#513166] dark:to-[#2E4D6E]',
    avatarFallbackClass:
      'bg-[#E8DCF5] text-[#573B7A] dark:bg-[#3A2C4D] dark:text-[#DFCCF7]',
    swatch: '#7D5BA6',
  },
  {
    id: 'ocean',
    label: 'Tidepool',
    gradientClass:
      'from-[#2A7C88] via-[#3A95A0] to-[#5874B8] dark:from-[#184B54] dark:via-[#1F5A63] dark:to-[#2F4173]',
    avatarFallbackClass:
      'bg-[#D8EEF0] text-[#1D5B66] dark:bg-[#1E3B42] dark:text-[#A4DDE5]',
    swatch: '#328995',
  },
];

export const PROFILE_FAVORITE_SUGGESTIONS: readonly string[] = [
  'Currently watching',
  'Go-to coffee',
  'Current project',
  'Favorite meal',
  'Listening to',
  'Favorite spot',
];

const BANNER_SET = new Set<string>(PROFILE_BANNER_ACCENTS.map((a) => a.id));

export function getDefaultBannerAccent(personKey: PersonKey): ProfileBannerAccent {
  return personKey === 'sheridan' ? 'slate' : 'wisteria';
}

export function normalizeBannerAccent(
  value: unknown,
  personKey: PersonKey
): ProfileBannerAccent {
  if (typeof value === 'string' && BANNER_SET.has(value)) {
    return value as ProfileBannerAccent;
  }
  return getDefaultBannerAccent(personKey);
}

export function getBannerAccentDefinition(
  accent: ProfileBannerAccent | null | undefined,
  personKey: PersonKey = 'maya'
): ProfileBannerAccentDefinition {
  const key = normalizeBannerAccent(accent, personKey);
  return (
    PROFILE_BANNER_ACCENTS.find((entry) => entry.id === key) ??
    PROFILE_BANNER_ACCENTS[0]
  );
}

export function normalizeFavorites(raw: unknown): ProfileFavoriteItem[] {
  if (!Array.isArray(raw)) return [];
  const items: ProfileFavoriteItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as { label?: unknown; value?: unknown };
    const label = typeof rec.label === 'string' ? rec.label.trim().slice(0, 48) : '';
    const value = typeof rec.value === 'string' ? rec.value.trim().slice(0, 120) : '';
    if (!label && !value) continue;
    items.push({ label: label || 'Note', value });
    if (items.length >= 8) break;
  }
  return items;
}

export function getMemberInitials(
  displayName: string | null | undefined,
  personKey: PersonKey
): string {
  const clean = (displayName ?? '').trim();
  if (!clean) {
    return personKey === 'sheridan' ? 'S' : 'M';
  }
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 1).toUpperCase();
  }
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export function isPersonKeyParam(value: string | null | undefined): value is PersonKey {
  return value === 'maya' || value === 'sheridan';
}

function cleanText(value: unknown, maxLen: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : null;
}

export function buildHouseholdMemberProfile(
  personKey: PersonKey,
  contactRow: {
    display_name?: string | null;
    phone?: string | null;
    facetime_handle?: string | null;
    cashapp_handle?: string | null;
    paypal_handle?: string | null;
    avatar_key?: string | null;
    banner_accent?: string | null;
    bio?: string | null;
    status_text?: string | null;
    pronouns?: string | null;
    favorites?: unknown;
    updated_at?: string | null;
  } | null | undefined,
  profileRow: {
    display_name?: string | null;
    avatar_url?: string | null;
    phone?: string | null;
    facetime_handle?: string | null;
    cashapp_handle?: string | null;
    paypal_handle?: string | null;
  } | null | undefined,
  avatarUrlOverride?: string | null
): HouseholdMemberProfile {
  const defaultName = personKey === 'maya' ? 'Maya' : 'Sheridan';
  const displayName =
    cleanText(contactRow?.display_name, 60) ??
    cleanText(profileRow?.display_name, 60) ??
    defaultName;

  const avatarKey = cleanText(contactRow?.avatar_key, 512);
  const fallbackAvatarUrl =
    avatarKey
      ? avatarUrlOverride ?? null
      : avatarUrlOverride ?? cleanText(profileRow?.avatar_url, 1024);

  return {
    personKey,
    displayName,
    avatarKey,
    avatarUrl: fallbackAvatarUrl,
    bannerAccent: normalizeBannerAccent(contactRow?.banner_accent, personKey),
    bio: cleanText(contactRow?.bio, 800),
    statusText: cleanText(contactRow?.status_text, 120),
    pronouns: cleanText(contactRow?.pronouns, 40),
    favorites: normalizeFavorites(contactRow?.favorites),
    phone:
      cleanText(contactRow?.phone, 40) ?? cleanText(profileRow?.phone, 40),
    facetimeHandle:
      cleanText(contactRow?.facetime_handle, 120) ??
      cleanText(profileRow?.facetime_handle, 120),
    cashappHandle:
      cleanText(contactRow?.cashapp_handle, 80) ??
      cleanText(profileRow?.cashapp_handle, 80),
    paypalHandle:
      cleanText(contactRow?.paypal_handle, 80) ??
      cleanText(profileRow?.paypal_handle, 80),
    updatedAt: cleanText(contactRow?.updated_at, 64),
  };
}
