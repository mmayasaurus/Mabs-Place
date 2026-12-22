'use client';

import Link from 'next/link';
import { PrivatePhoto } from '@/components/tools/private-photo';
import {
  getBannerAccentDefinition,
  getMemberInitials,
  type HouseholdMemberProfile,
  type ProfileBannerAccent,
} from '@/lib/household/member-profiles';
import type { PersonKey } from '@/lib/household/partner-contact';

export type ProfileAvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export interface ProfileAvatarProps {
  personKey: PersonKey;
  displayName?: string | null;
  avatarKey?: string | null;
  avatarUrl?: string | null;
  bannerAccent?: ProfileBannerAccent | null;
  size?: ProfileAvatarSize;
  href?: string;
  label?: string;
  decorative?: boolean;
  className?: string;
  profile?: HouseholdMemberProfile | null;
}

const SIZE_CLASSES: Record<ProfileAvatarSize, string> = {
  xs: 'h-5 w-5 text-[9px]',
  sm: 'h-7 w-7 text-[11px]',
  md: 'h-9 w-9 text-xs',
  lg: 'h-12 w-12 text-sm',
  xl: 'h-24 w-24 text-2xl',
};

export function ProfileAvatar({
  personKey,
  displayName,
  avatarKey,
  avatarUrl,
  bannerAccent,
  size = 'sm',
  href,
  label,
  decorative = false,
  className = '',
  profile,
}: ProfileAvatarProps) {
  const resolvedName =
    displayName ?? profile?.displayName ?? (personKey === 'sheridan' ? 'Sheridan' : 'Maya');
  const resolvedKey = avatarKey ?? profile?.avatarKey ?? null;
  const resolvedUrl = avatarUrl ?? profile?.avatarUrl ?? null;
  const resolvedAccent = bannerAccent ?? profile?.bannerAccent ?? null;
  const accentDef = getBannerAccentDefinition(resolvedAccent, personKey);
  const initials = getMemberInitials(resolvedName, personKey);
  const sizeClass = SIZE_CLASSES[size];
  const ariaLabel = label ?? `${resolvedName} profile`;

  const circleContent = resolvedKey ? (
    <PrivatePhoto
      storageKey={resolvedKey}
      initialUrl={resolvedUrl}
      alt={decorative ? '' : resolvedName}
      className="h-full w-full object-cover"
    />
  ) : resolvedUrl ? (
    <img
      src={resolvedUrl}
      alt={decorative ? '' : resolvedName}
      loading="lazy"
      decoding="async"
      className="h-full w-full object-cover"
    />
  ) : (
    <span className="font-bold tracking-tight select-none" aria-hidden="true">
      {initials}
    </span>
  );

  const circle = (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-border-subtle ${accentDef.avatarFallbackClass} ${sizeClass} ${className}`}
      aria-hidden={decorative ? 'true' : undefined}
      aria-label={href || decorative ? undefined : ariaLabel}
    >
      {circleContent}
    </span>
  );

  if (href) {
    return (
      <Link
        href={href}
        aria-label={ariaLabel}
        title={resolvedName}
        className="inline-flex shrink-0 rounded-full transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
      >
        {circle}
      </Link>
    );
  }

  return circle;
}
