import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ProfileAvatar } from '@/components/profile/profile-avatar';
import { ProfilePageClient } from '@/components/profile/profile-page-client';
import {
  PROFILE_BANNER_ACCENTS,
  buildHouseholdMemberProfile,
  getDefaultBannerAccent,
  getMemberInitials,
  isPersonKeyParam,
  normalizeBannerAccent,
  normalizeFavorites,
  type HouseholdMemberProfile,
} from '@/lib/household/member-profiles';
import type { PersonKey } from '@/lib/household/partner-contact';

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/components/tools/private-photo', () => ({
  PrivatePhoto: ({ alt, className }: { alt: string; className?: string }) => (
    <img src="https://example.test/signed-avatar.jpg" alt={alt} className={className} />
  ),
}));

function makeProfiles(): Record<PersonKey, HouseholdMemberProfile> {
  return {
    maya: buildHouseholdMemberProfile(
      'maya',
      {
        display_name: 'Maya',
        avatar_key: null,
        banner_accent: 'wisteria',
        bio: 'Building Mab’s Place',
        status_text: 'Hanging with Mabel',
        pronouns: 'she/her',
        favorites: [{ label: 'Go-to coffee', value: 'Iced oat latte' }],
      },
      null
    ),
    sheridan: buildHouseholdMemberProfile(
      'sheridan',
      {
        display_name: 'Sheridan',
        avatar_key: null,
        banner_accent: 'slate',
        bio: 'In the shop',
        status_text: 'Working on frames',
        pronouns: 'he/him',
        favorites: [{ label: 'Current project', value: 'Walnut shelf' }],
      },
      null
    ),
  };
}

afterEach(() => {
  cleanup();
});

describe('member-profiles helpers', () => {
  test('resolves defaults, initials, banner accents, and favorites safely', () => {
    expect(PROFILE_BANNER_ACCENTS.length).toBeGreaterThanOrEqual(6);
    expect(getDefaultBannerAccent('maya')).toBe('wisteria');
    expect(getDefaultBannerAccent('sheridan')).toBe('slate');
    expect(normalizeBannerAccent('ocean', 'maya')).toBe('ocean');
    expect(normalizeBannerAccent('neon', 'sheridan')).toBe('slate');
    expect(isPersonKeyParam('maya')).toBe(true);
    expect(isPersonKeyParam('sheridan')).toBe(true);
    expect(isPersonKeyParam('mabel')).toBe(false);
    expect(getMemberInitials('Maya', 'maya')).toBe('M');
    expect(getMemberInitials('Sheridan Stewart', 'sheridan')).toBe('SS');
    expect(getMemberInitials('', 'sheridan')).toBe('S');

    const many = Array.from({ length: 12 }, (_, idx) => ({
      label: `Item ${idx}`,
      value: `Value ${idx}`,
    }));
    expect(normalizeFavorites(many)).toHaveLength(8);
    expect(normalizeFavorites([{ label: '  ', value: '  ' }])).toEqual([]);
  });
});

describe('ProfileAvatar', () => {
  test('renders initials fallback and optional link', () => {
    render(<ProfileAvatar personKey="maya" displayName="Maya" href="/profile/maya" />);
    const link = screen.getByRole('link', { name: 'Maya profile' });
    expect(link).toHaveAttribute('href', '/profile/maya');
    expect(link).toHaveTextContent('M');
  });

  test('renders PrivatePhoto when avatarKey is present', () => {
    render(
      <ProfileAvatar
        personKey="sheridan"
        displayName="Sheridan"
        avatarKey="household/avatar.jpg"
      />
    );
    expect(screen.getByRole('img', { name: 'Sheridan' })).toBeInTheDocument();
  });
});

describe('ProfilePageClient', () => {
  test('shows switcher for both members, bio, favorites, stats, and opens editor', () => {
    const profiles = makeProfiles();
    render(
      <ProfilePageClient
        viewedPersonKey="maya"
        currentPersonKey="maya"
        currentUserId="user-maya"
        initialProfiles={profiles}
        stats={{
          completedItems: 14,
          messagesSent: 42,
          journalEntries: 7,
          recipesAdded: 9,
        }}
      />
    );

    expect(screen.getByRole('link', { name: 'Maya' })).toHaveAttribute(
      'href',
      '/profile/maya'
    );
    expect(screen.getByRole('link', { name: 'Sheridan' })).toHaveAttribute(
      'href',
      '/profile/sheridan'
    );
    expect(screen.getByText('Building Mab’s Place')).toBeInTheDocument();
    expect(screen.getByText('Iced oat latte')).toBeInTheDocument();
    expect(screen.getByText('14')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Edit profile/i }));
    expect(screen.getByLabelText(/Display name/i)).toHaveValue('Maya');
    expect(screen.getByLabelText(/Bio/i)).toHaveValue('Building Mab’s Place');
    expect(screen.getByRole('button', { name: /Save profile/i })).toBeInTheDocument();
  });
});
