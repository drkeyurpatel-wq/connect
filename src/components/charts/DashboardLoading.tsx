/** Shown for the moment the charts take to load, the same size as the charts so nothing jumps. */
export function DashboardLoading() {
  return (
    <section className="mb-8" aria-busy="true" aria-label="Loading the charts">
      <div className="mb-3 h-6 w-24 animate-pulse rounded bg-slate-100" />
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2"><div className="h-80 animate-pulse rounded-xl bg-slate-100" /><div className="grid gap-4 md:grid-cols-2"><div className="h-64 animate-pulse rounded-xl bg-slate-100" /><div className="h-64 animate-pulse rounded-xl bg-slate-100" /></div></div>
        <div className="space-y-4"><div className="h-96 animate-pulse rounded-xl bg-slate-100" /></div>
      </div>
    </section>
  );
}
