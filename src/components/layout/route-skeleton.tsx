export type RouteSkeletonVariant =
  | 'list'
  | 'calendar'
  | 'chat'
  | 'grid'
  | 'settings'
  | 'profile'
  | 'tool';

export function RouteSkeleton({
  variant = 'tool',
  label = 'Loading page',
}: {
  variant?: RouteSkeletonVariant;
  label?: string;
}) {
  if (variant === 'list') {
    return (
      <div
        role="status"
        aria-label={label}
        className="flex min-w-0 flex-col gap-3 motion-safe:animate-pulse"
      >
        <div className="flex gap-2 overflow-hidden">
          <div className="h-9 w-24 shrink-0 rounded-full bg-surface/80 border border-border-subtle" />
          <div className="h-9 w-28 shrink-0 rounded-full bg-surface/75 border border-border-subtle" />
          <div className="h-9 w-20 shrink-0 rounded-full bg-surface/70 border border-border-subtle" />
        </div>
        <div className="h-12 rounded-2xl border border-border-subtle bg-surface/85" />
        <div className="flex flex-col divide-y divide-border-subtle/60 rounded-2xl border border-border-subtle bg-surface/80">
          <div className="h-13 px-4" />
          <div className="h-13 px-4" />
          <div className="h-13 px-4" />
          <div className="h-13 px-4" />
          <div className="h-13 px-4" />
        </div>
      </div>
    );
  }

  if (variant === 'calendar') {
    return (
      <div
        role="status"
        aria-label={label}
        className="flex min-w-0 flex-col gap-3 motion-safe:animate-pulse"
      >
        <div className="h-20 rounded-3xl border border-border-subtle bg-surface/85" />
        <div className="grid grid-cols-7 gap-1.5 rounded-3xl border border-border-subtle bg-surface/80 p-3">
          {Array.from({ length: 28 }).map((_, i) => (
            <div key={i} className="h-12 rounded-xl bg-surface-muted/70" />
          ))}
        </div>
      </div>
    );
  }

  if (variant === 'chat') {
    return (
      <div
        role="status"
        aria-label={label}
        className="mx-auto flex h-[70dvh] max-w-3xl flex-col justify-between rounded-3xl border border-border-subtle bg-surface/80 p-4 motion-safe:animate-pulse"
      >
        <div className="h-12 rounded-2xl bg-surface-muted/70" />
        <div className="flex flex-col gap-3 py-4">
          <div className="h-12 w-2/3 self-start rounded-2xl bg-surface-muted/70" />
          <div className="h-10 w-1/2 self-end rounded-2xl bg-sage-soft/70" />
          <div className="h-14 w-3/5 self-start rounded-2xl bg-surface-muted/70" />
        </div>
        <div className="h-12 rounded-2xl bg-surface-muted/70" />
      </div>
    );
  }

  if (variant === 'grid') {
    return (
      <div
        role="status"
        aria-label={label}
        className="flex min-w-0 flex-col gap-3 motion-safe:animate-pulse"
      >
        <div className="h-16 rounded-3xl border border-border-subtle bg-surface/85" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-32 rounded-3xl border border-border-subtle bg-surface/75"
            />
          ))}
        </div>
      </div>
    );
  }

  if (variant === 'profile') {
    return (
      <div
        role="status"
        aria-label={label}
        className="mx-auto flex max-w-3xl flex-col gap-4 motion-safe:animate-pulse"
      >
        <div className="h-10 w-48 rounded-full bg-surface/80 border border-border-subtle" />
        <div className="h-56 rounded-3xl border border-border-subtle bg-surface/85" />
        <div className="grid grid-cols-2 gap-3">
          <div className="h-24 rounded-2xl border border-border-subtle bg-surface/75" />
          <div className="h-24 rounded-2xl border border-border-subtle bg-surface/75" />
        </div>
      </div>
    );
  }

  if (variant === 'settings') {
    return (
      <div
        role="status"
        aria-label={label}
        className="mx-auto flex max-w-3xl flex-col gap-4 motion-safe:animate-pulse"
      >
        <div className="h-20 rounded-3xl border border-border-subtle bg-surface/85" />
        <div className="h-56 rounded-3xl border border-border-subtle bg-surface/80" />
        <div className="h-40 rounded-3xl border border-border-subtle bg-surface/75" />
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-label={label}
      className="flex min-w-0 flex-col gap-4 motion-safe:animate-pulse"
    >
      <div className="h-24 rounded-3xl border border-border-subtle bg-surface/85" />
      <div className="h-64 rounded-3xl border border-border-subtle bg-surface/75" />
    </div>
  );
}
