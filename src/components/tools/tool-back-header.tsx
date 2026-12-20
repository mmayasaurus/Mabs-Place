import type { ReactNode } from 'react';
import Link from 'next/link';
import { ChevronLeft } from '@/components/icons';

export interface ToolBackHeaderProps {
  title: string;
  subtitle: string;
  icon: ReactNode;
  action?: ReactNode;
}

export function ToolBackHeader({
  title,
  subtitle,
  icon,
  action,
}: ToolBackHeaderProps) {
  return (
    <header className="vine-box flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-5">
      <div className="flex min-w-0 flex-col gap-2">
        <Link
          href="/tools"
          className="inline-flex w-fit items-center gap-1 rounded-full border border-border-subtle bg-canvas px-2.5 py-1 text-xs font-semibold text-ink-muted transition hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Tools
        </Link>
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sage-soft text-sage-ink">
            {icon}
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-xl font-bold tracking-tight text-ink sm:text-2xl">
              {title}
            </h1>
            <p className="text-xs text-ink-muted">{subtitle}</p>
          </div>
        </div>
      </div>
      {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
    </header>
  );
}
