export default function ToolsLoading() {
  return (
    <div
      aria-label="Loading tool"
      className="flex min-w-0 flex-col gap-4 animate-pulse"
    >
      <div className="vine-box h-24 rounded-3xl bg-surface/80" />
      <div className="vine-box h-64 rounded-3xl bg-surface/75" />
    </div>
  );
}
