export default function AppLoading() {
  return (
    <div
      aria-label="Loading page"
      className="flex min-w-0 flex-col gap-5 animate-pulse"
    >
      <div className="vine-box h-24 rounded-3xl bg-surface/80" />
      <div className="grid grid-cols-2 gap-3.5 sm:gap-5">
        <div className="vine-box-sm h-40 rounded-3xl bg-surface/75" />
        <div className="vine-box-sm h-40 rounded-3xl bg-surface/75" />
        <div className="vine-box col-span-2 h-44 rounded-3xl bg-surface/75" />
      </div>
    </div>
  );
}
