'use client';

import Link from 'next/link';
import {
  BookHeart,
  Calculator,
  CloudSun,
  FolderHeart,
  KeyRound,
  Timer,
} from '@/components/icons';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';

const TOOL_CARDS = [
  {
    href: '/tools/calculator',
    title: 'Calculator',
    subtitle: 'Math, tips, cooking, wood & yarn',
    accent: 'bg-sage-soft',
    Icon: Calculator,
  },
  {
    href: '/tools/weather',
    title: 'Weather',
    subtitle: 'Swipeable illustrated forecasts',
    accent: 'bg-blush-soft',
    Icon: CloudSun,
  },
  {
    href: '/tools/journal',
    title: 'Shared Journal',
    subtitle: 'Notes, cozy prompts & replies',
    accent: 'bg-blush-soft',
    Icon: BookHeart,
  },
  {
    href: '/tools/albums',
    title: 'Photo Albums',
    subtitle: 'Tagged by people & places',
    accent: 'bg-surface-muted',
    Icon: FolderHeart,
  },
  {
    href: '/tools/vault',
    title: 'House Vault',
    subtitle: "Wi-Fi, Mabel's vet & contacts",
    accent: 'bg-sage-soft',
    Icon: KeyRound,
  },
  {
    href: '/tools/timers',
    title: 'Shared Timers',
    subtitle: 'Oven, laundry, tea & dye bath',
    accent: 'bg-surface-muted',
    Icon: Timer,
  },
] as const;

export function ToolsHub() {
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <section className="vine-box flex flex-col-reverse items-center justify-between gap-4 rounded-3xl bg-surface px-5 py-4 shadow-xs sm:flex-row sm:px-6 sm:py-5">
        <div className="text-center sm:text-left">
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Handy Tools
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Little everyday mini-apps built just for the two of you
          </p>
        </div>
        <MabelIllustration
          mood="happy"
          size={84}
          className="shrink-0"
          label="Mabel ready to help with tools"
        />
      </section>

      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-5">
        {TOOL_CARDS.map(({ href, title, subtitle, accent, Icon }) => (
          <Link
            key={href}
            href={href}
            className="vine-box-sm flex aspect-square min-w-0 flex-col items-center justify-center gap-2.5 rounded-3xl bg-surface p-3.5 text-center shadow-xs transition hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage sm:gap-3 sm:p-5"
          >
            <span
              className={`flex h-14 w-14 items-center justify-center rounded-2xl shadow-2xs sm:h-16 sm:w-16 ${accent}`}
            >
              <Icon className="h-8 w-8 sm:h-9 sm:w-9" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold leading-tight text-ink sm:text-base">
                {title}
              </p>
              <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-ink-muted sm:text-xs">
                {subtitle}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
