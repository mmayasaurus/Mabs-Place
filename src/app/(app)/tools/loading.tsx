export default function ToolsLoading() {
  return (
    <div
      role="status"
      aria-label="Loading tool"
      className="flex min-w-0 flex-col gap-4 animate-pulse"
    >
      <div className="h-24 rounded-3xl border border-border-subtle bg-surface/80" />
      <div className="h-64 rounded-3xl border border-border-subtle bg-surface/75" />
    </div>
  );
}
