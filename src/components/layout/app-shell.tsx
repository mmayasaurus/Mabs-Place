'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  CalendarDays,
  ChevronLeft,
  Home,
  LayoutGrid,
  ListChecks,
  MessageCircleHeart,
  Monitor,
  Moon,
  RefreshCw,
  Settings,
  Sun,
  WifiOff,
  Wrench,
} from '@/components/icons';
import { PartnerCallBar, type PartnerCallBarProps } from '@/components/layout/partner-call-bar';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import { ProfileAvatar } from '@/components/profile/profile-avatar';
import { useTheme } from '@/components/theme-provider';
import type { HouseholdMemberProfile } from '@/lib/household/member-profiles';
import type { PersonKey } from '@/lib/household/partner-contact';
import {
  NAV_HISTORY_STORAGE_KEY,
  parseHistoryStack,
  popHistoryEntry,
  pushHistoryEntry,
  reconcilePopHistory,
  resolveBackHref,
} from '@/lib/navigation/history-stack';

import type {
  BackgroundStyle,
  BoxBorderStyle,
  LayoutStyle,
} from '@/lib/types/domain';

export interface AppShellProps {
  children: ReactNode;
  partnerContact: PartnerCallBarProps;
  offlineStatus?: 'online' | 'offline' | 'syncing';
  borderTheme?: BoxBorderStyle;
  layoutStyle?: LayoutStyle;
  backgroundStyle?: BackgroundStyle;
  currentPersonKey?: PersonKey;
  memberProfiles?: Record<PersonKey, HouseholdMemberProfile>;
  topBanner?: ReactNode;
}

const NAV_ITEMS = [
  { href: '/', label: 'Home', Icon: Home },
  { href: '/lists', label: 'Lists', Icon: ListChecks },
  { href: '/calendar', label: 'Calendar', Icon: CalendarDays },
  { href: '/chat', label: 'Chat', Icon: MessageCircleHeart },
  { href: '/tools', label: 'Tools', Icon: Wrench },
  { href: '/shortcuts', label: 'Shortcuts', Icon: LayoutGrid },
] as const;

function isRouteActive(pathname: string | null, href: string): boolean {
  if (!pathname) return href === '/';
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({
  children,
  partnerContact,
  offlineStatus = 'online',
  borderTheme = 'vines',
  layoutStyle = 'bento',
  backgroundStyle = 'solid',
  currentPersonKey,
  memberProfiles,
  topBanner,
}: AppShellProps) {
  const pathname = usePathname();
  const { mode, cycleMode } = useTheme();
  const isBento = layoutStyle === 'bento';
  const effectivePersonKey: PersonKey = currentPersonKey ?? 'maya';

  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [historyStack, setHistoryStack] = useState<string[]>([]);
  const historyStackRef = useRef<string[]>([]);
  const hydratedRef = useRef(false);
  const pendingBackTargetRef = useRef<string | null>(null);
  const lastPopStateRef = useRef(false);

  const persistStack = (next: string[]) => {
    try {
      window.sessionStorage.setItem(
        NAV_HISTORY_STORAGE_KEY,
        JSON.stringify(next)
      );
    } catch {
      // Ignore sessionStorage errors in restricted contexts.
    }
  };

  const markPendingHref = (href: string) => {
    if (href !== pathname) {
      setPendingHref(href);
    }
  };

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      const targetUrl = `${window.location.pathname || '/'}${window.location.search || ''}`;
      lastPopStateRef.current = true;
      pendingBackTargetRef.current = null;
      const next = reconcilePopHistory(historyStackRef.current, targetUrl);
      historyStackRef.current = next;
      setHistoryStack(next);
      persistStack(next);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    const currentPath = pathname || '/';
    const search =
      typeof window !== 'undefined' &&
      window.location.pathname === currentPath &&
      window.location.search
        ? window.location.search
        : '';
    const currentUrl = `${currentPath}${search}`;

    if (!hydratedRef.current) {
      let stored: string[] = [];
      try {
        stored = parseHistoryStack(
          window.sessionStorage.getItem(NAV_HISTORY_STORAGE_KEY)
        );
      } catch {
        stored = [];
      }
      const next = pushHistoryEntry(stored, currentUrl);
      historyStackRef.current = next;
      hydratedRef.current = true;
      setHistoryStack(next);
      persistStack(next);
      return;
    }

    if (lastPopStateRef.current) {
      lastPopStateRef.current = false;
      const next = reconcilePopHistory(historyStackRef.current, currentUrl);
      historyStackRef.current = next;
      setHistoryStack(next);
      persistStack(next);
      return;
    }

    const pendingTarget = pendingBackTargetRef.current;
    if (
      pendingTarget &&
      (pendingTarget === currentUrl ||
        pendingTarget.split('?')[0] === currentPath)
    ) {
      pendingBackTargetRef.current = null;
      setHistoryStack(historyStackRef.current);
      return;
    }

    const next = pushHistoryEntry(historyStackRef.current, currentUrl);
    historyStackRef.current = next;
    setHistoryStack(next);
    persistStack(next);
  }, [pathname]);

  const backHref = resolveBackHref(historyStack, pathname);

  function handleBackClick() {
    if (historyStackRef.current.length >= 2) {
      const { nextStack, target } = popHistoryEntry(historyStackRef.current);
      historyStackRef.current = nextStack;
      pendingBackTargetRef.current = target;
      persistStack(nextStack);
      if (target) {
        markPendingHref(target);
      }
    } else if (backHref) {
      const nextStack = [backHref];
      historyStackRef.current = nextStack;
      pendingBackTargetRef.current = backHref;
      persistStack(nextStack);
      markPendingHref(backHref);
    }
  }

  const displayedPath = pendingHref ?? pathname;
  const ThemeIcon = mode === 'dark' ? Moon : mode === 'light' ? Sun : Monitor;
  const themeLabel = `Theme: ${mode}. Click to switch theme mode`;

  return (
    <div
      data-border-theme={borderTheme}
      data-layout-style={layoutStyle}
      data-background-style={backgroundStyle}
      className="mabs-app-canvas min-h-dvh w-full max-w-full overflow-x-clip bg-canvas text-ink"
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-sage-ink focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg focus:outline-none dark:focus:bg-sage dark:focus:text-canvas"
      >
        Skip to main content
      </a>

      {/* Persistent Top Header */}
      <header className="sticky top-0 z-30 border-b border-border-subtle bg-surface/95 pt-[env(safe-area-inset-top)] md:bg-surface/90 md:backdrop-blur-md">
        <div
          className={`mx-auto flex max-w-7xl items-center justify-between gap-2 ${
            isBento ? 'h-12 px-2.5 sm:h-13 sm:px-4' : 'h-14 px-3 sm:px-5'
          }`}
        >
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
            {backHref ? (
              <Link
                href={backHref}
                onClick={handleBackClick}
                aria-label="Go back"
                className="inline-flex min-h-11 shrink-0 items-center gap-0.5 rounded-full border border-border-subtle bg-surface-muted/80 pr-2.5 pl-1.5 text-xs font-bold text-ink transition-colors hover:bg-sage-soft hover:text-sage-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
              >
                <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Back</span>
              </Link>
            ) : (
              <button
                type="button"
                disabled
                aria-label="Go back"
                className="inline-flex min-h-11 shrink-0 cursor-not-allowed items-center gap-0.5 rounded-full border border-border-subtle bg-surface-muted/50 pr-2.5 pl-1.5 text-xs font-bold text-ink-muted/45"
              >
                <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Back</span>
              </button>
            )}

            <Link
              href="/"
              aria-label="Mab's Place home"
              className="flex min-w-0 items-center gap-2 rounded-xl px-1 py-0.5 transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
            >
              <MabelIllustration
                mood="happy"
                size={30}
                className="shrink-0"
                label="Mab's Place home"
              />
              <span
                className={`truncate text-base font-bold tracking-tight text-ink sm:text-lg ${
                  offlineStatus !== 'online' ? 'hidden md:inline' : 'hidden sm:inline'
                }`}
              >
                Mab&apos;s Place
              </span>
            </Link>

            {offlineStatus === 'offline' && (
              <span
                role="status"
                aria-live="polite"
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-blush-soft px-2.5 py-0.5 text-xs font-semibold text-ink"
              >
                <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Offline</span>
              </span>
            )}

            {offlineStatus === 'syncing' && (
              <span
                role="status"
                aria-live="polite"
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sage-soft px-2.5 py-0.5 text-xs font-semibold text-sage-ink"
              >
                <RefreshCw
                  className="h-3.5 w-3.5 shrink-0 animate-spin"
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">Syncing…</span>
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <PartnerCallBar
              partnerName={partnerContact.partnerName}
              phone={partnerContact.phone}
              facetimeHandle={partnerContact.facetimeHandle}
            />

            <button
              type="button"
              onClick={cycleMode}
              aria-label={themeLabel}
              title={`Theme: ${mode}`}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-border-subtle bg-surface-muted/80 text-ink transition-colors hover:bg-sage-soft hover:text-sage-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
            >
              <ThemeIcon className="h-4 w-4" aria-hidden="true" />
            </button>

            <ProfileAvatar
              personKey={effectivePersonKey}
              profile={memberProfiles?.[effectivePersonKey] ?? null}
              size="sm"
              href={`/profile/${effectivePersonKey}`}
              label="My profile"
              className="h-10 w-10 border-border-subtle"
            />

            <Link
              href="/settings"
              onClick={() => markPendingHref('/settings')}
              aria-label="Settings"
              title="Settings"
              aria-current={isRouteActive(displayedPath, '/settings') ? 'page' : undefined}
              className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-border-subtle transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                isRouteActive(displayedPath, '/settings')
                  ? 'border-sage bg-sage-soft text-sage-ink'
                  : 'bg-surface-muted/80 text-ink hover:bg-sage-soft hover:text-sage-ink'
              }`}
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-7xl">
        {/* Desktop / iPad Left Sidebar */}
        <aside
          className={`sticky hidden shrink-0 flex-col justify-between border-r border-border-subtle bg-surface/60 md:flex ${
            isBento
              ? 'top-[calc(3.25rem+env(safe-area-inset-top))] h-[calc(100dvh-3.25rem-env(safe-area-inset-top))] w-52 p-2.5 lg:w-56'
              : 'top-[calc(3.5rem+env(safe-area-inset-top))] h-[calc(100dvh-3.5rem-env(safe-area-inset-top))] w-56 p-3 lg:w-60'
          }`}
        >
          <nav aria-label="Primary" className="flex flex-col gap-1">
            {NAV_ITEMS.map(({ href, label, Icon }) => {
              const active = isRouteActive(displayedPath, href);
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={() => markPendingHref(href)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                    active
                      ? 'bg-sage-soft text-sage-ink'
                      : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
                  }`}
                >
                  <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="vine-box-sm rounded-2xl bg-canvas/80 p-3 text-center">
            <div className="flex justify-center">
              <MabelIllustration mood="peeking" size={72} label="Mabel peeking" />
            </div>
            <div className="mt-2 flex items-center justify-center gap-2">
              <Link
                href="/profile/maya"
                onClick={() => markPendingHref('/profile/maya')}
                className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-2 py-1 text-[11px] font-semibold text-ink transition-colors hover:bg-sage-soft hover:text-sage-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
              >
                <ProfileAvatar
                  personKey="maya"
                  profile={memberProfiles?.maya ?? null}
                  size="xs"
                />
                <span className="truncate">
                  {memberProfiles?.maya?.displayName ?? 'Maya'}
                </span>
              </Link>
              <Link
                href="/profile/sheridan"
                onClick={() => markPendingHref('/profile/sheridan')}
                className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-2 py-1 text-[11px] font-semibold text-ink transition-colors hover:bg-sage-soft hover:text-sage-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
              >
                <ProfileAvatar
                  personKey="sheridan"
                  profile={memberProfiles?.sheridan ?? null}
                  size="xs"
                />
                <span className="truncate">
                  {memberProfiles?.sheridan?.displayName ?? 'Sheridan'}
                </span>
              </Link>
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <main
          id="main-content"
          className={`w-full min-w-0 flex-1 ${
            isBento
              ? 'px-2.5 pt-2.5 pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:px-5 md:py-4'
              : 'px-4 pt-4 pb-[calc(5rem+env(safe-area-inset-bottom))] md:px-6 md:py-6'
          }`}
        >
          {topBanner}
          {children}
        </main>
      </div>

      {/* iPhone Fixed Bottom Tab Bar */}
      <nav
        aria-label="Primary mobile"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border-subtle bg-surface/95 pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="grid grid-cols-6">
          {NAV_ITEMS.map(({ href, label, Icon }) => {
            const active = isRouteActive(displayedPath, href);
            return (
              <Link
                key={href}
                href={href}
                onClick={() => markPendingHref(href)}
                aria-current={active ? 'page' : undefined}
                className={`flex min-w-0 flex-col items-center justify-center gap-1 py-2 text-[10px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sage ${
                  active ? 'text-sage-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <span
                  className={`flex h-7 w-10 items-center justify-center rounded-full transition-colors ${
                    active ? 'bg-sage-soft' : ''
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="truncate">{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
