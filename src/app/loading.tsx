/** Shown at once while the next screen is being prepared: the same frame as the staff screens, with grey blocks where the content will be. */
export default function Loading() {
  return (
    <div className="flex min-h-dvh bg-white" aria-busy="true" aria-label="Loading">
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 lg:block">
        <div className="flex h-16 items-center border-b border-slate-200 px-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/health1-logo.webp" alt="Health1" className="h-10 w-auto object-contain" />
        </div>
        <div className="space-y-2 px-3 py-4">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-slate-100" />)}</div>
      </aside>
      <div className="flex-1">
        <div className="flex h-16 items-center border-b border-slate-200 px-4 sm:px-6"><div className="h-9 w-72 max-w-full animate-pulse rounded-md bg-slate-100" /></div>
        <div className="space-y-4 px-4 pt-5 sm:p-6 lg:p-8">
          <div className="h-10 w-64 animate-pulse rounded-lg bg-slate-100" />
          <div className="h-8 w-80 max-w-full animate-pulse rounded bg-slate-100" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-28 animate-pulse rounded-xl bg-slate-100" />)}</div>
          <div className="h-64 animate-pulse rounded-xl bg-slate-100" />
        </div>
      </div>
    </div>
  );
}
