import { SERIES, pct, topWithOther, type Part } from '@/lib/chart';

/** Parts of one whole as a single segmented bar with 2px gaps, plus a legend carrying each count and share. */
export function ShareBar({ title, parts, note }: { title: string; parts: Part[]; note?: string }) {
  const rows = topWithOther(parts, SERIES.length);
  const sum = rows.reduce((s, p) => s + p.n, 0);
  return (
    <section className="card overflow-hidden">
      <div className="border-b border-slate-200 px-5 py-4"><h3 className="text-sm font-semibold text-slate-900">{title}</h3>{note ? <p className="text-xs text-slate-500">{note}</p> : null}</div>
      {sum === 0 ? <p className="px-5 py-6 text-center text-xs text-slate-500">Nothing in these days.</p> : (
        <div className="px-5 py-4">
          <div className="flex h-4 w-full gap-[2px] overflow-hidden rounded" role="img" aria-label={rows.map((p) => `${p.label} ${p.n}`).join(', ')}>
            {rows.map((p, i) => p.n > 0 ? <span key={p.label} title={`${p.label}: ${p.n} (${pct(p.n, sum)}%)`} style={{ width: `${(p.n / sum) * 100}%`, background: SERIES[i] }} /> : null)}
          </div>
          <ul className="mt-4 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
            {rows.map((p, i) => (
              <li key={p.label} className="flex items-center gap-2"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: SERIES[i] }} aria-hidden />
                <span className="min-w-0 flex-1 truncate text-slate-700">{p.label}</span><span className="font-semibold tabular-nums text-slate-900">{p.n}</span><span className="w-9 text-right text-slate-500">{pct(p.n, sum)}%</span></li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
