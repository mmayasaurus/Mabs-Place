'use client';

import { useEffect, useRef, useState } from 'react';
import { Phone, PhoneCall, Video } from '@/components/icons';

export interface PartnerCallBarProps {
  partnerName: string;
  phone: string | null;
  facetimeHandle: string | null;
}

export function buildCallHref(
  kind: 'facetime' | 'facetime-audio' | 'tel',
  handle: string | null,
): string | null {
  if (!handle) return null;
  const trimmed = handle.trim();
  if (!trimmed) return null;

  if (kind === 'tel') {
    const cleaned = trimmed.replace(/[\s().-]/g, '');
    if (!cleaned) return null;
    if (/^\d{10}$/.test(cleaned)) {
      return `tel:+1${cleaned}`;
    }
    return `tel:${cleaned}`;
  }

  const cleaned = trimmed.includes('@')
    ? trimmed.replace(/\s+/g, '')
    : trimmed.replace(/[\s().-]/g, '');
  if (!cleaned) return null;
  if (!cleaned.includes('@') && /^\d{10}$/.test(cleaned)) {
    return `${kind}://+1${cleaned}`;
  }

  return `${kind}://${cleaned}`;
}

export function PartnerCallBar({
  partnerName,
  phone,
  facetimeHandle,
}: PartnerCallBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const faceTimeTarget = facetimeHandle?.trim() ? facetimeHandle : phone;
  const videoHref = buildCallHref('facetime', faceTimeTarget);
  const audioHref = buildCallHref('facetime-audio', faceTimeTarget);
  const phoneHref = buildCallHref('tel', phone);
  const hasAny = Boolean(videoHref || audioHref || phoneHref);

  const controls = [
    {
      key: 'video',
      href: videoHref,
      label: `FaceTime Video ${partnerName}`,
      shortLabel: 'FaceTime Video',
      Icon: Video,
    },
    {
      key: 'audio',
      href: audioHref,
      label: `FaceTime Audio ${partnerName}`,
      shortLabel: 'FaceTime Audio',
      Icon: PhoneCall,
    },
    {
      key: 'phone',
      href: phoneHref,
      label: `Call ${partnerName}`,
      shortLabel: 'Phone call',
      Icon: Phone,
    },
  ];

  return (
    <div ref={menuRef} className="relative">
      <div
        role="group"
        aria-label={`Quick call controls for ${partnerName}`}
        className="hidden items-center gap-1 rounded-full border border-border-subtle bg-surface-muted/80 p-1 sm:flex"
      >
        {controls.map(({ key, href, label, Icon }) => {
          const baseClasses =
            'inline-flex h-9 w-9 items-center justify-center rounded-full transition-colors active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage';

          if (!href) {
            return (
              <button
                key={key}
                type="button"
                disabled
                aria-label={label}
                title={`${label} (not configured)`}
                className={`${baseClasses} cursor-not-allowed text-ink-muted/50`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </button>
            );
          }

          return (
            <a
              key={key}
              href={href}
              aria-label={label}
              title={label}
              className={`${baseClasses} text-sage-ink hover:bg-sage-soft hover:text-ink`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </a>
          );
        })}
      </div>

      <div className="sm:hidden">
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          aria-label={`Call options for ${partnerName}`}
          className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-border-subtle transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
            hasAny
              ? 'bg-surface-muted/80 text-sage-ink hover:bg-sage-soft'
              : 'bg-surface-muted/50 text-ink-muted/60'
          }`}
        >
          <Phone className="h-4 w-4" aria-hidden="true" />
        </button>

        {menuOpen && (
          <div
            role="menu"
            aria-label={`Call ${partnerName}`}
            className="absolute right-0 z-40 mt-2 w-52 rounded-2xl border border-border-control bg-surface p-1.5 shadow-lg"
          >
            {controls.map(({ key, href, label, shortLabel, Icon }) =>
              href ? (
                <a
                  key={key}
                  href={href}
                  role="menuitem"
                  aria-label={label}
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-11 items-center gap-2.5 rounded-xl px-3 text-sm font-semibold text-ink transition hover:bg-sage-soft hover:text-sage-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                >
                  <Icon className="h-4 w-4 shrink-0 text-sage-ink" aria-hidden="true" />
                  <span>{shortLabel}</span>
                </a>
              ) : (
                <button
                  key={key}
                  type="button"
                  role="menuitem"
                  disabled
                  aria-label={label}
                  className="flex min-h-11 w-full cursor-not-allowed items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-ink-muted/55"
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{shortLabel}</span>
                </button>
              ),
            )}
          </div>
        )}
      </div>
    </div>
  );
}
