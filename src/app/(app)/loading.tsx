export default function AppLoading() {
  return (
    <div
      role="status"
      aria-label="Loading page"
      className="flex min-w-0 flex-col gap-5 animate-pulse"
    >
      <div className="h-24 rounded-3xl border border-border-subtle bg-surface/80" />
      <div className="grid grid-cols-2 gap-3.5 sm:gap-5">
        <div className="h-40 rounded-3xl border border-border-subtle bg-surface/75" />
        <div className="h-40 rounded-3xl border border-border-subtle bg-surface/75" />
        <div className="col-span-2 h-44 rounded-3xl border border-border-subtle bg-surface/75" />
      </div>
    </div>
  );
}
